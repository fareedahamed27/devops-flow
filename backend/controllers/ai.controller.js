const pool = require('../db');
const llm = require('../services/llm');
const bank = require('../questionnaire/v2');
const { buildIndividualReport, buildCoupleReport, orientCoupleReport } = require('../services/reports');
const { isCoupleUnlocked } = require('./payments.controller');

// ─────────────────────────────────────────────
//  LEGACY (v1 questionnaire) — kept so users who answered the old
//  40-question version can still generate and view their reports.
// ─────────────────────────────────────────────
let legacyProvider = 'static-fallback';
const legacyJson = async (prompt) => {
  const { data, provider, model } = await llm.generateJson({ label: 'legacy report', messages: [{ role: 'user', content: prompt }] });
  legacyProvider = `${provider}/${model}`;
  return data;
};

//───────────────────────────
//  RULE-BASED SCORE ENGINE  (scale questions)
//
//  question_id → category mapping is defined here.
//  Add / adjust IDs to match your actual schema.
// ─────────────────────────────────────────────
const computeScoresFromRatings = (ratingResponses) => {
  // Baselines
  const scores = {
    communication:       6.5,
    emotional_burden:    5.5,
    trust:               7.0,
    intimacy:            6.0,
    conflict_resolution: 6.2,
    future_alignment:    6.8,
    family_influence:    7.0,
    cultural_adaptation: 6.5,
  };

  // Weighted question map: { question_id: { dimension, weight } }
  // Adjust question IDs to match your DB schema.
  const QUESTION_MAP = {
    // Communication
    1:  { dim: 'communication',       weight:  1.0 },
    5:  { dim: 'communication',       weight:  1.0 },
    8:  { dim: 'communication',       weight:  0.8 },
    // Trust
    18: { dim: 'trust',               weight:  1.5 },
    22: { dim: 'trust',               weight:  1.0 },
    // Intimacy / emotional connection
    15: { dim: 'intimacy',            weight:  1.0 },
    21: { dim: 'intimacy',            weight:  1.0 },
    25: { dim: 'intimacy',            weight:  0.8 },
    // Conflict resolution
    10: { dim: 'conflict_resolution', weight:  1.0 },
    13: { dim: 'conflict_resolution', weight:  0.8 },
    // Future alignment
    17: { dim: 'future_alignment',    weight:  1.0 },
    20: { dim: 'future_alignment',    weight:  0.8 },
    // Family influence (direct set — question 6 is the primary indicator)
    6:  { dim: 'family_influence',    weight: 'direct' },
    9:  { dim: 'family_influence',    weight:  0.7 },
    // Cultural adaptation
    12: { dim: 'cultural_adaptation', weight:  1.0 },
    // Emotional burden (inverse — high score = less burden)
    3:  { dim: 'emotional_burden',    weight: -1.0 },
    7:  { dim: 'emotional_burden',    weight: -0.8 },
  };

  // Accumulators for weighted average
  const acc   = {};   // { dim: { sum, totalWeight } }
  const hasQ  = {};   // track which dims had rated input

  ratingResponses.forEach((r) => {
    const qId  = parseInt(r.question_id);
    const val  = parseInt(r.answer_text);
    if (!qId || isNaN(val) || val < 1 || val > 10) return;

    const cfg = QUESTION_MAP[qId];
    if (!cfg) return;

    const { dim, weight } = cfg;

    // Direct assignment (e.g. family influence primary question)
    if (weight === 'direct') {
      scores[dim] = val;
      hasQ[dim]   = true;
      return;
    }

    if (!acc[dim]) acc[dim] = { sum: 0, totalWeight: 0 };
    hasQ[dim] = true;

    // Penalise / reward based on direction
    const effectiveWeight = Math.abs(weight);
    const adjustedVal     = weight < 0 ? (11 - val) : val; // invert for burden
    acc[dim].sum         += adjustedVal * effectiveWeight;
    acc[dim].totalWeight += effectiveWeight;
  });

  // Apply weighted averages as deltas from baseline
  Object.entries(acc).forEach(([dim, { sum, totalWeight }]) => {
    if (totalWeight === 0) return;
    const avg   = sum / totalWeight;         // 1-10 scale
    const delta = (avg - 5.5) * 0.35;        // gentle push from neutral midpoint
    scores[dim] = scores[dim] + delta;
  });

  // Clamp all to [1, 10] with one decimal
  Object.keys(scores).forEach((k) => {
    scores[k] = Math.round(Math.max(1, Math.min(10, scores[k])) * 10) / 10;
  });

  return scores;
};

