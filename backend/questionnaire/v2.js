// RelationSync check-in, version 2.
//
// Single source of truth for the questionnaire: the UI renders it (GET /api/questions),
// the scoring engine scores it (services/scoring.js) and the server seeds it into the
// database at startup (questionnaire/sync.js).
//
// Items are original wording. Each dimension measures a construct from published
// relationship research (see `research` in DIMENSIONS); they are NOT copies of licensed
// scales and have not been validated as a clinical instrument.
//
// Rules for editing:
//  - Never change the `id` of a question that has been live; add new ids instead.
//  - `reverse: true` means agreeing is the unhealthy end (it is flipped before scoring).
//  - Free-text questions are intentionally absent in v2 (planned for a later "go deeper" step).

const VERSION = 'v2';

const AGREE5 = [
  { value: '1', label: 'Strongly disagree' },
  { value: '2', label: 'Disagree' },
  { value: '3', label: 'Neutral' },
  { value: '4', label: 'Agree' },
  { value: '5', label: 'Strongly agree' },
];

const FREQ5 = [
  { value: '1', label: 'Never' },
  { value: '2', label: 'Rarely' },
  { value: '3', label: 'Sometimes' },
  { value: '4', label: 'Often' },
  { value: '5', label: 'Almost always' },
];

const SECTIONS = [
  { key: 'about', title: 'About you two', subtitle: 'A little context so the questions fit your relationship.' },
  { key: 'connection', title: 'How it feels', subtitle: 'Your overall sense of the relationship right now.' },
  { key: 'everyday', title: 'Everyday connection', subtitle: 'Appreciation, support and closeness.' },
  { key: 'communication', title: 'Talking and disagreeing', subtitle: 'How you communicate and handle conflict.' },
  { key: 'trust', title: 'Trust and security', subtitle: 'Reliability, honesty and how secure you feel.' },
  { key: 'life', title: 'Life together', subtitle: 'Goals, space, stress and the mental load.' },
  { key: 'situation', title: 'Your situation', subtitle: 'A few questions based on what you told us at the start.' },
  { key: 'you', title: 'About you', subtitle: 'How you tend to feel in relationships. Only you see these answers.' },
];

// weight: contribution to the overall score (heavier = stronger predictor in the research).
// optional: only scored when the user answered its module questions.
const DIMENSIONS = {
  satisfaction: {
    label: 'Satisfaction',
    weight: 1.5,
    research: 'Short satisfaction measures such as the Couples Satisfaction Index (Funk & Rogge, 2007) show that a few well-chosen questions capture how satisfied someone is reliably.',
  },
  commitment: {
    label: 'Your commitment',
    weight: 1.0,
    research: 'In Rusbult\'s investment model, commitment is the strongest single predictor of whether couples stay together, and of everyday pro-relationship behaviour such as forgiving and accommodating.',
  },
  partner_commitment: {
    label: 'Feeling secure in your partner',
    weight: 1.4,
    research: 'A machine-learning study of 43 long-term couple datasets (Joel et al., 2020, PNAS) found that how committed you believe your partner is was the strongest predictor of relationship quality.',
  },
  appreciation: {
    label: 'Appreciation',
    weight: 1.3,
    research: 'Feeling appreciated, and expressing appreciation, predicts higher satisfaction and commitment over time (Gordon et al., 2012). It was also a top predictor in Joel et al. (2020).',
  },
  responsiveness: {
    label: 'Feeling understood',
    weight: 1.1,
    research: 'Perceived partner responsiveness (feeling understood, validated and cared for) is the core of intimacy in Reis & Shaver\'s model, and supporting each other through stress ("dyadic coping", Bodenmann) protects relationships.',
  },
  communication: {
    label: 'Communication',
    weight: 1.0,
    research: 'Couples who can raise hard topics without escalating, and who keep talking beyond logistics, report higher satisfaction. Regularly holding back your real views ("self-silencing") is linked to lower satisfaction and well-being.',
  },
  conflict: {
    label: 'Handling conflict',
    weight: 1.2,
    research: 'Gottman\'s studies found that criticism, contempt, defensiveness and stonewalling predict distress and break-ups, while successful repair attempts after a fight buffer them. Disagreeing is normal; how you fight matters.',
  },
  trust: {
    label: 'Trust',
    weight: 1.1,
    research: 'Trust combines predictability, dependability and faith in your partner (Rempel, Holmes & Zanna, 1985). Checking a partner\'s phone usually follows insecurity rather than fixing it.',
  },
  intimacy: {
    label: 'Closeness and intimacy',
    weight: 1.2,
    research: 'Emotional closeness, everyday affection and, for many couples, sexual satisfaction are among the strongest predictors of relationship quality (Joel et al., 2020).',
  },
  shared_future: {
    label: 'Shared future',
    weight: 0.9,
    research: 'Couples who talk about and decide on their future, rather than "sliding" into big steps (Stanley, Rhoades & Markman, 2006), tend to be more stable and satisfied.',
  },
  autonomy: {
    label: 'Space and support for goals',
    weight: 0.8,
    research: 'A partner who supports your goals and independence acts as a "secure base" (Feeney, 2004): people with that support explore more, achieve more and feel more satisfied.',
  },
  balance: {
    label: 'Everyday life balance',
    weight: 0.8,
    research: 'Outside stress spills over into how partners treat each other (Neff & Karney, 2009), phones and screens interrupting couple time ("technoference", McDaniel & Coyne, 2016) lowers satisfaction, and feeling the household load is unfair erodes connection.',
  },
  money: {
    label: 'Money',
    weight: 0.7,
    optional: true,
    research: 'Disagreements about money are among the strongest predictors of conflict and divorce (Dew, Britt & Huston, 2012), more than how much money a couple has.',
  },
  family: {
    label: 'Family and boundaries',
    weight: 0.7,
    optional: true,
    research: 'Where families are closely involved, couples who act as a united team and agree on boundaries protect their relationship from outside pressure.',
  },
};

