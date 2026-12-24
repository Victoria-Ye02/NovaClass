const OpenAI = require("openai");

require("dotenv").config();

// Text completion for Code Assistant / Homework Coach, the PDF classroom tutor, Writing Clinic and Smart Drill.
// Two routes, chosen by LLM_PROVIDER:
//   - unset / "openai" (default): OpenAI's API with OPENAI_API_KEY. This is the behaviour the app has always had.
//   - "openrouter": OpenRouter's OpenAI-compatible API with OPENROUTER_API_KEY. Model names without a provider
//     prefix (e.g. "gpt-4o") are sent as "openai/gpt-4o", because OpenRouter needs "provider/model".
// groqText.js still serves the features that have not moved yet (it is a different key, base URL and model roster).
// Set OPENAI_TEXT_MODEL to trade speed for quality (e.g. "gpt-4o").
const OPENROUTER_BASE_URL = "https://openrouter.ai/api/v1";
const USE_OPENROUTER = (process.env.LLM_PROVIDER || "").trim().toLowerCase() === "openrouter";

const TEXT_MODEL = process.env.OPENAI_TEXT_MODEL || "gpt-4o-mini";

function createClient() {
  if (USE_OPENROUTER) {
    if (!process.env.OPENROUTER_API_KEY) throw new Error("LLM_PROVIDER=openrouter needs OPENROUTER_API_KEY to be set");
    return new OpenAI({ apiKey: process.env.OPENROUTER_API_KEY, baseURL: OPENROUTER_BASE_URL, defaultHeaders: { "X-Title": "NovaClass" } });
  }
  // OPENAI_BASE_URL points the default route at any OpenAI-compatible gateway (e.g. https://api.baze.co/v1).
  // Unset = OpenAI's own API, exactly as before.
  const baseURL = (process.env.OPENAI_BASE_URL || "").trim();
  return new OpenAI({ apiKey: process.env.OPENAI_API_KEY, ...(baseURL ? { baseURL } : {}) });
}
let client = createClient();

// The model name the chosen route expects: OpenRouter wants "provider/model"; OpenAI names are used as they are.
function routeModel(model) {
  if (!USE_OPENROUTER || !model || model.includes("/")) return model;
  return `openai/${model}`;
}

async function completeText({ messages, maxTokens = 1024, temperature, model = TEXT_MODEL, responseFormat }) {
  return client.chat.completions.create({
    model: routeModel(model),
    messages,
    max_tokens: maxTokens,
    ...(temperature !== undefined ? { temperature } : {}),
    ...(responseFormat ? { response_format: responseFormat } : {}),
  });
}

// Yields text deltas as they arrive so voice mode can start speaking the first
// sentence while the model is still writing the rest.
async function* streamCompletion({ messages, maxTokens = 1024, temperature, model = TEXT_MODEL }) {
  const stream = await client.chat.completions.create({
    model: routeModel(model),
    messages,
    max_tokens: maxTokens,
    ...(temperature !== undefined ? { temperature } : {}),
    stream: true,
  });
  for await (const chunk of stream) {
    const delta = chunk.choices?.[0]?.delta?.content;
    if (delta) yield delta;
  }
}

// Reads an image (a rasterised PDF page) with vision and returns the
// model's text answer. `detail: "high"` makes small slide text legible.
async function describeImage({ base64, mimeType = "image/png", prompt, maxTokens = 1200, model = TEXT_MODEL, detail = "auto" }) {
  const completion = await client.chat.completions.create({
    model: routeModel(model),
    max_tokens: maxTokens,
    messages: [{
      role: "user",
      content: [
        { type: "text", text: prompt },
        { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}`, detail } },
      ],
    }],
  });
  return (completion.choices?.[0]?.message?.content || "").trim();
}

function setClientForTests(testClient) {
  client = testClient;
}

module.exports = { TEXT_MODEL, completeText, streamCompletion, describeImage, setClientForTests, routeModel, USE_OPENROUTER };
