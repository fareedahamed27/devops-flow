// Insight library: what each score means and what to try, written from relationship-research
// findings and common couples-therapy practice. Used as-is when the AI is unavailable, and given
// to the AI as grounding so its advice stays evidence-based.
//
// Not a substitute for a licensed counsellor; have a professional review this before marketing it as such.

const LIB = {
  satisfaction: {
    strong: { summary: 'You\'re genuinely happy with this relationship. That\'s a real foundation, not luck.', tips: ['Name out loud what\'s working; couples who notice the good protect it.', 'Keep investing in small rituals (a weekly date, a daily check-in) even when things are easy.'] },
    mixed: { summary: 'Parts of the relationship work well and parts don\'t feel like what you want yet.', tips: ['Get specific: write down the one change that would make the biggest difference to you.', 'Share that one thing with your partner as a wish ("I\'d love it if…"), not a complaint.'] },
    needs_attention: { summary: 'You\'re not very happy in the relationship right now. That\'s important information, not a verdict.', tips: ['Notice whether this feeling is recent (a stressful season) or long-standing.', 'Consider a session with a couples counsellor; it\'s most effective before resentment sets in.'] },
    exercise: { title: 'The "one wish" conversation', minutes: 15, steps: ['Each of you finishes the sentence "I\'d feel even closer to you if…".', 'The listener repeats it back in their own words before responding.', 'Pick one wish each to try for the next week.'] },
    starter: 'What\'s one thing that would make our relationship feel even better for you this month?',
  },
  commitment: {
    strong: { summary: 'You\'re clearly invested in this relationship and see a future in it.', tips: ['Commitment shows in small choices: keep choosing your partner when it\'s inconvenient.', 'Tell your partner you\'re in it for the long run; people rarely hear it as often as they need to.'] },
    mixed: { summary: 'You\'re committed, with some doubts in the background.', tips: ['Doubts are normal. Ask yourself whether they\'re about the person or about a specific problem.', 'If it\'s a specific problem, it can usually be worked on; name it.'] },
    needs_attention: { summary: 'You have real doubts about staying in this relationship.', tips: ['Give yourself permission to explore the doubt honestly instead of pushing it away.', 'Talking it through with a counsellor (alone or together) can bring clarity either way.'] },
    exercise: { title: 'Doubt journal', minutes: 10, steps: ['For a week, note when you feel doubtful and what just happened.', 'At the end, look for patterns: specific situations, times or topics.', 'Bring the clearest pattern to your partner as something to solve together.'] },
    starter: 'Where do you see us in a year, and what would help us get there?',
  },
  partner_commitment: {
    strong: { summary: 'You feel secure that your partner is committed to you. Research ranks this as the single strongest predictor of a good relationship.', tips: ['Return the favour: say and show your own commitment regularly.', 'When conflicts come up, remember they happen inside a secure base.'] },
    mixed: { summary: 'You mostly trust your partner\'s commitment, but sometimes wonder.', tips: ['Notice what makes you wonder: is it something they do, or a worry you carry?', 'Ask for what reassures you ("It means a lot when you…"), concretely.'] },
    needs_attention: { summary: 'You\'re not sure your partner is committed to you, and that uncertainty weighs on everything else.', tips: ['This is worth raising directly, calmly: "I sometimes feel unsure where I stand with you."', 'Look for consistent actions over time, not just words in the moment.'] },
    exercise: { title: 'Reassurance map', minutes: 15, steps: ['Each of you lists three things the other does that make you feel chosen.', 'Swap lists. Notice what surprised you.', 'Agree on one thing each of you will do more of.'] },
    starter: 'What makes you feel most sure that we\'re in this together?',
  },
  appreciation: {
    strong: { summary: 'Appreciation flows both ways in your relationship. This is one of the best protective habits a couple can have.', tips: ['Keep it specific ("Thanks for handling dinner when I was exhausted") rather than general.', 'Appreciate who they are, not only what they do.'] },
    mixed: { summary: 'Appreciation happens, but not as often or as evenly as it could.', tips: ['Try one specific thank-you a day for a week; it shifts the tone faster than you\'d expect.', 'If you feel unappreciated, tell your partner what kind of appreciation lands for you.'] },
    needs_attention: { summary: 'Appreciation is rare right now, and that tends to make every other problem feel bigger.', tips: ['Start with yourself: notice and voice one thing you value about your partner today.', 'Ask your partner: "What do you wish I noticed more?"'] },
    exercise: { title: 'Three good things', minutes: 5, steps: ['Every evening for a week, tell each other one thing the other did that you appreciated.', 'Be specific about what they did and how it felt.', 'No "but" afterwards; just say thank you.'] },
    starter: 'What\'s something I do that you appreciate but haven\'t told me about?',
  },
  responsiveness: {
    strong: { summary: 'You feel understood and cared for by your partner, which is the core of intimacy.', tips: ['Keep turning towards each other\'s small bids for attention (a comment, a look, a meme).', 'When stress hits, ask "Do you want advice, or do you want me to listen?"'] },
    mixed: { summary: 'Sometimes you feel understood, sometimes you don\'t.', tips: ['Tell your partner what kind of response helps you: listening, solving, distracting, or a hug.', 'When your partner shares, reflect back what you heard before giving your view.'] },
    needs_attention: { summary: 'You often don\'t feel understood or supported by your partner.', tips: ['Share a recent moment when you felt alone with something, and what you needed instead.', 'Ask your partner the same question; feeling unheard is often mutual.'] },
    exercise: { title: 'Stress-reducing conversation', minutes: 20, steps: ['Each of you talks for 10 minutes about a stress outside the relationship (work, family, health).', 'The listener only asks questions and shows understanding; no advice, no taking the other side.', 'End with "What would help you most this week?"'] },
    starter: 'When you\'re stressed, what\'s the most helpful thing I can do?',
  },
  communication: {
    strong: { summary: 'You can talk about real things, including hard ones, without it blowing up.', tips: ['Protect your undistracted talk time; it\'s easy to lose when life gets busy.', 'Keep checking in on bigger topics before they become problems.'] },
    mixed: { summary: 'Day-to-day talk works, but harder conversations can get stuck or avoided.', tips: ['Use a soft start-up: "I feel… about… and I need…" instead of "You always…".', 'Schedule hard conversations for a calm time, not late at night or mid-argument.'] },
    needs_attention: { summary: 'Communicating about anything important feels hard right now.', tips: ['Start small: one 10-minute, phone-free conversation a day about anything but logistics.', 'If you hold back to avoid fights, notice it; unspoken things usually come out sideways.'] },
    exercise: { title: 'Weekly 20-minute check-in', minutes: 20, steps: ['Once a week, phones away: what went well between us this week?', 'What felt hard, and what do we each need next week?', 'End with one thing you\'re looking forward to together.'] },
    starter: 'Is there something you\'ve been wanting to tell me but haven\'t found the right moment?',
  },
  conflict: {
    strong: { summary: 'You disagree in a healthy way: respectfully, and you know how to repair afterwards.', tips: ['Keep using breaks when things heat up; 20 minutes is enough for your body to calm down.', 'Keep repair attempts light and fast: humour and touch work.'] },
    mixed: { summary: 'Some disagreements go fine; others slip into blame, shutting down or avoidance.', tips: ['Complain about the situation, not the person: "The dishes piled up" instead of "You\'re lazy".', 'If one of you shuts down, agree on a break signal and a time to come back.'] },
    needs_attention: { summary: 'Conflicts tend to get personal or painful, which wears both of you down.', tips: ['Contempt (sarcasm, eye-rolling, insults) is the most damaging pattern; name it and agree it\'s off-limits.', 'Consider learning a structured method together, or a few sessions with a couples counsellor.'] },
    exercise: { title: 'Conflict debrief', minutes: 20, steps: ['After a past argument has cooled down, each of you describes what you felt (not what the other did wrong).', 'Each names one thing you\'d do differently next time.', 'Agree on a break signal and a repair gesture for future fights.'] },
    starter: 'When we argue, what\'s something I do that makes it harder for you?',
  },
  trust: {
    strong: { summary: 'You trust your partner to be honest and to follow through.', tips: ['Trust stays strong through small kept promises; keep yours, too.', 'Keep being open about the little things; it makes the big things easy.'] },
    mixed: { summary: 'You mostly trust your partner, with some uncertainty.', tips: ['Separate facts from fears: what has your partner actually done, and what are you worried they might do?', 'Ask for transparency on the specific thing that worries you, not general monitoring.'] },
    needs_attention: { summary: 'Trust is shaky right now, whether from something that happened or a feeling you can\'t shake.', tips: ['Checking their phone may bring short relief but usually makes insecurity worse over time.', 'If trust was broken, rebuilding takes consistent honesty over months; a counsellor can help structure it.'] },
    exercise: { title: 'Small promises', minutes: 5, steps: ['Each of you makes one small, specific promise for the week ("I\'ll text when I leave work").', 'Keep it.', 'At the end of the week, talk about how it felt to rely on each other.'] },
    starter: 'Is there anything that would help you feel even more secure with me?',
  },
  intimacy: {
    strong: { summary: 'You feel close: emotionally and physically.', tips: ['Keep making time for closeness on purpose; it fades quietly when life gets busy.', 'Keep talking about what you each enjoy as you both change over time.'] },
    mixed: { summary: 'You feel close at times, but not as much as you\'d like.', tips: ['Non-sexual affection (a long hug, holding hands) builds closeness and lowers stress.', 'Talk about what closeness means to each of you; it\'s often different.'] },
    needs_attention: { summary: 'You feel distant from your partner right now.', tips: ['Start with low-pressure connection: a 6-second kiss or 20-second hug every day.', 'If intimacy is a sensitive topic between you, a counsellor or sex therapist can help without judgment.'] },
    exercise: { title: '36 questions, lite', minutes: 30, steps: ['Take turns asking open questions like "What\'s a memory of us you treasure?" and "What are you most looking forward to?"', 'Listen without fixing or judging.', 'End with a few minutes of eye contact or a long hug.'] },
    starter: 'When did you last feel really close to me, and what made that moment special?',
  },
  shared_future: {
    strong: { summary: 'You\'re on the same page about where you\'re headed.', tips: ['Revisit your plans as life changes; goals that fit at 25 may shift at 30.', 'Celebrate milestones you planned together.'] },
    mixed: { summary: 'You agree on some big things, but others are unclear or not yet discussed.', tips: ['Pick one big topic (living together, marriage, kids, city, money) and talk about it with curiosity, not pressure.', 'Decide, don\'t slide: make big steps on purpose rather than by default.'] },
    needs_attention: { summary: 'You\'re not aligned on the future, or haven\'t talked about it.', tips: ['Not knowing is fine early on; avoiding the topic for years usually isn\'t.', 'Ask: "What does the next couple of years look like for you?" and just listen first.'] },
    exercise: { title: 'Five-year sketch', minutes: 30, steps: ['Separately, write where you\'d love to be in five years: home, work, family, lifestyle.', 'Share and mark where you overlap and where you differ.', 'Pick one difference to keep talking about, without needing to solve it today.'] },
    starter: 'What does your ideal life look like in five years, and where do I fit in it?',
  },
  autonomy: {
    strong: { summary: 'You feel supported in your goals and have room to be yourself.', tips: ['Keep cheering each other on publicly and privately.', 'Protect each other\'s friendships and solo time; they make the relationship richer.'] },
    mixed: { summary: 'You get some support and space, but not always enough.', tips: ['Tell your partner about a goal you\'re working on and how they can help.', 'Agree on regular solo time each, without guilt.'] },
    needs_attention: { summary: 'You feel your goals or personal space aren\'t well supported.', tips: ['Name the specific thing (a career move, friends, time alone) and why it matters to you.', 'Notice whether this is about support or about control; controlling behaviour is a red flag.'] },
    exercise: { title: 'Goal sponsor', minutes: 15, steps: ['Each of you shares one personal goal for the next three months.', 'Ask the other: "What would support look like for this?"', 'Check in on each other\'s goals once a week.'] },
    starter: 'What\'s a goal you have right now that I could support better?',
  },
  balance: {
    strong: { summary: 'Everyday life feels fair and balanced between you.', tips: ['Keep sharing the planning, not just the doing; the mental load is real work.', 'Keep protecting phone-free time together.'] },
    mixed: { summary: 'Work, screens, stress or chores sometimes get in the way of being a team.', tips: ['Make one phone-free zone or time (dinner, bed) and stick to it for two weeks.', 'List household tasks including the invisible ones (planning, remembering) and re-split them.'] },
    needs_attention: { summary: 'Stress, screens or an unfair load are taking a real toll on your relationship.', tips: ['Talk about outside stress as a shared enemy: "Work is crushing us; how do we protect us?"', 'Re-split the mental load explicitly; resentment about fairness builds quietly.'] },
    exercise: { title: 'Mental-load audit', minutes: 30, steps: ['Together, list every recurring task, including planning, remembering birthdays and booking things.', 'Mark who currently owns each one, start to finish.', 'Rebalance so both of you feel it\'s fair, and review in a month.'] },
    starter: 'What\'s one thing on your plate that I could take off it?',
  },
  money: {
    strong: { summary: 'You\'re aligned on money, which removes one of the biggest sources of couple conflict.', tips: ['Keep a regular money date to review goals together.', 'Keep "no questions asked" personal spending for each of you.'] },
    mixed: { summary: 'You mostly agree on money, with some tension around spending, saving or support.', tips: ['Talk about what money means to each of you (security, freedom, family duty).', 'Agree on a spending amount above which you check with each other.'] },
    needs_attention: { summary: 'Money is causing stress or secrecy between you.', tips: ['Secrecy is the bigger problem than disagreement; start with full transparency.', 'Make a simple shared plan: fixed costs, savings, personal money, family support.'] },
    exercise: { title: 'Money date', minutes: 45, steps: ['Each of you shares your money story: how money worked in your family growing up.', 'Look at income, fixed costs and goals together.', 'Agree on one shared goal and one rule (like a check-in limit).'] },
    starter: 'What did money mean in your family growing up, and how does that show up for you now?',
  },
  family: {
    strong: { summary: 'You handle family expectations as a team.', tips: ['Keep presenting decisions together, as "we decided".', 'Keep talking privately before responding to family pressure.'] },
    mixed: { summary: 'Family expectations sometimes come between you.', tips: ['Agree privately first, then respond to family together.', 'Each of you handles your own family\'s expectations; it lands better coming from their own child.'] },
    needs_attention: { summary: 'Family pressure is creating real tension between you.', tips: ['Talk about which family expectations each of you wants to honour and which you don\'t.', 'Set one clear boundary together and hold it kindly but firmly.'] },
    exercise: { title: 'Team first', minutes: 20, steps: ['List the family situations that cause tension (visits, festivals, opinions on your choices).', 'For each, agree on your shared position.', 'Agree who will communicate it to which family.'] },
    starter: 'Which family expectation is hardest for you right now, and how can I back you up?',
  },
};

