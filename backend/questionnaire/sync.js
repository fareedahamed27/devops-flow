// Runs at startup: applies additive schema migrations, then upserts the v2 question bank
// so question_responses can reference it. Idempotent and safe to run on every boot.
const fs = require('fs');
const path = require('path');
const { pool } = require('../db');
const bank = require('./v2');

const MIGRATIONS_DIR = path.join(__dirname, '..', 'migrations');
const LOCK_KEY = 74210231; // arbitrary constant: one instance migrates at a time

const dbType = (q) => (q.type === 'choice' ? 'multiple-choice' : q.type === 'multi' ? 'multi' : 'scale');
// Stable option ids derived from the question id (questions have at most 10 options)
const optionId = (questionId, index) => questionId * 10 + index;

const syncDatabase = async () => {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock($1)', [LOCK_KEY]);

    const files = fs.readdirSync(MIGRATIONS_DIR).filter((f) => f.endsWith('.sql')).sort();
    for (const file of files) {
      await client.query(fs.readFileSync(path.join(MIGRATIONS_DIR, file), 'utf8'));
    }

    for (const [index, q] of bank.QUESTIONS.entries()) {
      await client.query(
        `INSERT INTO questions (id, category_id, question_text, type, priority, question_key, version)
         VALUES ($1, NULL, $2, $3, $4, $5, $6)
         ON CONFLICT (id) DO UPDATE SET question_text = EXCLUDED.question_text, type = EXCLUDED.type,
           priority = EXCLUDED.priority, question_key = EXCLUDED.question_key, version = EXCLUDED.version`,
        [q.id, q.text, dbType(q), index + 1, q.key, bank.VERSION]
      );
      if (q.type === 'choice' || q.type === 'multi') {
        if (q.options.length > 10) throw new Error(`Question ${q.key} has more than 10 options`);
        for (const [i, o] of q.options.entries()) {
          await client.query(
            `INSERT INTO question_options (id, question_id, option_text, option_value)
             VALUES ($1, $2, $3, $4)
             ON CONFLICT (id) DO UPDATE SET option_text = EXCLUDED.option_text, option_value = EXCLUDED.option_value`,
            [optionId(q.id, i), q.id, o.label, o.value]
          );
        }
      }
    }

    // Keep the serial sequences ahead of the explicit ids we just used
    await client.query(`SELECT setval(pg_get_serial_sequence('questions', 'id'), (SELECT MAX(id) FROM questions))`);
    await client.query(`SELECT setval(pg_get_serial_sequence('question_options', 'id'), (SELECT MAX(id) FROM question_options))`);

    await client.query('COMMIT');
    console.log(`Database schema up to date; question bank ${bank.VERSION} synced (${bank.QUESTIONS.length} questions)`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
};

module.exports = { syncDatabase };
