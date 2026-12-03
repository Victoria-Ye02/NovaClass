// Model providers for the benchmark. Live calls go through the app's own services (services/ai/openaiText.js,
// services/ai/claudeText.js) so the benchmark measures what students get; the local provider talks to any
// OpenAI-compatible server (Ollama, LM Studio, vLLM). The mock provider answers with each case's mockReply and makes
// no network call — it is for checking the pipeline, never for comparing models.
// API key values are never read into the report or printed; only whether a variable is set.

/** "env:NAME|fallback" → process.env.NAME or fallback; any other value as it is. */
function fromEnv(value, env = process.env) {
  if (typeof value !== "string" || !value.startsWith("env:")) return value;
  const [name, fallback = ""] = value.slice(4).split("|");
  return env[name] || fallback;
}

/** The config with its env references filled in (model, baseURL). */
function resolveConfig(config, env = process.env) {
  return { ...config, model: fromEnv(config.model, env), ...(config.baseURL ? { baseURL: fromEnv(config.baseURL, env) } : {}) };
}

/**
 * Whether a config can run: { ok: true } or { ok: false, reason }. Cloud configs need their key variable set;
 * the local config needs its server to answer GET /models within `timeoutMs`.
 */
async function availability(config, { env = process.env, fetchImpl = globalThis.fetch, timeoutMs = 2000 } = {}) {
  const missing = (config.requires || []).filter(name => !env[name]);
  if (missing.length) return { ok: false, reason: `${missing.join(", ")} not set` };
  if (config.provider === "local") {
    try {
      const res = await fetchImpl(`${config.baseURL.replace(/\/$/, "")}/models`, { signal: AbortSignal.timeout(timeoutMs) });
      if (!res.ok) return { ok: false, reason: `local server answered ${res.status} at ${config.baseURL}` };
    } catch {
      return { ok: false, reason: `no local server at ${config.baseURL}` };
    }
  }
  return { ok: true };
}

// prompt / completion / total tokens from an OpenAI-style or Anthropic-style usage object (null when not reported)
function normalizeUsage(usage) {
  if (!usage) return { prompt: null, completion: null, total: null };
  const prompt = usage.prompt_tokens ?? usage.input_tokens ?? null;
  const completion = usage.completion_tokens ?? usage.output_tokens ?? null;
  const total = usage.total_tokens ?? (prompt !== null && completion !== null ? prompt + completion : null);
  return { prompt, completion, total };
}

const textOf = response => response?.choices?.[0]?.message?.content ?? "";
const estimateTokens = text => Math.ceil(String(text).length / 4);

/**
 * A function ({ system, user, maxTokens, mockReply }) => { text, usage } for one config.
 * mode "mock" never touches the network; "live" calls the real model.
 */
function makeProvider(config, { mode, sleep = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const messages = (system, user) => [{ role: "system", content: system }, { role: "user", content: user }];

  if (mode === "mock") {
    const delay = config.tier === "reasoning" ? 40 : 10;
    return async ({ system, user, mockReply }) => {
      await sleep(delay);
      const text = mockReply || "";
      const prompt = estimateTokens(system + user), completion = estimateTokens(text);
      return { text, usage: { prompt, completion, total: prompt + completion, estimated: true } };
    };
  }
  if (mode !== "live") throw new Error(`Unknown mode: ${mode}`);

  if (config.provider === "openai") {
    const { completeText } = require("../../services/ai/openaiText");
    return async ({ system, user, maxTokens }) => {
      const r = await completeText({ messages: messages(system, user), maxTokens, model: config.model, temperature: 0 });
      return { text: textOf(r), usage: normalizeUsage(r.usage) };
    };
  }
  if (config.provider === "anthropic") {
    const { completeText } = require("../../services/ai/claudeText");
    return async ({ system, user, maxTokens }) => {
      const r = await completeText({ messages: messages(system, user), maxTokens, model: config.model });
      return { text: textOf(r), usage: normalizeUsage(r.usage) };
    };
  }
  if (config.provider === "local") {
    const OpenAI = require("openai");
    const client = new OpenAI({ apiKey: process.env.LOCAL_LLM_API_KEY || "local", baseURL: config.baseURL });
    return async ({ system, user, maxTokens }) => {
      const r = await client.chat.completions.create({ model: config.model, messages: messages(system, user), max_tokens: maxTokens, temperature: 0 });
      return { text: textOf(r), usage: normalizeUsage(r.usage) };
    };
  }
  if (config.provider === "openai-compatible") {
    // Any OpenAI-style endpoint (Groq, Gemini's OpenAI-compatible endpoint). The key is read from the variable named in
    // config.keyEnv, and is never printed or written to a report.
    const OpenAI = require("openai");
    const key = process.env[config.keyEnv];
    if (!key) throw new Error(`${config.keyEnv} is not set`);
    const client = new OpenAI({ apiKey: key, baseURL: config.baseURL });
    return async ({ system, user, maxTokens }) => {
      const r = await client.chat.completions.create({ model: config.model, messages: messages(system, user), max_tokens: maxTokens, temperature: 0 });
      return { text: textOf(r), usage: normalizeUsage(r.usage) };
    };
  }
  throw new Error(`Unknown provider: ${config.provider}`);
}

module.exports = { fromEnv, resolveConfig, availability, normalizeUsage, makeProvider, estimateTokens };