const ATTACHMENT_TIPS = {
  secure: ['Your steadiness helps your partner feel safe too; keep being the calm in the storm.'],
  anxious: ['When worry spikes, name the feeling before acting on it ("I\'m feeling anxious that you\'re distant").', 'Ask directly for reassurance instead of testing or protesting; it gets you what you need faster.'],
  avoidant: ['Notice the urge to pull back and say it out loud ("I need a little space, I\'ll be back in an hour").', 'Practise sharing one small feeling a day; closeness gets easier with repetition.'],
  anxious_avoidant: ['Notice the push-pull: wanting closeness, then backing away. Naming it takes away much of its power.', 'A therapist experienced in attachment can help a lot with this pattern.'],
};

const SAFETY_RESOURCES = {
  message: 'You mentioned sometimes feeling afraid or pressured. You deserve to feel safe. If you\'re in danger, contact local emergency services right away. Talking to someone confidential can help, whatever you decide.',
  contacts: [
    { label: 'Emergency (India)', value: '112' },
    { label: 'Women\'s helpline (India)', value: '181' },
    { label: 'Tele-MANAS mental health helpline (India)', value: '14416' },
  ],
  note: 'Outside India, call your local emergency number or search for a domestic-abuse helpline in your country.',
};

const GOAL_FRAMING = {
  check_in: 'Here\'s a snapshot of how things look right now.',
  communicate_better: 'You said you want to communicate better, so we\'ve highlighted what shapes that most.',
  rough_patch: 'You said you\'re going through a rough patch. Rough patches are common; what matters is how you get through them together.',
  big_decision: 'You\'re facing a big decision. This snapshot can help you go into that conversation clear-eyed.',
  reconnect: 'You said you\'ve drifted apart. Reconnecting usually starts with small, regular moments, not grand gestures.',
  curious: 'Here\'s what your answers say about your relationship right now.',
};

