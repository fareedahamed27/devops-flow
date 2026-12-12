const { Pool } = require('pg');
require('dotenv').config();

// SSL is opt-in (managed Postgres such as RDS/Supabase): DATABASE_SSL=true.
// The bundled postgres container does not speak SSL, so it must not depend on NODE_ENV.
const useSsl = process.env.DATABASE_SSL === 'true';

const pool = new Pool({
  connectionString: process.env.DATABASE_URL || process.env.SUPABASE_DB_URL,
  ssl: useSsl ? { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== 'false' } : false,
  max: parseInt(process.env.DB_POOL_MAX, 10) || 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  statement_timeout: parseInt(process.env.DB_STATEMENT_TIMEOUT_MS, 10) || 15000,
});

pool.on('error', (err) => {
  // An idle client died (e.g. DB restart). Log it; the pool replaces it.
  console.error('Postgres pool error:', err.message);
});

// Test database connection
const testConnection = async () => {
  try {
    await pool.query('SELECT 1');
    console.log('Connected to database successfully');
    return true;
  } catch (err) {
    console.error('Database connection error:', err.message);
    return false;
  }
};

module.exports = {
  query: (text, params) => pool.query(text, params),
  testConnection,
  pool
};