// ─────────────────────────────────────────────
//  STATIC FALLBACK  (used when Ollama is down)
// ─────────────────────────────────────────────
const getStaticIndividualAnalysis = () => ({
  emotional_summary:
    'Unable to generate AI analysis at this time. Based on your answers, there are areas to explore around communication and family influence.',
  emotional_tags:    ['needs_reflection'],
  pain_points:       ['Possible communication gaps', 'Family pressures affecting decisions'],
  strengths:         ['Willingness to reflect on relationship'],
  recommendations:   ['Practice active listening', 'Set gentle boundaries with family'],
  red_flags:         [],
  deep_insights:     [],
  cultural_insights: ['Balance tradition with personal choice'],
  counselor_notes:   [],
  love_language_estimate: 'Quality Time',
});

const getStaticCoupleAnalysis = () => ({
  couple_summary:
    'Your relationship shows commitment but faces challenges. Please try again later for a full AI-generated analysis.',
  shared_strengths: [
    'Both partners show commitment to improving the relationship',
    'Mutual respect for each other\'s perspectives',
    'Willingness to work on personal growth',
  ],
  growth_areas: [
    'Developing more effective communication during disagreements',
    'Building stronger emotional intimacy through vulnerability',
    'Aligning expectations about family involvement',
  ],
  couple_recommendations: [
    'Schedule weekly check-ins to discuss appreciations and concerns',
    'Practice active listening without interruption',
    'Create shared rituals of connection',
  ],
  relationship_insights: [
    'Cultural context adds richness and complexity to your bond',
    'Different communication styles can become strengths with awareness',
  ],
  partner_messages: {
    to_partner_a:
      'I see how much you care about us. Your efforts matter and I am committed to growing with you.',
    to_partner_b:
      'Your patience means everything to me. Thank you for believing in us through every challenge.',
  },
});

