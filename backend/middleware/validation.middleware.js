const Joi = require('joi');

const validateRequest = (schema) => {
  return (req, res, next) => {
    const { error } = schema.validate(req.body);
    if (error) {
      return res.status(400).json({
        success: false,
        message: 'Validation error',
        details: error.details.map(detail => detail.message)
      });
    }
    next();
  };
};

// Allowed profile values (keep in sync with backend/migrations/002 and frontend/src/lib/profileOptions.ts)
const GENDERS = ['female', 'male', 'non_binary', 'other', 'prefer_not'];
const RELATIONSHIP_STAGES = ['talking', 'dating', 'exclusive', 'living_together', 'engaged', 'married', 'its_complicated', 'separated'];
const RELATIONSHIP_LENGTHS = ['lt_6m', '6m_2y', '2y_5y', '5y_10y', '10y_plus'];
const LIVING_ARRANGEMENTS = ['together', 'same_city', 'long_distance'];

// Validation schemas
const registerSchema = Joi.object({
  // Optional: generated from the email when not supplied
  username: Joi.string().alphanum().min(3).max(50).optional(),
  email: Joi.string().email({ tlds: { allow: false } }).max(100).required(),
  password: Joi.string().min(6).max(128).required(),
  name: Joi.string().min(2).max(100).required(),
  age: Joi.number().integer().min(18).max(100).required(),
  gender: Joi.string().valid(...GENDERS).required(),
  relationship_status: Joi.string().valid(...RELATIONSHIP_STAGES).required(),
  relationship_length: Joi.string().valid(...RELATIONSHIP_LENGTHS).allow(null).optional(),
  living_arrangement: Joi.string().valid(...LIVING_ARRANGEMENTS).allow(null).optional(),
  phone: Joi.string().max(20).optional()
});

const updateProfileSchema = Joi.object({
  name: Joi.string().min(2).max(100),
  age: Joi.number().integer().min(18).max(100),
  gender: Joi.string().valid(...GENDERS),
  relationship_status: Joi.string().valid(...RELATIONSHIP_STAGES),
  relationship_length: Joi.string().valid(...RELATIONSHIP_LENGTHS).allow(null),
  living_arrangement: Joi.string().valid(...LIVING_ARRANGEMENTS).allow(null),
  profile_picture: Joi.string().uri().max(500).allow(null, ''),
});

const loginSchema = Joi.object({
  identifier: Joi.string().max(100).required(), // email or username
  password: Joi.string().max(128).required()
});


const answerSchema = Joi.object({
  question_id: Joi.number().integer().required(),
  answer_text: Joi.string().max(5000).allow('', null).optional(),
  selected_option_id: Joi.any().strip() // ignored: resolved server-side
});
const pairRequestSchema = Joi.object({
  identifier: Joi.string().required() // username, email, or phone
});

// Use with router.param(name, validateIdParam): rejects non-numeric ids with a 400
// instead of letting Postgres throw a 500.
const validateIdParam = (req, res, next, value) => (
  /^\d{1,10}$/.test(value)
    ? next()
    : res.status(400).json({ success: false, message: 'Invalid id' })
);

module.exports = {
  validateRequest,
  validateIdParam,
  registerSchema,
  updateProfileSchema,
  loginSchema,
  answerSchema,
  pairRequestSchema
};