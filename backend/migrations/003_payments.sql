-- Payments (Razorpay). One paid order unlocks the couple report for that pair of people;
-- keyed by the two user ids (not couples.id) so un-pairing and re-pairing keeps the unlock.
CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  pair_low INTEGER NOT NULL,
  pair_high INTEGER NOT NULL,
  product VARCHAR(40) NOT NULL DEFAULT 'couple_report',
  provider VARCHAR(20) NOT NULL DEFAULT 'razorpay',
  order_id VARCHAR(64) UNIQUE NOT NULL,
  payment_id VARCHAR(64) UNIQUE,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  status VARCHAR(20) NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed', 'refunded')),
  created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  paid_at TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_payments_pair_paid ON payments (pair_low, pair_high, product) WHERE status = 'paid';
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments (user_id, created_at DESC);
