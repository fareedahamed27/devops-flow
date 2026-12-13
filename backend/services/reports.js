// Builds v2 individual and couple reports:
//   1. research-based scores (services/scoring.js)  — always
//   2. insight library content (services/insights.js) — always, works offline
//   3. AI personalisation (Gemini -> OpenRouter)     — when available
const bank = require('../questionnaire/v2');
const { scoreResponses, bandFor } = require('./scoring');
const insights = require('./insights');
const llm = require('./llm');

const STAGE_LABELS = {
  talking: 'talking / getting to know each other', dating: 'dating', exclusive: 'in an exclusive relationship',
  living_together: 'living together', engaged: 'engaged', married: 'married',
  its_complicated: 'in a complicated / undefined relationship', separated: 'separated or on a break',
};
const LENGTH_LABELS = { lt_6m: 'under 6 months', '6m_2y': '6 months to 2 years', '2y_5y': '2 to 5 years', '5y_10y': '5 to 10 years', '10y_plus': 'over 10 years' };
const LIVING_LABELS = { together: 'live together', same_city: 'live apart in the same city', long_distance: 'are long-distance' };

const optionLabels = (key, values) => {
  const q = bank.BY_KEY.get(key);
  return values.map((v) => q.options.find((o) => o.value === v)?.label).filter(Boolean);
};

const describeProfile = (profile) => ({
  first_name: (profile.name || '').split(' ')[0] || null,
  relationship_stage: STAGE_LABELS[profile.relationship_status] || null,
  relationship_length: LENGTH_LABELS[profile.relationship_length] || null,
  living: LIVING_LABELS[profile.living_arrangement] || null,
});

const SYSTEM_PROMPT = `You are RelationSync's relationship coach. Your users are urban, tech-savvy adults in every kind of relationship: dating, living together, long-distance, engaged, married, same-sex or not, with or without plans to marry.

How you write:
- Warm, direct, specific, second person ("you"). Sound like a smart friend who knows the research, not a textbook.
- Ground everything in the scores and research notes you are given. Never invent scores or facts about the user.
- Use the person's context (stage, living situation, what they told you) to make advice concrete.
- Do not assume marriage, children, gender roles, religion or a joint family unless the user's context says so. If family expectations are part of their context, handle them with cultural awareness.
- No diagnoses, no labels like "toxic", no predicting break-ups.
- Keep suggestions small and doable this week.`;

const INDIVIDUAL_SCHEMA = {
  type: 'OBJECT',
  properties: {
    summary: { type: 'STRING', description: '90-130 words: a personal overview of the relationship as the scores describe it' },
    strengths_note: { type: 'STRING', description: '1-2 sentences on what is going well' },
    focus: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          dimension: { type: 'STRING' },
          personal_note: { type: 'STRING', description: '2 sentences, personalised to this user' },
          this_week: { type: 'STRING', description: 'one concrete action for this week' },
        },
        required: ['dimension', 'personal_note', 'this_week'],
      },
    },
    conversation_starters: { type: 'ARRAY', items: { type: 'STRING' } },
    encouragement: { type: 'STRING', description: 'one short closing sentence' },
  },
  required: ['summary', 'strengths_note', 'focus', 'conversation_starters', 'encouragement'],
};

const dimensionView = (d) => ({
  ...d,
  research: bank.DIMENSIONS[d.key].research,
  insight: insights.dimInsight(d.key, d.band),
});