// ─────────────────────────────────────────────
//  INDIVIDUAL ANALYSIS  (Ollama + rules)
// ─────────────────────────────────────────────
const generateEnhancedMockAnalysis = async (responses) => {
  // Split by type
  const ratingResponses = responses.filter(
    (r) => r.type === 'scale' && r.answer_text
  );
  const narrativeResponses = responses.filter(
    (r) =>
      (r.type === 'text' && r.answer_text) ||
      (r.type === 'multiple-choice' && r.option_text)
  );

  // 1. Rule-based numeric scores (no LLM needed)
  const scores = computeScoresFromRatings(ratingResponses);

  // 2. Build Ollama prompt for narrative/MC responses
  const responseSummary = narrativeResponses.map((r) => ({
    question_id: r.question_id,
    question:    r.question_text,
    answer:      r.type === 'text' ? r.answer_text : r.option_text,
    category:    r.category,
    type:        r.type,
  }));

  const prompt = `You are an empathetic relationship counsellor specialising in Indian cultural dynamics for the RelationSync platform.

Analyse the following questionnaire responses and return ONLY a raw JSON object — no markdown, no code fences, no preamble.

RESPONSES:
${JSON.stringify(responseSummary, null, 2)}

SCORE CONTEXT (do NOT change these values, use only for narrative context):
${JSON.stringify(scores, null, 2)}

Return a JSON object with EXACTLY these keys:
{
  "emotional_summary": "100-150 word empathetic summary of the relationship emotional state with Indian cultural nuances",
  "pain_points": ["up to 8 short specific challenge sentences"],
  "strengths": ["up to 6 short positive sentences"],
  "recommendations": ["up to 12 short actionable sentences for Indian context"],
  "red_flags": ["up to 5 critical issue sentences"],
  "deep_insights": ["up to 6 psychological insight sentences"],
  "cultural_insights": ["up to 4 Indian-specific insight sentences"],
  "counselor_notes": ["up to 4 therapist guidance sentences"],
  "emotional_tags": ["up to 5 tags like anxious_attachment or emotional_isolation"],
  "love_language_estimate": "one of: Words of Affirmation | Quality Time | Physical Touch | Acts of Service | Receiving Gifts"
}

Rules:
- Be empathetic, non-judgmental, and specific to the responses provided.
- Reflect Indian collectivist values, family pressures, and urban relationship dynamics.
- Do NOT include any text outside the JSON object.`;

  let aiAnalysis = null;

  // 3. Try Ollama (with 2 retries)
  try {
    aiAnalysis = await legacyJson(prompt);
  } catch {
    aiAnalysis = null;
  }

  // 4. Fallback to static if the LLM failed
  const aiGenerated = !!aiAnalysis;
  if (!aiAnalysis) {
    console.warn('[llm] unavailable — using static fallback for individual analysis');
    aiAnalysis = getStaticIndividualAnalysis();
  }

  // 5. Merge rule-based scores + AI narrative
  return {
    ai_generated:               aiGenerated,
    emotional_summary:          aiAnalysis.emotional_summary,
    emotional_tags:             (aiAnalysis.emotional_tags     || []).slice(0, 5),
    communication_score:        scores.communication,
    emotional_burden_score:     scores.emotional_burden,
    trust_score:                scores.trust,
    intimacy_score:             scores.intimacy,
    conflict_resolution_score:  scores.conflict_resolution,
    future_alignment_score:     scores.future_alignment,
    family_influence_score:     scores.family_influence,
    cultural_adaptation_score:  scores.cultural_adaptation,
    love_language_estimate:     aiAnalysis.love_language_estimate,
    pain_points:                (aiAnalysis.pain_points        || []).slice(0, 8),
    strengths:                  (aiAnalysis.strengths          || []).slice(0, 6),
    recommendations:            (aiAnalysis.recommendations    || []).slice(0, 12),
    red_flags:                  (aiAnalysis.red_flags          || []).slice(0, 5),
    deep_insights:              (aiAnalysis.deep_insights      || []).slice(0, 6),
    cultural_insights:          (aiAnalysis.cultural_insights  || []).slice(0, 4),
    counselor_notes:            (aiAnalysis.counselor_notes    || []).slice(0, 4),
  };
};

