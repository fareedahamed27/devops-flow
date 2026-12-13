const bcrypt = require('bcrypt');
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const pool = require('../db');
const emailService = require('../services/emailService');

const SALT_ROUNDS = 12;

// Generate JWT token
const generateToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '7d'
  });
};

// Status flags shown on the dashboard, in one round-trip
const getUserFlags = async (userId) => {
  const { rows } = await pool.query(
    `SELECT
       EXISTS (SELECT 1 FROM user_questionnaire_sessions WHERE user_id = $1 AND status = 'completed') AS questionnaire_taken,
       EXISTS (SELECT 1 FROM ai_reports WHERE user_id = $1) AS report_generated,
       (SELECT questionnaire_version FROM user_questionnaire_sessions
         WHERE user_id = $1 AND status = 'completed' ORDER BY completed_at DESC NULLS LAST LIMIT 1) AS checkin_version,
       (SELECT report_json->>'version' FROM ai_reports WHERE user_id = $1 ORDER BY created_at DESC LIMIT 1) AS report_version`,
    [userId]
  );
  return {
    questionnaireTaken: rows[0].questionnaire_taken,
    reportGenerated: rows[0].report_generated,
    // 'v2' = current check-in; 'v1' = the old 40-question version (prompt them to retake)
    checkinVersion: rows[0].checkin_version || null,
    reportVersion: rows[0].report_version || (rows[0].report_generated ? 'v1' : null)
  };
};

// Turn an email prefix into a valid, unused username ("john.doe@x.com" -> "johndoe", then "johndoe48213")
const generateUsername = async (email) => {
  const base = (email.split('@')[0].replace(/[^a-zA-Z0-9]/g, '').toLowerCase() || 'user')
    .padEnd(3, '0')
    .slice(0, 40);
  for (let i = 0; i < 5; i++) {
    const candidate = i === 0 ? base : `${base}${crypto.randomInt(1000, 1000000)}`;
    const { rows } = await pool.query('SELECT 1 FROM users WHERE username = $1', [candidate]);
    if (rows.length === 0) return candidate;
  }
  return `${base}${crypto.randomUUID().replace(/-/g, '').slice(0, 8)}`;
};

const toUserDto = (user, flags) => ({
  id: user.id,
  username: user.username,
  email: user.email,
  name: user.name,
  age: user.age,
  gender: user.gender,
  relationshipStatus: user.relationship_status,
  relationshipLength: user.relationship_length,
  livingArrangement: user.living_arrangement,
  ...flags
});

// Register new user
const register = async (req, res) => {
  try {
    const { password, name, age, gender, relationship_status, phone } = req.body;
    const relationship_length = req.body.relationship_length || null;
    const living_arrangement = req.body.living_arrangement || null;
    const email = req.body.email.trim().toLowerCase();
    const requestedUsername = req.body.username || null;

    // Email must be unique; an explicitly chosen username must be unique too
    const existingUser = await pool.query(
      'SELECT email, username FROM users WHERE LOWER(email) = $1 OR ($2::text IS NOT NULL AND username = $2)',
      [email, requestedUsername]
    );

    if (existingUser.rows.length > 0) {
      const emailTaken = existingUser.rows.some((u) => (u.email || '').toLowerCase() === email);
      return res.status(400).json({
        success: false,
        message: emailTaken ? 'An account with this email already exists' : 'Username is already taken'
      });
    }

    const username = requestedUsername || await generateUsername(email);
    const password_hash = await bcrypt.hash(password, SALT_ROUNDS);

    const result = await pool.query(
      `INSERT INTO users (username, email, password_hash, name, age, gender, relationship_status, phone,
                          relationship_length, living_arrangement)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING id, username, email, name, age, gender, relationship_status, relationship_length, living_arrangement`,
      [username, email, password_hash, name, age, gender, relationship_status, phone, relationship_length, living_arrangement]
    );

    const user = result.rows[0];
    const token = generateToken(user.id);

    // Send welcome email in the background — never make the user wait on SMTP
    emailService.sendWelcomeEmail(email, name)
      .catch((emailError) => console.error('Failed to send welcome email:', emailError.message));

    res.status(201).json({
      success: true,
      message: 'User registered successfully',
      data: {
        user: toUserDto(user, { questionnaireTaken: false, reportGenerated: false, checkinVersion: null, reportVersion: null }),
        token
      }
    });
  } catch (error) {
    if (error.code === '23505') {
      return res.status(400).json({ success: false, message: 'An account with this email already exists' });
    }
    console.error('Register error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

// Login user
const login = async (req, res) => {
  try {
    const identifier = req.body.identifier.trim();
    const { password } = req.body;

    // Find user by email (case-insensitive) or username
    const result = await pool.query(
      'SELECT * FROM users WHERE LOWER(email) = LOWER($1) OR username = $1 LIMIT 1',
      [identifier]
    );

    const user = result.rows[0];
    const isValidPassword = user ? await bcrypt.compare(password, user.password_hash) : false;

    if (!isValidPassword) {
      return res.status(401).json({
        success: false,
        message: 'Invalid credentials'
      });
    }

    const flags = await getUserFlags(user.id);
    const token = generateToken(user.id);

    res.json({
      success: true,
      message: 'Login successful',
      data: {
        user: toUserDto(user, flags),
        token
      }
    });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

// Get current user profile
const getMe = async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, username, email, name, age, gender, relationship_status, relationship_length, living_arrangement
       FROM users WHERE id = $1`,
      [req.user.id]
    );

    const user = result.rows[0];
    const flags = await getUserFlags(req.user.id);

    res.json({
      success: true,
      data: {
        ...user,
        relationshipStatus: user.relationship_status,
        relationshipLength: user.relationship_length,
        livingArrangement: user.living_arrangement,
        ...flags
      }
    });
  } catch (error) {
    console.error('Get me error:', error);
    res.status(500).json({
      success: false,
      message: 'Internal server error'
    });
  }
};

module.exports = {
  register,
  login,
  getMe
};
