// Single place for every LLM call: one client, one model setting, hard timeouts.
const { OpenRouter } = require('@openrouter/sdk');

const LLM_MODEL = process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini';
const LLM_TIMEOUT_MS = parseInt(process.env.LLM_TIMEOUT_MS, 10) || 45000;

const client = new OpenRouter({
  apiKey: process.env.OPENROUTER_API_KEY,
  timeoutMs: LLM_TIMEOUT_MS,
});

const chat = async (messages, { timeoutMs = LLM_TIMEOUT_MS } = {}) => {
  const response = await client.chat.send(
    { chatRequest: { model: LLM_MODEL, messages, stream: false } },
    { timeoutMs }
  );
  const text = response.choices?.[0]?.message?.content;
  if (typeof text !== 'string' || !text.trim()) throw new Error('Empty response from LLM');
  return text.trim();
};

// Ask for a JSON object and parse it, tolerating ``` fences or stray prose around it.
const chatJson = async (prompt, opts) => {
  const raw = await chat([{ role: 'user', content: prompt }], opts);
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('No JSON object found in LLM response');
  return JSON.parse(match[0]);
};

// Retry once on failure (short pause), then let the caller fall back.
const withRetry = async (fn, label, attempts = 2) => {
  let lastErr;
  for (let attempt = 1; attempt <= attempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      console.error(`[llm] ${label} attempt ${attempt}/${attempts} failed (${LLM_MODEL}): ${err.message}`);
      if (attempt < attempts) await new Promise((r) => setTimeout(r, 500));
    }
  }
  throw lastErr;
};

module.exports = { chat, chatJson, withRetry, LLM_MODEL };