// ─────────────────────────────────────────────
//  COUPLE ANALYSIS  (Ollama + arithmetic)
// ─────────────────────────────────────────────
const generateCoupleAnalysis = async (userReport, partnerReport) => {
  // Arithmetic compatibility scores (no LLM needed)
  const avg = (a, b) => Math.round(((a + b) / 2) * 10) / 10;

  const compatibilityScore    = avg(
    avg(userReport.communication_score,        partnerReport.communication_score),
    avg(
      avg(userReport.trust_score,              partnerReport.trust_score),
      avg(
        avg(userReport.intimacy_score,         partnerReport.intimacy_score),
        avg(userReport.conflict_resolution_score, partnerReport.conflict_resolution_score)
      )
    )
  );

  const communicationHarmony  = avg(userReport.communication_score,        partnerReport.communication_score);
  const trustAlignment        = avg(userReport.trust_score,                 partnerReport.trust_score);
  const intimacyBalance       = avg(userReport.intimacy_score,              partnerReport.intimacy_score);
  const conflictResolutionStyle = avg(userReport.conflict_resolution_score, partnerReport.conflict_resolution_score);
  const futureVisionAlignment = avg(userReport.future_alignment_score,      partnerReport.future_alignment_score);
  const culturalAdaptationSync = avg(userReport.cultural_adaptation_score,  partnerReport.cultural_adaptation_score);

  const finalCompatibility = Math.round(
    ((communicationHarmony + trustAlignment + intimacyBalance +
      conflictResolutionStyle + futureVisionAlignment) / 5) * 10
  ) / 10;

  let compatibilityLevel = 'Needs Work';
  if (finalCompatibility >= 8.5)      compatibilityLevel = 'Excellent';
  else if (finalCompatibility >= 7.5) compatibilityLevel = 'Very Good';
  else if (finalCompatibility >= 6.5) compatibilityLevel = 'Good';
  else if (finalCompatibility >= 5.5) compatibilityLevel = 'Fair';

  // Build Ollama prompt
  const coupleData = {
    partner_a: {
      emotional_summary: userReport.emotional_summary,
      emotional_tags:    userReport.emotional_tags,
      pain_points:       userReport.pain_points,
      strengths:         userReport.strengths,
      red_flags:         userReport.red_flags,
      deep_insights:     userReport.deep_insights,
      cultural_insights: userReport.cultural_insights,
      scores: {
        communication:       userReport.communication_score,
        emotional_burden:    userReport.emotional_burden_score,
        trust:               userReport.trust_score,
        intimacy:            userReport.intimacy_score,
        conflict_resolution: userReport.conflict_resolution_score,
        future_alignment:    userReport.future_alignment_score,
        family_influence:    userReport.family_influence_score,
        cultural_adaptation: userReport.cultural_adaptation_score,
      },
    },
    partner_b: {
      emotional_summary: partnerReport.emotional_summary,
      emotional_tags:    partnerReport.emotional_tags,
      pain_points:       partnerReport.pain_points,
      strengths:         partnerReport.strengths,
      red_flags:         partnerReport.red_flags,
      deep_insights:     partnerReport.deep_insights,
      cultural_insights: partnerReport.cultural_insights,
      scores: {
        communication:       partnerReport.communication_score,
        emotional_burden:    partnerReport.emotional_burden_score,
        trust:               partnerReport.trust_score,
        intimacy:            partnerReport.intimacy_score,
        conflict_resolution: partnerReport.conflict_resolution_score,
        future_alignment:    partnerReport.future_alignment_score,
        family_influence:    partnerReport.family_influence_score,
        cultural_adaptation: partnerReport.cultural_adaptation_score,
      },
    },
    couple_scores: {
      compatibility:         finalCompatibility,
      communication_harmony: communicationHarmony,
      trust_alignment:       trustAlignment,
      intimacy_balance:      intimacyBalance,
      conflict_style:        conflictResolutionStyle,
      future_alignment:      futureVisionAlignment,
      cultural_sync:         culturalAdaptationSync,
      level:                 compatibilityLevel,
    },
  };

  const prompt = `You are an empathetic relationship counsellor specialising in Indian cultural dynamics for the RelationSync platform.

Analyse the following couple data and return ONLY a raw JSON object — no markdown, no code fences, no preamble.

COUPLE DATA:
${JSON.stringify(coupleData, null, 2)}

Return a JSON object with EXACTLY these keys:
{
  "couple_summary": "100-150 word empathetic couple summary with Indian cultural nuances",
  "shared_strengths": ["up to 6 short sentences about positive couple dynamics"],
  "growth_areas": ["up to 6 short sentences about challenges"],
  "couple_recommendations": ["up to 10 short actionable sentences for the couple"],
  "relationship_insights": ["up to 6 psychological insight sentences"],
  "partner_messages": {
    "to_partner_a": "50-70 word empathetic message from Partner B to Partner A",
    "to_partner_b": "50-70 word empathetic message from Partner A to Partner B"
  }
}

Rules:
- Be specific to the provided individual reports; do not produce generic advice.
- Reflect Indian collectivist values, family pressures, and gender dynamics where relevant.
- Do NOT include any text outside the JSON object.`;

  let aiCoupleAnalysis = null;

  try {
    aiCoupleAnalysis = await legacyJson(prompt);
  } catch {
    aiCoupleAnalysis = null;
  }

  if (!aiCoupleAnalysis) {
    console.warn('[llm] unavailable — using static fallback for couple analysis');
    aiCoupleAnalysis = getStaticCoupleAnalysis();
  }

  return {
    compatibility_score:      finalCompatibility,
    communication_harmony:    communicationHarmony,
    trust_alignment:          trustAlignment,
    intimacy_balance:         intimacyBalance,
    conflict_resolution_style: conflictResolutionStyle,
    future_vision_alignment:  futureVisionAlignment,
    cultural_adaptation_sync: culturalAdaptationSync,
    compatibility_level:      compatibilityLevel,
    couple_summary:           aiCoupleAnalysis.couple_summary,
    shared_strengths:         (aiCoupleAnalysis.shared_strengths     || []).slice(0, 6),
    growth_areas:             (aiCoupleAnalysis.growth_areas          || []).slice(0, 6),
    couple_recommendations:   (aiCoupleAnalysis.couple_recommendations || []).slice(0, 10),
    relationship_insights:    (aiCoupleAnalysis.relationship_insights  || []).slice(0, 6),
    partner_messages:         aiCoupleAnalysis.partner_messages        || getStaticCoupleAnalysis().partner_messages,
  };
};