/** @returns {Promise<object>} the analysis object stored in ai_reports.report_json */
const buildIndividualReport = async (responses, profile) => {
  const scores = scoreResponses(responses);
  const fallback = insights.buildFallbackReport(scores, bank.DIMENSIONS);

  const narrative = {
    summary: fallback.summary,
    strengths_note: null,
    focus: fallback.focus.map((f) => ({ ...f, label: bank.DIMENSIONS[f.dimension].label })),
    conversation_starters: fallback.conversation_starters,
    encouragement: null,
  };

  let ai = null;
  try {
    const input = {
      profile: describeProfile(profile),
      goal: optionLabels('goal', scores.goal ? [scores.goal] : [])[0] || null,
      situation: optionLabels('context', scores.context),
      feels_cared_for_by: optionLabels('care_preferences', scores.carePreferences),
      overall: scores.overall,
      areas: scores.dimensions.map((d) => ({ area: d.key, name: d.label, score_out_of_100: d.score, band: d.bandLabel })),
      attachment_tendency: scores.attachment && { style: scores.attachment.label, anxiety: scores.attachment.anxiety, avoidance: scores.attachment.avoidance },
      focus_areas: fallback.focus.map((f) => ({ area: f.dimension, research: bank.DIMENSIONS[f.dimension].research, library_tips: f.tips })),
      strongest_areas: scores.strengths,
    };
    const { data, provider, model } = await llm.generateJson({
      label: 'individual report',
      system: SYSTEM_PROMPT,
      schema: INDIVIDUAL_SCHEMA,
      maxTokens: 1500,
      timeoutMs: 15000,
      budgetMs: 36000,
      messages: [{
        role: 'user',
        content: `Write this person's relationship check-in report as a JSON object with exactly this shape:
{
  "summary": "90-130 words",
  "strengths_note": "1-2 sentences",
  "focus": [
${fallback.focus.map((f) => `    { "dimension": "${f.dimension}", "personal_note": "2 sentences personalised to them", "this_week": "one concrete action for this week" }`).join(',\n')}
  ],
  "conversation_starters": ["question 1", "question 2", "question 3"],
  "encouragement": "one short sentence"
}
Keep the "dimension" values exactly as shown. Every focus item needs both personal_note and this_week.

DATA:
${JSON.stringify(input, null, 2)}`,
      }],
    });

    if (typeof data.summary === 'string' && data.summary.trim()) narrative.summary = data.summary.trim();
    if (typeof data.strengths_note === 'string') narrative.strengths_note = data.strengths_note.trim();
    if (typeof data.encouragement === 'string') narrative.encouragement = data.encouragement.trim();
    if (Array.isArray(data.conversation_starters) && data.conversation_starters.length) {
      narrative.conversation_starters = data.conversation_starters.filter((s) => typeof s === 'string').slice(0, 3);
    }
    if (Array.isArray(data.focus)) {
      for (const f of narrative.focus) {
        const want = [f.dimension, bank.DIMENSIONS[f.dimension].label].map((v) => v.toLowerCase());
        const match = data.focus.find((x) => x && want.includes(String(x.dimension || '').toLowerCase().trim()));
        if (match) {
          f.personal_note = String(match.personal_note || '').trim() || undefined;
          f.this_week = String(match.this_week || '').trim() || undefined;
        }
      }
    }
    ai = { provider, model };
  } catch (err) {
    console.warn(`[report] AI personalisation unavailable, using insight library only: ${err.message}`);
  }

  return {
    version: bank.VERSION,
    overall: scores.overall,
    dimensions: scores.dimensions.map(dimensionView),
    attachment: scores.attachment && {
      ...scores.attachment,
      tips: insights.ATTACHMENT_TIPS[scores.attachment.style],
      research: bank.ATTACHMENT.research,
    },
    strengths: scores.strengths,
    growth: scores.growth,
    narrative,
    goal: scores.goal,
    context: scores.context,
    carePreferences: optionLabels('care_preferences', scores.carePreferences),
    safety: scores.safetyConcern ? insights.SAFETY_RESOURCES : null,
    // Private to this user; the couple report only ever exposes the direction of a gap
    private: { happiness: scores.happiness, perceivedPartnerHappiness: scores.perceivedPartnerHappiness },
    ai,
    generatedAt: new Date().toISOString(),
  };
};

// ── Couple report ───────────────────────────────────────────────
const COUPLE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    couple_summary: { type: 'STRING', description: '90-130 words about the two of them as a couple' },
    talk_about: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: { dimension: { type: 'STRING' }, why: { type: 'STRING' }, try_this: { type: 'STRING' } },
        required: ['dimension', 'why', 'try_this'],
      },
    },
    date_idea: { type: 'STRING', description: 'one specific, low-cost date or ritual idea that fits their situation' },
  },
  required: ['couple_summary', 'talk_about', 'date_idea'],
};

const perceptionDirection = (guess, actual) => {
  if (guess === null || guess === undefined || actual === null || actual === undefined) return null;
  const diff = actual - guess;
  if (Math.abs(diff) <= 1) return 'accurate';
  return diff > 0 ? 'happier_than_you_think' : 'less_happy_than_you_think';
};

/**
 * Only area scores and the direction of perception gaps are used; individual answers,
 * attachment and safety answers are never shared between partners.
 */