const dimInsight = (key, band) => LIB[key]?.[band];

/** Build the full report content from scores, without any AI. */
const buildFallbackReport = (scores, dims) => {
  const top = scores.strengths[0] && dims[scores.strengths[0]];
  const low = scores.growth[0] && dims[scores.growth[0]];
  const overall = scores.overall;

  const parts = [GOAL_FRAMING[scores.goal] || GOAL_FRAMING.check_in];
  if (overall) {
    parts.push(overall.band === 'strong'
      ? 'Overall, your relationship looks healthy across most areas.'
      : overall.band === 'mixed'
        ? 'Overall, you have real strengths alongside a few areas that need some care.'
        : 'Overall, several important areas are under strain right now. That\'s worth taking seriously, and it\'s also workable.');
  }
  if (top) parts.push(`Your strongest area is ${top.label.toLowerCase()}.`);
  if (low) parts.push(`The area most worth focusing on is ${low.label.toLowerCase()}.`);

  return {
    summary: parts.join(' '),
    focus: scores.growth.map((key) => ({
      dimension: key,
      why: dimInsight(key, scores.dimensions.find((d) => d.key === key).band).summary,
      tips: dimInsight(key, scores.dimensions.find((d) => d.key === key).band).tips,
      exercise: LIB[key].exercise,
    })),
    conversation_starters: [...scores.growth, ...scores.strengths].slice(0, 3).map((k) => LIB[k].starter),
  };
};

module.exports = {
  LIB,
  ATTACHMENT_TIPS,
  SAFETY_RESOURCES,
  GOAL_FRAMING,
  dimInsight,
  buildFallbackReport,
};
