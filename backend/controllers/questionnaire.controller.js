const pool = require('../db');
const bank = require('../questionnaire/v2');

const parseMulti = (s) => { try { const a = JSON.parse(s); return Array.isArray(a) ? a : []; } catch { return []; } };

// Questions the user still has to answer, given the modules their `context` answer unlocked
const missingRequired = (answers) => {
  const context = new Set(parseMulti(answers.get(bank.BY_KEY.get('context').id) || '[]'));
  return bank.QUESTIONS.filter((q) =>
    !q.optional
    && (!q.module || context.has(q.module))
    && !answers.has(q.id));
};

const loadAnswers = async (sessionId) => {
  const { rows } = await pool.query(
    'SELECT question_id, answer_text FROM question_responses WHERE session_id = $1',
    [sessionId]
  );
  return new Map(rows.map((r) => [r.question_id, r.answer_text ?? '']));
};

// Start (or resume) a check-in. Returns saved answers so the UI can continue where it left off.
const startQuestionnaire = async (req, res) => {
  try {
    const userId = req.user.id;
    const restart = req.body?.restart === true;

    let session = (await pool.query(
      `SELECT id, started_at FROM user_questionnaire_sessions
       WHERE user_id = $1 AND status = 'in_progress' AND questionnaire_version = $2
       ORDER BY started_at DESC LIMIT 1`,
      [userId, bank.VERSION]
    )).rows[0];

    if (session && restart) {
      await pool.query('DELETE FROM question_responses WHERE session_id = $1', [session.id]);
    }

    let created = false;
    if (!session) {
      session = (await pool.query(
        `INSERT INTO user_questionnaire_sessions (user_id, session_name, questionnaire_version)
         VALUES ($1, 'Relationship check-in', $2) RETURNING id, started_at`,
        [userId, bank.VERSION]
      )).rows[0];
      created = true;
    }

    const answers = await loadAnswers(session.id);
    res.status(created ? 201 : 200).json({
      success: true,
      data: {
        sessionId: session.id,
        version: bank.VERSION,
        startedAt: session.started_at,
        answers: Object.fromEntries(answers),
      }
    });
  } catch (error) {
    console.error('Start questionnaire error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// Save one answer (ownership check + validation + option lookup + upsert in one round-trip)
const saveAnswer = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const questionId = Number(req.body.question_id);
    let answerText = req.body.answer_text ?? null;

    const v2Question = bank.BY_ID.get(questionId);
    if (v2Question) {
      answerText = bank.normaliseAnswer(v2Question, req.body.answer_text);
      if (answerText === null) {
        return res.status(400).json({ success: false, message: 'Invalid answer for this question' });
      }
    }

    // For multiple-choice questions the option id is resolved here, never trusted from the client.
    const result = await pool.query(
      `WITH s AS (
         SELECT id FROM user_questionnaire_sessions
         WHERE id = $1 AND user_id = $2 AND status = 'in_progress'
       ), q AS (
         SELECT id, type FROM questions WHERE id = $3
       ), opt AS (
         SELECT o.id FROM question_options o, q
         WHERE q.type = 'multiple-choice' AND o.question_id = q.id
           AND (o.option_value = $4 OR o.option_text = $4)
         LIMIT 1
       )
       INSERT INTO question_responses (session_id, question_id, answer_text, selected_option_id)
       SELECT s.id, q.id, $4, (SELECT id FROM opt) FROM s, q
       ON CONFLICT (session_id, question_id)
       DO UPDATE SET answer_text = EXCLUDED.answer_text,
                     selected_option_id = EXCLUDED.selected_option_id,
                     created_at = CURRENT_TIMESTAMP
       RETURNING id`,
      [sessionId, req.user.id, questionId, answerText]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Session not found or already completed' });
    }

    res.json({ success: true, data: { responseId: result.rows[0].id } });
  } catch (error) {
    console.error('Save answer error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

// Complete a check-in (v2 sessions must have every required question answered)
const completeQuestionnaire = async (req, res) => {
  try {
    const { sessionId } = req.params;

    const session = (await pool.query(
      `SELECT id, questionnaire_version FROM user_questionnaire_sessions
       WHERE id = $1 AND user_id = $2 AND status = 'in_progress'`,
      [sessionId, req.user.id]
    )).rows[0];

    if (!session) {
      return res.status(404).json({ success: false, message: 'Session not found or already completed' });
    }

    if (session.questionnaire_version === bank.VERSION) {
      const missing = missingRequired(await loadAnswers(session.id));
      if (missing.length > 0) {
        return res.status(400).json({
          success: false,
          message: `Please answer the remaining ${missing.length} question${missing.length === 1 ? '' : 's'} first.`,
          data: { missingQuestionIds: missing.map((q) => q.id) }
        });
      }
    }

    await pool.query(
      `UPDATE user_questionnaire_sessions SET status = 'completed', completed_at = CURRENT_TIMESTAMP WHERE id = $1`,
      [sessionId]
    );

    res.json({ success: true, message: 'Questionnaire completed successfully', data: { sessionId: session.id } });
  } catch (error) {
    console.error('Complete questionnaire error:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
};

module.exports = {
  startQuestionnaire,
  saveAnswer,
  completeQuestionnaire
};
