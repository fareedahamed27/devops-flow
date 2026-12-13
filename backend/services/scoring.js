// Rule-based scoring for the v2 check-in. Deterministic, works without any AI.
const bank = require('../questionnaire/v2');

const BANDS = [
  { key: 'needs_attention', label: 'Needs attention', below: 45 },
  { key: 'mixed', label: 'Mixed', below: 70 },
  { key: 'strong', label: 'Strong', below: Infinity },
];
const bandFor = (score) => BANDS.find((b) => score < b.below);

const ATTACHMENT_STYLES = {
  secure: { label: 'Mostly secure', summary: 'You generally feel comfortable with closeness and don\'t worry much about losing your partner.' },
  anxious: { label: 'Leans anxious', summary: 'You value closeness a lot and can worry about whether your partner feels the same, especially when they seem distant.' },
  avoidant: { label: 'Leans avoidant', summary: 'You value independence and can feel uneasy relying on someone or opening up fully, especially when things get intense.' },
  anxious_avoidant: { label: 'Mixed: anxious and avoidant', summary: 'You can want closeness and fear it at the same time: worrying about distance, then pulling back when things get close.' },
};

// 0..1 for one answered item, or null if it isn't scorable / was skipped.
const itemScore = (q, answer) => {
  if (answer === '' || answer === null || answer === undefined) return null;
  let x;
  if (q.type === 'likert' || q.type === 'frequency') {
    const v = Number(answer);
    if (!(v >= 1 && v <= 5)) return null;
    x = (v - 1) / 4;
  } else if (q.type === 'slider') {
    const v = Number(answer);
    if (Number.isNaN(v)) return null;
    x = (v - q.scale.min) / (q.scale.max - q.scale.min);
  } else if (q.type === 'choice') {
    const opt = q.options.find((o) => o.value === answer);
    if (!opt || typeof opt.score !== 'number') return null;
    x = opt.score;
  } else {
    return null;
  }
  return q.reverse ? 1 - x : x;
};

const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
const parseMulti = (s) => { try { const a = JSON.parse(s); return Array.isArray(a) ? a : []; } catch { return []; } };

/**
 * @param {{question_id:number, answer_text:string}[]} responses
 */
const scoreResponses = (responses) => {
  const answers = new Map();
  for (const r of responses) {
    const q = bank.BY_ID.get(Number(r.question_id));
    if (q) answers.set(q.key, r.answer_text);
  }

  // Dimensions
  const buckets = {};
  const attachment = { anxiety: [], avoidance: [] };
  for (const q of bank.QUESTIONS) {
    if (!answers.has(q.key)) continue;
    const s = itemScore(q, answers.get(q.key));
    if (s === null) continue;
    if (q.attachment) attachment[q.attachment].push(s);
    else if (q.dimension && q.scored) (buckets[q.dimension] ||= []).push(s);
  }

  const dimensions = Object.entries(bank.DIMENSIONS)
    .filter(([key]) => buckets[key]?.length)
    .map(([key, def]) => {
      const score = Math.round(mean(buckets[key]) * 100);
      const band = bandFor(score);
      return { key, label: def.label, score, band: band.key, bandLabel: band.label, answered: buckets[key].length };
    });

  const totalWeight = dimensions.reduce((a, d) => a + bank.DIMENSIONS[d.key].weight, 0);
  const overallScore = totalWeight
    ? Math.round(dimensions.reduce((a, d) => a + d.score * bank.DIMENSIONS[d.key].weight, 0) / totalWeight)
    : null;

  // Attachment tendencies (0..100, higher = more of that tendency)
  let attachmentResult = null;
  if (attachment.anxiety.length && attachment.avoidance.length) {
    const anxiety = Math.round(mean(attachment.anxiety) * 100);
    const avoidance = Math.round(mean(attachment.avoidance) * 100);
    const style = anxiety >= 50
      ? (avoidance >= 50 ? 'anxious_avoidant' : 'anxious')
      : (avoidance >= 50 ? 'avoidant' : 'secure');
    attachmentResult = { anxiety, avoidance, style, ...ATTACHMENT_STYLES[style] };
  }

  const sorted = [...dimensions].sort((a, b) => b.score - a.score);
  const strengths = sorted.filter((d) => d.band === 'strong').slice(0, 3).map((d) => d.key);
  const growth = [...sorted].reverse().filter((d) => d.score < 70).slice(0, 3).map((d) => d.key);

  const safetyAnswer = answers.get('safety');
  const num = (key) => (answers.has(key) && answers.get(key) !== '' ? Number(answers.get(key)) : null);

  return {
    version: bank.VERSION,
    overall: overallScore === null ? null : { score: overallScore, band: bandFor(overallScore).key, bandLabel: bandFor(overallScore).label },
    dimensions,
    attachment: attachmentResult,
    strengths,
    growth,
    context: parseMulti(answers.get('context') || '[]').filter((v) => v !== 'none'),
    goal: answers.get('goal') || null,
    carePreferences: parseMulti(answers.get('care_preferences') || '[]'),
    happiness: num('sat_overall'),
    perceivedPartnerHappiness: num('perceived_partner_happiness'),
    safetyConcern: safetyAnswer === 'sometimes' || safetyAnswer === 'often',
    answeredCount: answers.size,
  };
};

module.exports = { scoreResponses, bandFor, BANDS, ATTACHMENT_STYLES };
