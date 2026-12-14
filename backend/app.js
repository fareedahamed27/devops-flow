const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

// Import routes
const authRoutes = require('./routes/auth.routes');
const questionRoutes = require('./routes/questions.routes');
const userRoutes = require('./routes/user.routes');
const questionnaireRoutes = require('./routes/questionnaire.routes');
const pairRoutes = require('./routes/pair.routes');
const aiRoutes = require('./routes/ai.routes');
const chatbotRoutes = require('./routes/chatbot.routes');
const paymentRoutes = require('./routes/payments.routes');
const { razorpayWebhook } = require('./controllers/payments.controller');

const app = express();
const isDev = process.env.NODE_ENV === 'development';

// Behind Cloudflare -> nginx -> nginx: trust forwarded headers so rate limits see the
// real client, not the proxy (otherwise one user's failed logins would lock out everyone).
app.set('trust proxy', true);
app.disable('x-powered-by');

// Security middleware
app.use(helmet());

// CORS: explicit allow-list only. Add origins with CORS_ORIGIN="https://a.com,https://b.com".
const allowedOrigins = new Set([
  'http://localhost:3000',
  'http://localhost:5173',
  'http://localhost:5174',
  'http://localhost:8081',
  'https://prod.tippu.dpdns.org',
  'https://dev.tippu.dpdns.org',
  ...[process.env.FRONTEND_URL, ...(process.env.CORS_ORIGIN || '').split(',')]
    .map((o) => (o || '').trim().replace(/\/$/, ''))
    .filter(Boolean),
]);

app.use(cors({
  origin(origin, callback) {
    // Same-origin requests through nginx, curl, mobile apps: no Origin header
    if (!origin || allowedOrigins.has(origin)) return callback(null, true);
    return callback(null, false); // browser blocks it; no 500 in our logs
  },
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  maxAge: 600,
}));

// Logging (no request bodies are ever logged)
app.use(morgan(isDev ? 'dev' : 'combined', {
  skip: (req) => req.path === '/health',
}));

// Razorpay webhook: signature is computed over the raw body, so it must skip the JSON parser
app.post('/api/payments/webhook', express.raw({ type: 'application/json', limit: '100kb' }), razorpayWebhook);

// Body parsing middleware
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// ── Rate limits ───────────────────────────────────────────────
const limiter = (windowMinutes, limit, message, extra = {}) => rateLimit({
  windowMs: windowMinutes * 60 * 1000,
  limit,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { success: false, message },
  // Cloudflare sets CF-Connecting-IP to the real visitor IP
  keyGenerator: (req) => req.get('cf-connecting-ip') || req.ip,
  validate: { trustProxy: false },
  ...extra,
});

// Brute-force protection: failed logins only count against the IP
const loginLimiter = limiter(15, 10, 'Too many login attempts. Please try again in 15 minutes.', {
  skipSuccessfulRequests: true,
});
const registerLimiter = limiter(60, 10, 'Too many accounts created from this network. Please try again later.');
// Pair IDs are short codes: make guessing them impractical
const pairConnectLimiter = limiter(60, 10, 'Too many pairing attempts. Please try again in an hour.');
// LLM calls cost money
const aiLimiter = limiter(60, 20, 'Too many report requests. Please try again later.');
const paymentLimiter = limiter(15, 20, 'Too many payment attempts. Please try again later.');
const chatLimiter = limiter(1, 15, 'You are sending messages too quickly. Please slow down.');
const apiLimiter = limiter(1, 300, 'Too many requests. Please slow down.');

// Health check endpoint
app.get('/health', (req, res) => {
  res.json({
    success: true,
    message: 'RelationSync API is running',
    timestamp: new Date().toISOString()
  });
});

app.use('/api', apiLimiter);
app.use('/api/auth/login', loginLimiter);
app.use('/api/auth/register', registerLimiter);
app.use('/api/pair/connect', pairConnectLimiter);
app.use(['/api/ai/generate-report', '/api/ai/generate-couple-report'], aiLimiter);
app.use('/api/chatbot/message', chatLimiter);
app.use('/api/payments/couple-report/order', paymentLimiter);

// API routes
app.use('/api/auth', authRoutes);
app.use('/api/questions', questionRoutes);
app.use('/api/users', userRoutes);
app.use('/api/questionnaire', questionnaireRoutes);
app.use('/api', pairRoutes); // pair-request and pair-approve routes
app.use('/api/ai', aiRoutes);
app.use('/api/chatbot', chatbotRoutes);
app.use('/api/payments', paymentRoutes);

// 404 handler
app.use('*', (req, res) => {
  res.status(404).json({
    success: false,
    message: 'API endpoint not found'
  });
});

// Global error handler. Error details are only returned when explicitly enabled.
// eslint-disable-next-line no-unused-vars
app.use((error, req, res, next) => {
  const status = error.status || error.statusCode || 500;
  if (status >= 500) console.error('Global error handler:', error);

  const exposeDetails = process.env.EXPOSE_ERROR_DETAILS === 'true';
  res.status(status).json({
    success: false,
    message: status < 500 ? (error.expose ? error.message : 'Bad request') : 'Internal server error',
    ...(exposeDetails && { detail: error.message, stack: error.stack })
  });
});

module.exports = app;
