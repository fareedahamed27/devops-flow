const pool = require('../db');

// Start a new questionnaire session
const startQuestionnaire = async (req, res) => {
  try {
    const userId = req.user.id;

    // Check if user already has an active session
    const existingSession = await pool.query(
      'SELECT id FROM user_questionnaire_sessions WHERE user_id = $1 AND status = $2',
      [userId, 'in_progress']
    );

    if (existingSession.rows.length > 0) {
      return res.json({
        success: true,
        message: 'Existing session found',
        data: {
          sessionId: existingSession.rows[0].id
        }
      });
    }

    // Create new session
    const result = await pool.query(
      'INSERT INTO user_questionnaire_sessions (user_id) VALUES ($1) RETURNING id, started_at',
      [userId]
    );

    res.status(201).json({
      success: true,
      message: 'Questionnaire session started',
      data: {
        sessionId: result.rows[0].id,
        startedAt: result.rows[0].started_at
      }
    });
  } catch (error) {
    console.error('Start questionnaire error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

// Save answer for a question (one round-trip: ownership check + option lookup + upsert)
const saveAnswer = async (req, res) => {
  try {
    const { sessionId } = req.params;
    const { question_id } = req.body;
    const answer_text = req.body.answer_text ?? null;

    // For multiple-choice questions the option id is resolved here from the option text,
    // never trusted from the client.
    const result = await pool.query(
      `WITH s AS (
         SELECT id FROM user_questionnaire_sessions
         WHERE id = $1 AND user_id = $2 AND status = 'in_progress'
       ), q AS (
         SELECT id, type FROM questions WHERE id = $3
       ), opt AS (
         SELECT o.id FROM question_options o, q
         WHERE q.type = 'multiple-choice' AND o.question_id = q.id AND o.option_text = $4
         LIMIT 1
       )
       INSERT INTO question_responses (session_id, question_id, answer_text, selected_option_id)
       SELECT s.id, q.id, $4, (SELECT id FROM opt) FROM s, q
       ON CONFLICT (session_id, question_id)
       DO UPDATE SET answer_text = EXCLUDED.answer_text,
                     selected_option_id = EXCLUDED.selected_option_id,
                     created_at = CURRENT_TIMESTAMP
       RETURNING id`,
      [sessionId, req.user.id, question_id, answer_text]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Session not found or already completed'
      });
    }

    res.json({
      success: true,
      message: 'Answer saved successfully',
      data: {
        responseId: result.rows[0].id
      }
    });
  } catch (error) {
    console.error('Save answer error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

// Complete questionnaire session
const completeQuestionnaire = async (req, res) => {
  try {
    const { sessionId } = req.params;

    // Verify session belongs to user
    const sessionResult = await pool.query(
      'SELECT id FROM user_questionnaire_sessions WHERE id = $1 AND user_id = $2 AND status = $3',
      [sessionId, req.user.id, 'in_progress']
    );

    if (sessionResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'Session not found or already completed'
      });
    }

    // Mark session as completed
    await pool.query(
      'UPDATE user_questionnaire_sessions SET status = $1, completed_at = CURRENT_TIMESTAMP WHERE id = $2',
      ['completed', sessionId]
    );

    res.json({
      success: true,
      message: 'Questionnaire completed successfully'
    });
  } catch (error) {
    console.error('Complete questionnaire error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

module.exports = {
  startQuestionnaire,
  saveAnswer,
  completeQuestionnaire
};