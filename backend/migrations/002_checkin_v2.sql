-- 002: check-in v2, richer relationship profile, chatbot memory.
-- Additive and idempotent. The backend applies this automatically at startup
-- (backend/questionnaire/sync.js), so you don't need to run it by hand.
-- It lives in backend/ so it ships inside the backend image.

-- Question bank v2 lives in backend/questionnaire/v2.js and is upserted at startup.
ALTER TABLE questions ADD COLUMN IF NOT EXISTS question_key VARCHAR(60);
ALTER TABLE questions ADD COLUMN IF NOT EXISTS version VARCHAR(10) DEFAULT 'v1';
ALTER TABLE questions DROP CONSTRAINT IF EXISTS questions_type_check;
ALTER TABLE questions ADD CONSTRAINT questions_type_check
  CHECK (type IN ('text', 'scale', 'multiple-choice', 'multi'));

ALTER TABLE user_questionnaire_sessions
  ADD COLUMN IF NOT EXISTS questionnaire_version VARCHAR(10) DEFAULT 'v1';

-- Relationship profile for modern relationships (not just dating/married/separated)
ALTER TABLE users ALTER COLUMN gender TYPE VARCHAR(20);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_gender_check;
ALTER TABLE users ADD CONSTRAINT users_gender_check
  CHECK (gender IN ('male', 'female', 'non_binary', 'other', 'prefer_not'));

ALTER TABLE users DROP CONSTRAINT IF EXISTS users_relationship_status_check;
ALTER TABLE users ADD CONSTRAINT users_relationship_status_check
  CHECK (relationship_status IN ('talking', 'dating', 'exclusive', 'living_together', 'engaged',
                                 'married', 'its_complicated', 'separated'));

ALTER TABLE users ADD COLUMN IF NOT EXISTS relationship_length VARCHAR(20);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_relationship_length_check;
ALTER TABLE users ADD CONSTRAINT users_relationship_length_check
  CHECK (relationship_length IS NULL OR relationship_length IN ('lt_6m', '6m_2y', '2y_5y', '5y_10y', '10y_plus'));

ALTER TABLE users ADD COLUMN IF NOT EXISTS living_arrangement VARCHAR(20);
ALTER TABLE users DROP CONSTRAINT IF EXISTS users_living_arrangement_check;
ALTER TABLE users ADD CONSTRAINT users_living_arrangement_check
  CHECK (living_arrangement IS NULL OR living_arrangement IN ('together', 'same_city', 'long_distance'));

-- Chatbot memory (user can clear it from the chat screen)
CREATE TABLE IF NOT EXISTS chat_messages (
    id SERIAL PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role VARCHAR(10) NOT NULL CHECK (role IN ('user', 'assistant')),
    content TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_chat_messages_user_created ON chat_messages (user_id, created_at DESC);

-- Needed by the upsert-based answer saving and report de-duplication (also in 001)
CREATE UNIQUE INDEX IF NOT EXISTS uq_question_responses_session_question
  ON question_responses (session_id, question_id);
CREATE INDEX IF NOT EXISTS idx_sessions_user_status ON user_questionnaire_sessions (user_id, status);
CREATE INDEX IF NOT EXISTS idx_ai_reports_user_created ON ai_reports (user_id, created_at DESC);
