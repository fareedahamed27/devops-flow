const { chat, withRetry } = require('../services/llm');

const MAX_MESSAGE_LENGTH = 2000;
const CHAT_TIMEOUT_MS = parseInt(process.env.CHAT_TIMEOUT_MS, 10) || 20000;

const SYSTEM_PROMPT = `You are a warm, empathetic relationship assistant for RelationSync, a platform focused on Indian relationship dynamics and personal growth.

Guidelines:
- Respond in a conversational, supportive tone
- Keep the response under 200 words
- Be specific and practical — avoid generic platitudes
- If the query touches on Indian family dynamics, cultural expectations, or societal pressures, acknowledge them naturally
- If the query is vague, give a helpful general response and ask one clarifying question
- Do NOT use bullet points or headers — respond in natural flowing prose
- If the user mentions self-harm, abuse or being in danger, respond with care and urge them to contact local emergency services or a crisis helpline right away`;

const FALLBACK_RESPONSES = [
  "I'm having trouble connecting right now. In the meantime — open, honest communication is the foundation of every healthy relationship. Try sharing one appreciation with your partner today.",
  "I can't reach my AI engine at the moment. A quick tip: active listening (reflecting back what your partner says before responding) can de-escalate most conflicts.",
  "Connection issue on my end! While I sort that out — scheduling a regular check-in with your partner, even 10 minutes a week, builds consistency and trust over time.",
];

const getStaticFallback = () =>
  FALLBACK_RESPONSES[Math.floor(Math.random() * FALLBACK_RESPONSES.length)];

const chatbotController = {
  async sendMessage(req, res) {
    const message = typeof req.body?.message === 'string' ? req.body.message.trim() : '';

    if (!message) {
      return res.status(400).json({ success: false, error: 'Message is required' });
    }
    if (message.length > MAX_MESSAGE_LENGTH) {
      return res.status(400).json({
        success: false,
        error: `Message is too long (max ${MAX_MESSAGE_LENGTH} characters)`,
      });
    }

    try {
      const responseText = await withRetry(
        () => chat(
          [
            { role: 'system', content: SYSTEM_PROMPT },
            { role: 'user', content: message },
          ],
          { timeoutMs: CHAT_TIMEOUT_MS }
        ),
        `chatbot user=${req.user.id}`
      );
      return res.status(200).json({ success: true, data: { response: responseText } });
    } catch {
      // Never show a 500 to the user; message content is deliberately not logged.
      return res.status(200).json({
        success: true,
        data: { response: getStaticFallback(), fallback: true },
      });
    }
  },
};

module.exports = chatbotController;