// Attachment tendencies are reported separately (not "higher is better"),
// based on the two dimensions in the ECR-R model (Fraley, Waller & Brennan, 2000).
const ATTACHMENT = {
  research: 'Attachment research (Fraley, Waller & Brennan, 2000) describes two independent tendencies: anxiety about closeness being lost, and avoidance of depending on others. They are patterns, not fixed labels, and often shift in a secure relationship.',
};

const Q = [];
let nextId = 1001;
const add = (q) => { Q.push({ id: nextId++, ...q }); };

// ── About you two (context, not scored) ──────────────────────────
add({
  key: 'context', section: 'about', type: 'multi', scored: false,
  text: 'Which of these are true for you right now?',
  hint: 'Pick all that apply. We\'ll add a few questions that fit your situation.',
  options: [
    { value: 'living_together', label: 'We live together' },
    { value: 'long_distance', label: 'We\'re long-distance' },
    { value: 'kids', label: 'We have kids' },
    { value: 'family_expectations', label: 'Family expectations play a big role' },
    { value: 'intercultural', label: 'We come from different cultures, religions or regions' },
    { value: 'shared_finances', label: 'We share money or big expenses' },
    { value: 'none', label: 'None of these', exclusive: true },
  ],
});
add({
  key: 'goal', section: 'about', type: 'choice', scored: false,
  text: 'What brings you here today?',
  options: [
    { value: 'check_in', label: 'A general check-in on how we\'re doing' },
    { value: 'communicate_better', label: 'We want to communicate better' },
    { value: 'rough_patch', label: 'We\'re going through a rough patch' },
    { value: 'big_decision', label: 'We\'re facing a big decision (moving in, marriage, kids, a move)' },
    { value: 'reconnect', label: 'We\'ve drifted apart and want to reconnect' },
    { value: 'curious', label: 'Just curious' },
  ],
});

// ── How it feels ────────────────────────────────────────────────
add({
  key: 'sat_overall', section: 'connection', dimension: 'satisfaction', type: 'slider',
  text: 'Overall, how happy are you in your relationship right now?',
  scale: { min: 0, max: 10, minLabel: 'Very unhappy', maxLabel: 'Extremely happy',
    bands: [
      { upTo: 2, label: 'Really struggling' },
      { upTo: 4, label: 'Unhappy more often than not' },
      { upTo: 6, label: 'Somewhere in the middle' },
      { upTo: 8, label: 'Mostly happy' },
      { upTo: 10, label: 'Very happy' },
    ] },
});
add({ key: 'sat_ideal', section: 'connection', dimension: 'satisfaction', type: 'likert', options: AGREE5,
  text: 'My relationship is close to what I want it to be.' });
add({ key: 'sat_choose_again', section: 'connection', dimension: 'satisfaction', type: 'likert', options: AGREE5,
  text: 'If I could go back, I\'d choose this person again.' });
add({ key: 'commit_future', section: 'connection', dimension: 'commitment', type: 'likert', options: AGREE5,
  text: 'I picture us still together a year from now.' });
add({ key: 'commit_leaving', section: 'connection', dimension: 'commitment', type: 'likert', options: AGREE5, reverse: true,
  text: 'I sometimes seriously think about ending this relationship.' });
