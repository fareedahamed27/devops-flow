// Every LLM call goes through here.
// Provider order: Gemini (primary) -> OpenRouter (backup). A provider is skipped when its key is missing.
// Callers get { text, provider, model } or an error once every provider has failed;
// they then fall back to the rule-based content (services/insights.js).

// Two tiers: "quality" for reports (a few seconds is fine), "fast" for chat (should feel instant).
const MODELS = {
  quality: {
    gemini: process.env.GEMINI_MODEL || 'gemini-3.5-flash',
    openrouter: process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini',
  },
  fast: {
    gemini: process.env.GEMINI_CHAT_MODEL || 'gemini-3.5-flash-lite',
    openrouter: process.env.OPENROUTER_CHAT_MODEL || process.env.OPENROUTER_MODEL || 'openai/gpt-4o-mini',
  },
};
const LLM_TIMEOUT_MS = parseInt(process.env.LLM_TIMEOUT_MS, 10) || 20000; // per provider attempt
const LLM_BUDGET_MS = parseInt(process.env.LLM_BUDGET_MS, 10) || 35000;   // across all providers

// Quality calls also try the fast Gemini model (which is rarely overloaded) before leaving Google.
const providers = (tier = 'quality') => {
  const gemini = [...new Set([MODELS[tier].gemini, MODELS.fast.gemini])];
  return [
    ...(process.env.GEMINI_API_KEY ? gemini.map((model) => ({ name: 'gemini', model, call: callGemini })) : []),
    process.env.OPENROUTER_API_KEY && { name: 'openrouter', model: MODELS[tier].openrouter, call: callOpenRouter },
  ].filter(Boolean);
};

const postJson = async (url, headers, body, timeoutMs) => {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const text = await res.text();
  let data;
  try { data = JSON.parse(text); } catch { data = null; }
  if (!res.ok) {
    const msg = data?.error?.message || text.slice(0, 200);
    const err = new Error(`HTTP ${res.status}: ${msg}`);
    err.status = res.status;
    throw err;
  }
  return data;
};

// ── Gemini (REST, no SDK) ───────────────────────────────────────
async function callGemini({ model, system, messages, json, schema, temperature, maxTokens, timeoutMs }) {
  const generationConfig = {
    temperature,
    // Thinking tokens count against this limit; leave headroom so answers aren't truncated.
    maxOutputTokens: maxTokens + 2048,
    ...(json && { responseMimeType: 'application/json' }),
    ...(json && schema && { responseSchema: schema }),
  };
  // 2.5 "flash" models think by default; a small budget keeps latency low.
  if (/2\.5-flash/.test(model)) {
    generationConfig.thinkingConfig = { thinkingBudget: parseInt(process.env.GEMINI_THINKING_BUDGET, 10) || 0 };
  } else if (/gemini-3/.test(model) && !/lite/.test(model)) {
    generationConfig.thinkingConfig = { thinkingLevel: process.env.GEMINI_THINKING_LEVEL || 'low' };
  }

  const data = await postJson(
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
    { 'x-goog-api-key': process.env.GEMINI_API_KEY },
    {
      ...(system && { systemInstruction: { parts: [{ text: system }] } }),
      contents: messages.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      generationConfig,
    },
    timeoutMs
  );

  const candidate = data?.candidates?.[0];
  const text = candidate?.content?.parts?.map((p) => p.text || '').join('').trim();
  if (candidate?.finishReason === 'MAX_TOKENS') throw new Error('Gemini response was cut off (MAX_TOKENS)');
  if (!text) {
    throw new Error(`Gemini returned no text (finishReason=${candidate?.finishReason || data?.promptFeedback?.blockReason || 'unknown'})`);
  }
  return text;
}

// ── OpenRouter (OpenAI-compatible REST) ─────────────────────────
async function callOpenRouter({ model, system, messages, json, temperature, maxTokens, timeoutMs }) {
  const data = await postJson(
    'https://openrouter.ai/api/v1/chat/completions',
    {
      authorization: `Bearer ${process.env.OPENROUTER_API_KEY}`,
      'x-title': 'RelationSync',
    },
    {
      model,
      messages: [...(system ? [{ role: 'system', content: system }] : []), ...messages],
      temperature,
      max_tokens: maxTokens,
      ...(json && { response_format: { type: 'json_object' } }),
    },
    timeoutMs
  );
  const text = data?.choices?.[0]?.message?.content?.trim();
  if (!text) throw new Error('OpenRouter returned no text');
  return text;
}

/**
 * @param {object} opts
 * @param {string} [opts.system]   system instructions
 * @param {{role:'user'|'assistant', content:string}[]} opts.messages
 * @param {boolean} [opts.json]    ask for a JSON object
 * @param {object} [opts.schema]   Gemini responseSchema (OpenAPI subset)
 * @param {'quality'|'fast'} [opts.tier]
 * @param {number} [opts.timeoutMs] max time for one provider attempt
 * @param {number} [opts.budgetMs]  max time for the whole call, so a user never waits on every provider timing out
 */
const generate = async ({
  system,
  messages,
  json = false,
  schema,
  temperature = 0.7,
  maxTokens = 2048,
  timeoutMs = LLM_TIMEOUT_MS,
  budgetMs = LLM_BUDGET_MS,
  label = 'llm',
  tier = 'quality',
  parse,
}) => {
  const list = providers(tier);
  if (list.length === 0) throw new Error('No LLM provider configured (set GEMINI_API_KEY and/or OPENROUTER_API_KEY)');

  let lastErr;
  const deadline = Date.now() + budgetMs;
  for (const [i, p] of list.entries()) {
    const remaining = deadline - Date.now();
    // Split what's left fairly so a slow primary can't starve the backup
    const share = Math.floor(remaining / (list.length - i));
    if (remaining < 3000) {
      lastErr = lastErr || new Error('LLM time budget exhausted');
      console.error(`[llm] ${label} skipped ${p.name}/${p.model}: time budget exhausted`);
      continue;
    }
    const started = Date.now();
    try {
      const text = await p.call({ model: p.model, system, messages, json, schema, temperature, maxTokens, timeoutMs: Math.min(timeoutMs, share) });
      const data = parse ? parse(text) : undefined; // a malformed answer counts as a failure
      console.log(`[llm] ${label} ok via ${p.name}/${p.model} in ${Date.now() - started}ms`);
      return { text, data, provider: p.name, model: p.model };
    } catch (err) {
      lastErr = err;
      console.error(`[llm] ${label} failed via ${p.name}/${p.model} after ${Date.now() - started}ms: ${err.message}`);
    }
  }
  throw lastErr;
};

const parseJsonObject = (raw) => {
  try { return JSON.parse(raw); } catch { /* fall through */ }
  const match = raw.match(/\{[\s\S]*\}/);
  if (!match) throw new Error('No JSON object found in LLM response');
  return JSON.parse(match[0]);
};

const generateJson = async (opts) => {
  return generate({ ...opts, json: true, temperature: opts.temperature ?? 0.6, parse: parseJsonObject });
};

const describeProviders = (tier) => providers(tier).map((p) => `${p.name}/${p.model}`);

module.exports = { generate, generateJson, describeProviders };
