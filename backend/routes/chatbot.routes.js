const express = require('express');
const chatbotController = require('../controllers/chatbot.controller');
const { authenticateToken } = require('../middleware/auth.middleware');

const router = express.Router();

router.get('/history', authenticateToken, chatbotController.history);
router.delete('/history', authenticateToken, chatbotController.clearHistory);
router.post('/message', authenticateToken, chatbotController.sendMessage);

module.exports = router;