add({ key: 'pc_confident', section: 'connection', dimension: 'partner_commitment', type: 'likert', options: AGREE5,
  text: 'I\'m confident my partner is committed to us.' });
add({ key: 'pc_priority', section: 'connection', dimension: 'partner_commitment', type: 'likert', options: AGREE5,
  text: 'My partner treats our relationship as a priority, not an afterthought.' });
add({
  key: 'perceived_partner_happiness', section: 'connection', type: 'slider', scored: false, perception: 'sat_overall',
  text: 'How happy do you think your partner is in this relationship?',
  hint: 'If you\'re paired, we compare this with what your partner actually says. Neither of you sees the other\'s answers.',
  scale: { min: 0, max: 10, minLabel: 'Very unhappy', maxLabel: 'Extremely happy' },
});

// ── Everyday connection ─────────────────────────────────────────
add({ key: 'appr_received', section: 'everyday', dimension: 'appreciation', type: 'frequency', options: FREQ5,
  text: 'My partner tells or shows me they appreciate me.' });
add({ key: 'appr_given', section: 'everyday', dimension: 'appreciation', type: 'frequency', options: FREQ5,
  text: 'I tell or show my partner what I appreciate about them.' });
add({ key: 'resp_understood', section: 'everyday', dimension: 'responsiveness', type: 'likert', options: AGREE5,
  text: 'When I share something that matters to me, my partner really gets it.' });
add({ key: 'resp_cared', section: 'everyday', dimension: 'responsiveness', type: 'likert', options: AGREE5,
  text: 'My partner makes me feel cared for, not just listened to.' });
add({ key: 'resp_stress', section: 'everyday', dimension: 'responsiveness', type: 'frequency', options: FREQ5,
  text: 'When I\'m stressed, my partner notices and steps in to help.' });
add({ key: 'int_close', section: 'everyday', dimension: 'intimacy', type: 'likert', options: AGREE5,
  text: 'I feel emotionally close to my partner.' });
add({ key: 'int_affection', section: 'everyday', dimension: 'intimacy', type: 'frequency', options: FREQ5,
  text: 'We have as much physical affection (hugs, cuddles, holding hands) as I\'d like.' });
add({
  key: 'int_sex', section: 'everyday', dimension: 'intimacy', type: 'slider', optional: true, sensitive: true,
  text: 'How satisfied are you with your sex life together?',
  hint: 'Skip this if it doesn\'t apply or you\'d rather not say.',
  scale: { min: 0, max: 10, minLabel: 'Very unsatisfied', maxLabel: 'Very satisfied' },
});
add({
  key: 'care_preferences', section: 'everyday', type: 'multi', scored: false, maxSelect: 2,
  text: 'What makes you feel most cared for?',
  hint: 'Pick up to two.',
  options: [
    { value: 'words', label: 'Kind words and encouragement' },
    { value: 'time', label: 'Undistracted time together' },
    { value: 'touch', label: 'Physical affection' },
    { value: 'acts', label: 'Help with things on my plate' },
    { value: 'gifts', label: 'Thoughtful surprises or gifts' },
    { value: 'goals', label: 'Backing my goals and ambitions' },
    { value: 'plans', label: 'Making plans together' },
  ],
});

// ── Talking and disagreeing ─────────────────────────────────────
add({ key: 'comm_hard_topics', section: 'communication', dimension: 'communication', type: 'frequency', options: FREQ5,
  text: 'We can talk about difficult topics without it turning into a fight.' });
add({ key: 'comm_real_talk', section: 'communication', dimension: 'communication', type: 'frequency', options: FREQ5,
  text: 'We have real conversations (beyond logistics and scrolling) a few times a week.' });
add({ key: 'comm_self_silence', section: 'communication', dimension: 'communication', type: 'frequency', options: FREQ5, reverse: true,
  text: 'I hold back what I really think to avoid an argument.' });
add({
  key: 'conflict_pattern', section: 'communication', dimension: 'conflict', type: 'choice',
  text: 'When a disagreement heats up, what usually happens?',
  options: [
    { value: 'work_it_out', label: 'We stay respectful and work it out', score: 1 },
    { value: 'pause_return', label: 'We take a break, then come back to it', score: 0.85 },
    { value: 'avoid', label: 'We drop it and avoid the topic', score: 0.4 },
    { value: 'shut_down', label: 'One of us shuts down or walks away', score: 0.3 },
    { value: 'blame', label: 'It turns into blame or criticism', score: 0.2 },
    { value: 'contempt', label: 'It gets mean: sarcasm, eye-rolling, insults', score: 0 },
  ],
});
add({ key: 'conflict_personal', section: 'communication', dimension: 'conflict', type: 'frequency', options: FREQ5, reverse: true,
  text: 'Arguments get personal: criticising who the other person is, not what they did.' });