const buildCoupleReport = async (mine, partner, names) => {
  const byKey = (a) => new Map(a.dimensions.map((d) => [d.key, d]));
  const A = byKey(mine);
  const B = byKey(partner);

  const comparison = Object.keys(bank.DIMENSIONS)
    .filter((k) => A.has(k) && B.has(k))
    .map((k) => {
      const you = A.get(k).score;
      const them = B.get(k).score;
      const avg = Math.round((you + them) / 2);
      return { key: k, label: bank.DIMENSIONS[k].label, you, partner: them, average: avg, gap: Math.abs(you - them), band: bandFor(avg).key };
    });

  const alignment = comparison.length ? Math.round(100 - comparison.reduce((a, c) => a + c.gap, 0) / comparison.length) : null;
  const health = Math.round(((mine.overall?.score ?? 0) + (partner.overall?.score ?? 0)) / 2);
  const compatibility = alignment === null ? health : Math.round(health * 0.6 + alignment * 0.4);

  const sharedStrengths = comparison.filter((c) => c.you >= 70 && c.partner >= 70).sort((a, b) => b.average - a.average).map((c) => c.key);
  const bigGaps = comparison.filter((c) => c.gap >= 20).sort((a, b) => b.gap - a.gap).map((c) => c.key);
  const sharedGrowth = comparison.filter((c) => c.average < 60).sort((a, b) => a.average - b.average).map((c) => c.key);
  const talkKeys = [...new Set([...bigGaps, ...sharedGrowth])].slice(0, 3);

  const talkAbout = talkKeys.map((k) => ({
    dimension: k,
    label: bank.DIMENSIONS[k].label,
    why: bigGaps.includes(k)
      ? `You two see ${bank.DIMENSIONS[k].label.toLowerCase()} quite differently, which is worth understanding before it becomes a source of friction.`
      : `This is an area you\'re both finding hard right now.`,
    try_this: insights.LIB[k].exercise.title,
    exercise: insights.LIB[k].exercise,
    starter: insights.LIB[k].starter,
  }));

  const perception = {
    you_about_partner: perceptionDirection(mine.private?.perceivedPartnerHappiness, partner.private?.happiness),
    partner_about_you: perceptionDirection(partner.private?.perceivedPartnerHappiness, mine.private?.happiness),
  };

  let couple_summary = health >= 70
    ? `${names.you} and ${names.partner}, you\'re doing well together overall, with ${sharedStrengths.length ? bank.DIMENSIONS[sharedStrengths[0]].label.toLowerCase() : 'several areas'} as a shared strength.`
    : health >= 45
      ? `${names.you} and ${names.partner}, you have a solid base with some areas that need attention from both of you.`
      : `${names.you} and ${names.partner}, things feel hard for you both right now. Working on it together, possibly with a counsellor, is a strong next step.`;
  if (talkAbout.length) couple_summary += ` The most useful conversation to have next is about ${talkAbout[0].label.toLowerCase()}.`;
  let date_idea = null;
  let ai = null;

  try {
    const { data, provider, model } = await llm.generateJson({
      label: 'couple report',
      system: SYSTEM_PROMPT,
      schema: COUPLE_SCHEMA,
      maxTokens: 1200,
      timeoutMs: 15000,
      budgetMs: 36000,
      messages: [{
        role: 'user',
        content: `Write a couple report as a JSON object with exactly this shape:
{
  "couple_summary": "90-130 words",
  "talk_about": [
${talkAbout.map((t) => `    { "dimension": "${t.dimension}", "why": "1-2 sentences", "try_this": "one concrete suggestion" }`).join(',\n') || '    '}
  ],
  "date_idea": "one specific, low-cost idea that fits their situation"
}
Keep the "dimension" values exactly as shown.
Address both partners by first name. Be balanced: never take sides, never imply one partner is the problem or must change, and frame gaps as something to understand together. Don't quote numbers in the text (the app shows the scores); describe them in words.

DATA:
${JSON.stringify({
  partners: [names.you, names.partner],
  overall_health_out_of_100: health,
  alignment_out_of_100: alignment,
  areas: comparison.map((c) => ({ area: c.key, name: c.label, [names.you]: c.you, [names.partner]: c.partner })),
  shared_strengths: sharedStrengths,
  talk_about_areas: talkAbout.map((t) => ({ area: t.dimension, reason: bigGaps.includes(t.dimension) ? 'they see it differently' : 'both find it hard', suggested_exercise: t.exercise.title })),
  situation: optionLabels('context', [...new Set([...(mine.context || []), ...(partner.context || [])])]),
}, null, 2)}`,
      }],
    });
    if (typeof data.couple_summary === 'string' && data.couple_summary.trim()) couple_summary = data.couple_summary.trim();
    if (typeof data.date_idea === 'string') date_idea = data.date_idea.trim();
    if (Array.isArray(data.talk_about)) {
      for (const t of talkAbout) {
        const m = data.talk_about.find((x) => x && x.dimension === t.dimension);
        if (m?.why) t.why = String(m.why).trim();
        if (m?.try_this) t.try_this = String(m.try_this).trim();
      }
    }
    ai = { provider, model };
  } catch (err) {
    console.warn(`[report] couple AI personalisation unavailable: ${err.message}`);
  }

  const level = compatibility >= 75 ? 'Thriving' : compatibility >= 60 ? 'Growing' : compatibility >= 45 ? 'Needs care' : 'Struggling';

  return {
    version: bank.VERSION,
    compatibility_score: compatibility,
    compatibility_level: level,
    health,
    alignment,
    comparison,
    shared_strengths: sharedStrengths,
    talk_about: talkAbout,
    perception,
    couple_summary,
    date_idea,
    ai,
    generatedAt: new Date().toISOString(),
  };
};

/** The couple report from the viewer's side: "you" is always the person viewing. */
const orientCoupleReport = (analysis, viewerIsA) => {
  if (viewerIsA || analysis.version !== bank.VERSION) return analysis;
  return {
    ...analysis,
    comparison: analysis.comparison.map((c) => ({ ...c, you: c.partner, partner: c.you })),
    perception: { you_about_partner: analysis.perception.partner_about_you, partner_about_you: analysis.perception.you_about_partner },
  };
};

module.exports = { buildIndividualReport, buildCoupleReport, orientCoupleReport, describeProfile, STAGE_LABELS, LENGTH_LABELS, LIVING_LABELS };
