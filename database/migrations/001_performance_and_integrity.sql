-- 001: performance indexes, uniqueness guarantees, and repair of mis-mapped answers.
-- Safe to run more than once. Run against an EXISTING database:
--   docker exec -i postgres psql -v ON_ERROR_STOP=1 -U "$PROD_DB_USER" -d "$PROD_DB_NAME" < database/migrations/001_performance_and_integrity.sql
-- Take a backup first:
--   docker exec postgres pg_dump -U "$PROD_DB_USER" -Fc "$PROD_DB_NAME" > backup-$(date +%F).dump

BEGIN;

-- 1. One answer per (session, question). Keep the most recent duplicate, then enforce it.
DELETE FROM question_responses a
USING question_responses b
WHERE a.session_id = b.session_id
  AND a.question_id = b.question_id
  AND a.id < b.id;

CREATE UNIQUE INDEX IF NOT EXISTS uq_question_responses_session_question
  ON question_responses (session_id, question_id);

-- 2. Repair multiple-choice answers: the old UI stored "position in list + 1" as the option id,
--    which pointed at options of a different question. Re-derive the id from the stored text.
UPDATE question_responses qr
SET selected_option_id = qo.id
FROM questions q, question_options qo
WHERE q.id = qr.question_id
  AND q.type = 'multiple-choice'
  AND qo.question_id = q.id
  AND qo.option_text = qr.answer_text
  AND qr.selected_option_id IS DISTINCT FROM qo.id;

-- Anything still pointing at another question's option is wrong: clear it.
UPDATE question_responses qr
SET selected_option_id = NULL
FROM question_options qo
WHERE qo.id = qr.selected_option_id
  AND qo.question_id <> qr.question_id;

-- 3. One AI report per questionnaire session and one couple report per couple
--    (prevents double-click races paying for two LLM calls). Keep the earliest.
DELETE FROM ai_reports a USING ai_reports b
WHERE a.session_id = b.session_id AND a.id > b.id;
CREATE UNIQUE INDEX IF NOT EXISTS uq_ai_reports_session ON ai_reports (session_id);

DELETE FROM relationsync_reflections a USING relationsync_reflections b
WHERE a.couple_id = b.couple_id AND a.id > b.id;
CREATE UNIQUE INDEX IF NOT EXISTS uq_reflections_couple ON relationsync_reflections (couple_id);

-- 4. Indexes for the queries run on every login / dashboard / pair page.
CREATE INDEX IF NOT EXISTS idx_users_email_lower ON users (LOWER(email));
CREATE INDEX IF NOT EXISTS idx_sessions_user_status ON user_questionnaire_sessions (user_id, status);
CREATE INDEX IF NOT EXISTS idx_ai_reports_user_created ON ai_reports (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_couples_partner_b ON couples (partner_b_id);
CREATE INDEX IF NOT EXISTS idx_reflections_couple_created ON relationsync_reflections (couple_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_pair_requests_requester ON pair_requests (requester_id);

-- 5. Emails are compared case-insensitively from now on: normalise existing ones
--    (skipped automatically for any address that would collide).
UPDATE users u SET email = LOWER(u.email)
WHERE u.email <> LOWER(u.email)
  AND NOT EXISTS (SELECT 1 FROM users o WHERE o.id <> u.id AND LOWER(o.email) = LOWER(u.email));

COMMIT;
