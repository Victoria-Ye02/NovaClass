// What the 쓰기 클리닉 coach (TOPIK II writing 51–54) needs from the AI layer: its model, its error type, and the
// Burmese style rule. The JSON calls themselves go through services/ai/openaiText.js (OPENAI_API_KEY).

// Structured Outputs needs a model that follows strict JSON schemas well; gpt-4o-mini drops rules on long essays.
const coachModel = () => process.env.WRITING_COACH_MODEL || "gpt-4o";

// An error the route turns into { error: { code, message } } with this status.
class TutorError extends Error {
  constructor(statusCode, code, message) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

const NOT_CONFIGURED = "AI 코치를 쓰려면 서버에 OPENAI_API_KEY가 필요합니다.";

function toTutorError(error) {
  if (error instanceof TutorError) return error;
  const status = error?.status;
  console.error("[Writing coach] upstream error:", status, error?.code, error?.message);
  if (status === 401 || status === 403 || /api key/i.test(error?.message || "")) {
    return new TutorError(503, "TUTOR_NOT_CONFIGURED", NOT_CONFIGURED);
  }
  if (status === 429) return new TutorError(429, "TUTOR_RATE_LIMITED", "요청이 많습니다. 잠시 후 다시 시도해 주세요.");
  if (error?.name === "APIConnectionTimeoutError" || error?.name === "AbortError") {
    return new TutorError(504, "TUTOR_TIMEOUT", "AI 코치의 응답이 늦어지고 있습니다. 다시 시도해 주세요.");
  }
  return new TutorError(502, "TUTOR_UPSTREAM_ERROR", "AI 코치가 응답하지 못했습니다. 다시 시도해 주세요.");
}

const BURMESE_STYLE = `Burmese style: write like a kind Burmese teacher talking to a student face to face, the way
people really speak in Yangon or Mandalay. Short sentences, one idea each, everyday words.
- Use spoken endings and particles: တယ်, ပါတယ်, ရမယ်, ရပါမယ်, မယ်, နော်, လား, လဲ, ရဲ့, နဲ့, ပြီး, လို့, ဆိုရင်, ဖြစ်ဖြစ်.
- Do not use literary forms: သည်, ၏, ၍, သော, ၌, မည်, ပါသည်, ဖြစ်ပါသည်, ကို တွေ့ရှိရပါသည်.
- Ask questions the way a teacher would: "...ကို ဘယ်သူ စစ်တမ်းကောက်ခဲ့တာလဲ", "...နှစ်ခုကို ယှဉ်ကြည့်ရင် ဘာကွာလဲ".
- Say what the learner should do directly ("ဒီနေရာမှာ '-에 따르면' ကို သုံးပါ။"), not through long passive phrases.
- Never translate Korean word by word and never invent technical terms. If a grammar idea has no common Burmese word, say what it
  does in plain words (for example "အကြောင်းပြချက်ပြောတဲ့ ဆက်စပ်စကား", "ဇယားထဲက ဂဏန်းကို ပြောတဲ့ ပုံစံ").
- Keep Korean words, endings and chart labels in Korean script inside quotes, then explain them in Burmese. Write numbers with
  0-9 digits so they match the Korean chart.`;

module.exports = { coachModel, TutorError, toTutorError, BURMESE_STYLE };