// ─────────────────────────────────────────────
//  ROUTE HANDLERS  (unchanged API contract)
// ─────────────────────────────────────────────
const legacyGenerateReport = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user.id;

    const sessionResult = await pool.query(
      'SELECT id, status FROM user_questionnaire_sessions WHERE id = $1 AND user_id = $2 AND status = $3',
      [sessionId, userId, 'completed']
    );

    if (sessionResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Completed questionnaire session not found' });
    }

    const existingReport = await pool.query(
      'SELECT id FROM ai_reports WHERE session_id = $1',
      [sessionId]
    );

    if (existingReport.rows.length > 0) {
      return res.status(400).json({ success: false, message: 'Report already generated for this session' });
    }

    const responsesResult = await pool.query(
      `SELECT qr.*, q.question_text, q.type, qc.name as category, qo.option_text
       FROM question_responses qr
       JOIN questions q ON qr.question_id = q.id
       JOIN question_categories qc ON q.category_id = qc.id
       LEFT JOIN question_options qo ON qr.selected_option_id = qo.id
       WHERE qr.session_id = $1
       ORDER BY q.priority`,
      [sessionId]
    );

    const responses = responsesResult.rows;

    if (responses.length === 0) {
      return res.status(400).json({ success: false, message: 'No responses found for this session' });
    }

        const analysis = await generateEnhancedMockAnalysis(responses);

    const reportResult = await pool.query(
      `INSERT INTO ai_reports (
        session_id, user_id, emotional_summary, emotional_tags,
        communication_score, emotional_burden_score, love_language_estimate,
        report_json
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
      RETURNING id, created_at`,
      [
        sessionId,
        userId,
        analysis.emotional_summary,
        analysis.emotional_tags,
        Math.round(analysis.communication_score),
        Math.round(analysis.emotional_burden_score),
        analysis.love_language_estimate,
        JSON.stringify({
          trust_score:                analysis.trust_score,
          intimacy_score:             analysis.intimacy_score,
          conflict_resolution_score:  analysis.conflict_resolution_score,
          future_alignment_score:     analysis.future_alignment_score,
          family_influence_score:     analysis.family_influence_score,
          cultural_adaptation_score:  analysis.cultural_adaptation_score,
          pain_points:                analysis.pain_points,
          strengths:                  analysis.strengths,
          recommendations:            analysis.recommendations,
          red_flags:                  analysis.red_flags,
          deep_insights:              analysis.deep_insights,
          cultural_insights:          analysis.cultural_insights,
          counselor_notes:            analysis.counselor_notes,
          analysis_version:           '6.1',
          ai_provider:                analysis.ai_generated ? legacyProvider : 'static-fallback',
        }),
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Comprehensive relationship analysis generated successfully',
      data: {
        reportId:  reportResult.rows[0].id,
        sessionId,
        analysis,
        createdAt: reportResult.rows[0].created_at,
      },
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ success: false, message: 'Report already generated for this session' });
    }
    console.error('generateReport error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const legacyGetReport = async (req, res) => {
  try {
    const userId = req.user.id;

    const reportResult = await pool.query(
      `SELECT ar.*, uqs.session_name
       FROM ai_reports ar
       JOIN user_questionnaire_sessions uqs ON ar.session_id = uqs.id
       WHERE ar.user_id = $1
       ORDER BY ar.created_at DESC
       LIMIT 1`,
      [userId]
    );

    if (reportResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'No report found for this user' });
    }

    const report   = reportResult.rows[0];
    const jsonData = report.report_json || {};

    res.json({
      success: true,
      data: {
        reportId:  report.id,
        sessionId: report.session_id,
        analysis: {
          emotional_summary:          report.emotional_summary,
          emotional_tags:             report.emotional_tags,
          communication_score:        report.communication_score,
          emotional_burden_score:     report.emotional_burden_score,
          love_language_estimate:     report.love_language_estimate,
          trust_score:                jsonData.trust_score,
          intimacy_score:             jsonData.intimacy_score,
          conflict_resolution_score:  jsonData.conflict_resolution_score,
          future_alignment_score:     jsonData.future_alignment_score,
          family_influence_score:     jsonData.family_influence_score,
          cultural_adaptation_score:  jsonData.cultural_adaptation_score,
          pain_points:                jsonData.pain_points     || [],
          strengths:                  jsonData.strengths       || [],
          recommendations:            jsonData.recommendations || [],
          red_flags:                  jsonData.red_flags       || [],
          deep_insights:              jsonData.deep_insights   || [],
          cultural_insights:          jsonData.cultural_insights || [],
          counselor_notes:            jsonData.counselor_notes || [],
        },
        createdAt: report.created_at,
      },
    });
  } catch (error) {
    console.error('getReport error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const legacyGenerateCoupleReport = async (req, res) => {
  try {
    const userId = req.user.id;

    const coupleResult = await pool.query(
      'SELECT id, partner_a_id, partner_b_id FROM couples WHERE partner_a_id = $1 OR partner_b_id = $1',
      [userId]
    );

    if (coupleResult.rows.length === 0) {
      return res.status(400).json({ success: false, message: 'You need to be paired with a partner to generate a couple report' });
    }

    const couple    = coupleResult.rows[0];
    const partnerId = couple.partner_a_id === userId ? couple.partner_b_id : couple.partner_a_id;

    const [userRR, partnerRR] = await Promise.all([
      pool.query('SELECT * FROM ai_reports WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [userId]),
      pool.query('SELECT * FROM ai_reports WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1', [partnerId]),
    ]);

    if (userRR.rows.length === 0 || partnerRR.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Both partners need to complete the questionnaire and generate individual reports first',
      });
    }

    const existingCoupleReport = await pool.query(
      'SELECT id FROM relationsync_reflections WHERE couple_id = $1',
      [couple.id]
    );

    if (existingCoupleReport.rows.length > 0) {
      return res.status(400).json({ success: false, message: 'Couple report already exists' });
    }

    // Merge report_json fields into flat object for analysis function
    const flatten = (row) => ({ ...row, ...(row.report_json || {}) });
    const coupleAnalysis = await generateCoupleAnalysis(flatten(userRR.rows[0]), flatten(partnerRR.rows[0]));

    const coupleReportResult = await pool.query(
      `INSERT INTO relationsync_reflections (
        couple_id, report_summary, direct_messages, insight_points, compatibility_level
      ) VALUES ($1, $2, $3, $4, $5)
      RETURNING id, created_at`,
      [
        couple.id,
        coupleAnalysis.couple_summary,
        JSON.stringify(coupleAnalysis.partner_messages),
        JSON.stringify(coupleAnalysis),
        coupleAnalysis.compatibility_level,
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Couple report generated successfully',
      data: {
        reportId:  coupleReportResult.rows[0].id,
        coupleId:  couple.id,
        analysis:  coupleAnalysis,
        createdAt: coupleReportResult.rows[0].created_at,
      },
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ success: false, message: 'Couple report already exists' });
    }
    console.error('generateCoupleReport error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const legacyGetCoupleReport = async (req, res) => {
  try {
    const userId = req.user.id;

    const coupleResult = await pool.query(
      'SELECT id FROM couples WHERE partner_a_id = $1 OR partner_b_id = $1',
      [userId]
    );

    if (coupleResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'No couple connection found' });
    }

    const coupleId = coupleResult.rows[0].id;

    const reportResult = await pool.query(
      'SELECT * FROM relationsync_reflections WHERE couple_id = $1 ORDER BY created_at DESC LIMIT 1',
      [coupleId]
    );

    if (reportResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'No couple report found' });
    }

    const report = reportResult.rows[0];

    res.json({
      success: true,
      data: {
        reportId:  report.id,
        coupleId,
        analysis:  report.insight_points,
        createdAt: report.created_at,
      },
    });
  } catch (error) {
    console.error('getCoupleReport error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// ─────────────────────────────────────────────
//  v2 CHECK-IN REPORTS
// ─────────────────────────────────────────────
const isV2Report = (row) => row?.report_json?.version === bank.VERSION;

const loadProfile = async (userId) => (await pool.query(
  'SELECT id, name, relationship_status, relationship_length, living_arrangement FROM users WHERE id = $1',
  [userId]
)).rows[0];

const findCouple = async (userId) => (await pool.query(
  'SELECT id, partner_a_id, partner_b_id FROM couples WHERE partner_a_id = $1 OR partner_b_id = $1 ORDER BY paired_at DESC LIMIT 1',
  [userId]
)).rows[0];

const latestReport = async (userId) => (await pool.query(
  'SELECT * FROM ai_reports WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1',
  [userId]
)).rows[0];

// The analysis returned to the owner (private fields stay server-side)
const publicAnalysis = (analysis) => {
  const { private: _private, ...rest } = analysis;
  return rest;
};

const generateReport = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const userId = req.user.id;

    const session = (await pool.query(
      `SELECT id, questionnaire_version FROM user_questionnaire_sessions
       WHERE id = $1 AND user_id = $2 AND status = 'completed'`,
      [sessionId, userId]
    )).rows[0];
    if (!session) {
      return res.status(404).json({ success: false, message: 'Completed questionnaire session not found' });
    }
    if (session.questionnaire_version !== bank.VERSION) return legacyGenerateReport(req, res);

    const existing = await pool.query('SELECT id FROM ai_reports WHERE session_id = $1', [sessionId]);
    if (existing.rows.length > 0) {
      return res.status(409).json({ success: false, message: 'Report already generated for this session' });
    }

    const { rows: responses } = await pool.query(
      'SELECT question_id, answer_text FROM question_responses WHERE session_id = $1',
      [sessionId]
    );
    if (responses.length === 0) {
      return res.status(400).json({ success: false, message: 'No responses found for this session' });
    }

    const analysis = await buildIndividualReport(responses, await loadProfile(userId));
    const comm = analysis.dimensions.find((d) => d.key === 'communication');

    const inserted = await pool.query(
      `INSERT INTO ai_reports (session_id, user_id, emotional_summary, emotional_tags,
         communication_score, emotional_burden_score, love_language_estimate, report_json)
       VALUES ($1, $2, $3, $4, $5, NULL, $6, $7)
       RETURNING id, created_at`,
      [
        sessionId, userId, analysis.narrative.summary,
        analysis.attachment ? [analysis.attachment.style] : [],
        comm ? comm.score : null,
        (analysis.carePreferences[0] || '').slice(0, 30) || null,
        JSON.stringify(analysis),
      ]
    );

    res.status(201).json({
      success: true,
      message: 'Report generated',
      data: { reportId: inserted.rows[0].id, sessionId: Number(sessionId), analysis: publicAnalysis(analysis), createdAt: inserted.rows[0].created_at },
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(409).json({ success: false, message: 'Report already generated for this session' });
    }
    console.error('generateReport error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const getReport = async (req, res) => {
  try {
    const report = await latestReport(req.user.id);
    if (!report) return res.status(404).json({ success: false, message: 'No report found for this user' });
    if (!isV2Report(report)) return legacyGetReport(req, res);

    res.json({
      success: true,
      data: { reportId: report.id, sessionId: report.session_id, analysis: publicAnalysis(report.report_json), createdAt: report.created_at },
    });
  } catch (error) {
    console.error('getReport error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

const firstName = (name, fallback) => (name || '').trim().split(/\s+/)[0] || fallback;

// Creates the couple report, or refreshes it when either partner has a newer individual report.
const generateCoupleReport = async (req, res) => {
  const client = await pool.pool.connect();
  try {
    const userId = req.user.id;
    const couple = await findCouple(userId);
    if (!couple) {
      return res.status(400).json({ success: false, message: 'You need to be paired with a partner to generate a couple report' });
    }
    if (!(await isCoupleUnlocked(couple))) {
      return res.status(402).json({ success: false, code: 'PAYMENT_REQUIRED', message: 'Unlock your couple report to create it' });
    }
    const partnerId = couple.partner_a_id === userId ? couple.partner_b_id : couple.partner_a_id;
    const [mine, theirs] = await Promise.all([latestReport(userId), latestReport(partnerId)]);
    if (!mine || !theirs) {
      return res.status(400).json({ success: false, message: 'Both partners need to finish the check-in and see their own report first' });
    }
    if (!isV2Report(mine) && !isV2Report(theirs)) {
      return legacyGenerateCoupleReport(req, res);
    }
    if (!isV2Report(mine) || !isV2Report(theirs)) {
      return res.status(400).json({
        success: false,
        message: `${isV2Report(mine) ? 'Your partner needs' : 'You need'} to take the new relationship check-in before we can compare your results.`,
      });
    }

    const existing = (await pool.query(
      'SELECT id, created_at FROM relationsync_reflections WHERE couple_id = $1 ORDER BY created_at DESC LIMIT 1',
      [couple.id]
    )).rows[0];
    if (existing && existing.created_at >= mine.created_at && existing.created_at >= theirs.created_at) {
      return res.status(409).json({ success: false, message: 'Your couple report is already up to date' });
    }

    const names = (await pool.query('SELECT id, name FROM users WHERE id = ANY($1::int[])', [[userId, partnerId]])).rows;
    const nameOf = (id, fb) => firstName(names.find((n) => n.id === id)?.name, fb);

    // Always stored from partner A's perspective; flipped for B when read.
    const aIsMe = couple.partner_a_id === userId;
    const analysis = await buildCoupleReport(
      aIsMe ? mine.report_json : theirs.report_json,
      aIsMe ? theirs.report_json : mine.report_json,
      { you: nameOf(couple.partner_a_id, 'Partner A'), partner: nameOf(couple.partner_b_id, 'Partner B') }
    );

    await client.query('BEGIN');
    await client.query('DELETE FROM relationsync_reflections WHERE couple_id = $1', [couple.id]);
    const inserted = await client.query(
      `INSERT INTO relationsync_reflections (couple_id, report_summary, direct_messages, insight_points, compatibility_level)
       VALUES ($1, $2, $3, $4, $5) RETURNING id, created_at`,
      [couple.id, analysis.couple_summary, JSON.stringify([]), JSON.stringify(analysis), analysis.compatibility_level]
    );
    await client.query('COMMIT');

    res.status(201).json({
      success: true,
      message: 'Couple report generated',
      data: { reportId: inserted.rows[0].id, coupleId: couple.id, analysis: orientCoupleReport(analysis, aIsMe), createdAt: inserted.rows[0].created_at },
    });
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('generateCoupleReport error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  } finally {
    client.release();
  }
};

const getCoupleReport = async (req, res) => {
  try {
    const userId = req.user.id;
    const couple = await findCouple(userId);
    if (!couple) return res.status(404).json({ success: false, message: 'No couple connection found' });

    const report = (await pool.query(
      'SELECT * FROM relationsync_reflections WHERE couple_id = $1 ORDER BY created_at DESC LIMIT 1',
      [couple.id]
    )).rows[0];
    if (!report) return res.status(404).json({ success: false, message: 'No couple report found' });
    if (report.insight_points?.version !== bank.VERSION) return legacyGetCoupleReport(req, res);

    const partnerId = couple.partner_a_id === userId ? couple.partner_b_id : couple.partner_a_id;
    const [mine, theirs] = await Promise.all([latestReport(userId), latestReport(partnerId)]);
    const stale = [mine, theirs].some((r) => r && r.created_at > report.created_at);

    res.json({
      success: true,
      data: {
        reportId: report.id,
        coupleId: couple.id,
        analysis: orientCoupleReport(report.insight_points, couple.partner_a_id === userId),
        createdAt: report.created_at,
        canRefresh: stale,
      },
    });
  } catch (error) {
    console.error('getCoupleReport error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

module.exports = {
  generateReport,
  getReport,
  generateCoupleReport,
  getCoupleReport,
};