add({ key: 'conflict_repair', section: 'communication', dimension: 'conflict', type: 'frequency', options: FREQ5,
  text: 'After a fight, one of us reaches out (a joke, a hug, an apology) and it helps.' });

// ── Trust and security ──────────────────────────────────────────
add({ key: 'trust_honest', section: 'trust', dimension: 'trust', type: 'likert', options: AGREE5,
  text: 'My partner is honest with me, even when it\'s uncomfortable.' });
add({ key: 'trust_reliable', section: 'trust', dimension: 'trust', type: 'likert', options: AGREE5,
  text: 'I can count on my partner to do what they say they\'ll do.' });
add({ key: 'trust_checking', section: 'trust', dimension: 'trust', type: 'frequency', options: FREQ5, reverse: true,
  text: 'I feel the urge to check my partner\'s phone, chats or social media.' });
add({
  key: 'safety', section: 'trust', type: 'choice', scored: false, sensitive: true, optional: true,
  text: 'Do you ever feel afraid of your partner, or pressured into things you don\'t want to do?',
  hint: 'Only you see this answer. It is never shared with your partner.',
  options: [
    { value: 'never', label: 'Never' },
    { value: 'rarely', label: 'Rarely' },
    { value: 'sometimes', label: 'Sometimes' },
    { value: 'often', label: 'Often' },
    { value: 'prefer_not', label: 'I\'d rather not say' },
  ],
});

// ── Life together ───────────────────────────────────────────────
add({ key: 'future_same_goals', section: 'life', dimension: 'shared_future', type: 'likert', options: AGREE5,
  text: 'We want the same big things: where to live, marriage, kids, lifestyle.' });
add({ key: 'future_talked', section: 'life', dimension: 'shared_future', type: 'likert', options: AGREE5,
  text: 'We\'ve actually talked about where this relationship is going.' });
add({ key: 'auto_goals', section: 'life', dimension: 'autonomy', type: 'likert', options: AGREE5,
  text: 'My partner supports my career, goals and ambitions.' });
add({ key: 'auto_space', section: 'life', dimension: 'autonomy', type: 'likert', options: AGREE5,
  text: 'I have enough space for my own friends, hobbies and time alone.' });
add({ key: 'bal_mental_load', section: 'life', dimension: 'balance', type: 'likert', options: AGREE5,
  text: 'The mental load (chores, planning, remembering things) feels fairly shared.' });
add({ key: 'bal_screens', section: 'life', dimension: 'balance', type: 'frequency', options: FREQ5, reverse: true,
  text: 'Phones, work or screens get in the way of our time together.' });
add({ key: 'bal_stress_spill', section: 'life', dimension: 'balance', type: 'frequency', options: FREQ5, reverse: true,
  text: 'Stress from work, money or family spills over into how we treat each other.' });

// ── Your situation (modules; shown based on `context`) ──────────
add({ key: 'lt_team', section: 'situation', module: 'living_together', dimension: 'balance', type: 'likert', options: AGREE5,
  text: 'Living together feels like being a team, not a constant negotiation.' });
add({ key: 'lt_space', section: 'situation', module: 'living_together', dimension: 'autonomy', type: 'likert', options: AGREE5,
  text: 'We each get enough personal space at home.' });
add({ key: 'ld_rhythm', section: 'situation', module: 'long_distance', dimension: 'communication', type: 'likert', options: AGREE5,
  text: 'We have a rhythm of calls and texts that works for both of us.' });
add({ key: 'ld_plan', section: 'situation', module: 'long_distance', dimension: 'shared_future', type: 'likert', options: AGREE5,
  text: 'We have a plan for our next visit, or for eventually closing the distance.' });
add({ key: 'kids_shared', section: 'situation', module: 'kids', dimension: 'balance', type: 'likert', options: AGREE5,
  text: 'Parenting feels like a shared responsibility.' });
add({ key: 'kids_couple_time', section: 'situation', module: 'kids', dimension: 'intimacy', type: 'frequency', options: FREQ5,
  text: 'We still make time for us as a couple, not just as parents.' });
add({ key: 'fam_tension', section: 'situation', module: 'family_expectations', dimension: 'family', type: 'likert', options: AGREE5, reverse: true,
  text: 'Family expectations create tension between us.' });
add({ key: 'fam_team', section: 'situation', module: 'family_expectations', dimension: 'family', type: 'likert', options: AGREE5,
  text: 'When family pushes on our choices, we stand together as a team.' });
add({ key: 'ic_open', section: 'situation', module: 'intercultural', dimension: 'communication', type: 'likert', options: AGREE5,
  text: 'We talk openly about our cultural or religious differences.' });
add({ key: 'ic_agreed', section: 'situation', module: 'intercultural', dimension: 'shared_future', type: 'likert', options: AGREE5,
  text: 'We\'ve agreed how we\'ll handle different traditions (festivals, food, family, kids).' });
add({ key: 'money_aligned', section: 'situation', module: 'shared_finances', dimension: 'money', type: 'likert', options: AGREE5,
  text: 'We\'re on the same page about spending and saving.' });
add({ key: 'money_stress', section: 'situation', module: 'shared_finances', dimension: 'money', type: 'likert', options: AGREE5, reverse: true,
  text: 'Money is a source of stress or secrecy between us.' });

// ── About you (attachment tendencies; private) ──────────────────
add({ key: 'att_anx_worry', section: 'you', attachment: 'anxiety', type: 'likert', options: AGREE5,
  text: 'I worry my partner doesn\'t care about me as much as I care about them.' });
add({ key: 'att_anx_reply', section: 'you', attachment: 'anxiety', type: 'likert', options: AGREE5,
  text: 'If my partner doesn\'t reply for a while, I start to feel anxious.' });
add({ key: 'att_anx_reassure', section: 'you', attachment: 'anxiety', type: 'likert', options: AGREE5,
  text: 'I often need reassurance that my partner loves me.' });
add({ key: 'att_av_depend', section: 'you', attachment: 'avoidance', type: 'likert', options: AGREE5,
  text: 'I find it hard to depend on my partner.' });
add({ key: 'att_av_open', section: 'you', attachment: 'avoidance', type: 'likert', options: AGREE5, reverse: true,
  text: 'I\'m comfortable opening up to my partner about how I feel.' });
add({ key: 'att_av_pullback', section: 'you', attachment: 'avoidance', type: 'likert', options: AGREE5,
  text: 'When things get very close, I feel the urge to pull back a little.' });

const QUESTIONS = Q.map((q) => ({ scored: true, optional: false, sensitive: false, ...q }));
const BY_ID = new Map(QUESTIONS.map((q) => [q.id, q]));
const BY_KEY = new Map(QUESTIONS.map((q) => [q.key, q]));
const ID_RANGE = { min: QUESTIONS[0].id, max: QUESTIONS[QUESTIONS.length - 1].id };

const isV2QuestionId = (id) => BY_ID.has(Number(id));

// Validate a raw answer for a question; returns the normalised string to store, or null if invalid.
const normaliseAnswer = (q, raw) => {
  if (raw === null || raw === undefined || raw === '') return q.optional ? '' : null;
  const value = String(raw).trim();
  if (q.type === 'slider') {
    const n = Number(value);
    return Number.isInteger(n) && n >= q.scale.min && n <= q.scale.max ? String(n) : null;
  }
  if (q.type === 'multi') {
    let arr;
    try { arr = Array.isArray(raw) ? raw : JSON.parse(value); } catch { return null; }
    if (!Array.isArray(arr)) return null;
    const allowed = new Set(q.options.map((o) => o.value));
    const clean = [...new Set(arr.map(String))].filter((v) => allowed.has(v));
    if (clean.length !== arr.length) return null;
    if (q.maxSelect && clean.length > q.maxSelect) return null;
    return JSON.stringify(clean);
  }
  return q.options.some((o) => o.value === value) ? value : null;
};

// Public shape for the UI (no scoring internals).
const publicQuestionnaire = () => ({
  version: VERSION,
  sections: SECTIONS,
  questions: QUESTIONS.map((q) => ({
    id: q.id,
    key: q.key,
    section: q.section,
    type: q.type,
    text: q.text,
    hint: q.hint,
    module: q.module,
    optional: q.optional,
    sensitive: q.sensitive,
    maxSelect: q.maxSelect,
    scale: q.scale,
    options: q.options?.map((o) => ({ value: o.value, label: o.label, ...(o.exclusive && { exclusive: true }) })),
  })),
});

module.exports = {
  VERSION,
  SECTIONS,
  DIMENSIONS,
  ATTACHMENT,
  QUESTIONS,
  BY_ID,
  BY_KEY,
  ID_RANGE,
  isV2QuestionId,
  normaliseAnswer,
  publicQuestionnaire,
};
