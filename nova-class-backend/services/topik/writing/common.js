const { completeText } = require("../../ai/openaiText");
const { coachModel, toTutorError, BURMESE_STYLE, TutorError } = require("./coachAi");
const LANGUAGE_NAMES = { ko: "Korean", en: "English", my: "Burmese (မြန်မာဘာသာ)" };
/** Final system message: explanations in the learner's language, Korean only for quoted Korean. */
function languageRule(language, fields) {
    const name = LANGUAGE_NAMES[language];
    const strict = language === "ko"
        ? ""
        : ` Every one of these fields, even a one-line label such as purpose or role, must be a ${name} sentence; never leave one in Korean.` +
            ` Quote a Korean pattern inside it and explain it in ${name} (e.g. "'-에 따르면' ..." followed by the ${name} explanation).`;
    return `Learner's language: ${name}. Write every explanation field (${fields.join(", ")}) in ${name}.${strict} Only Korean quotes (passage or chart words, endings, patterns, examples, corrected text) stay in Korean.${language === "my" ? `\n${BURMESE_STYLE}` : ""}`;
}
/** Strings under the given keys anywhere in a parsed JSON value. */
function fieldStrings(value, fields, inField = false) {
    if (typeof value === "string")
        return inField ? [{ key: "", text: value }] : [];
    if (Array.isArray(value))
        return value.flatMap((v) => fieldStrings(v, fields, inField));
    if (!value || typeof value !== "object")
        return [];
    return Object.entries(value).flatMap(([key, v]) => fieldStrings(v, fields, fields.has(key)).map((s) => ({ key: s.key || key, text: s.text })));
}
const HANGUL = /[가-힣]/;
const SCRIPT = { my: /[\u1000-\u109F]/, en: /[A-Za-z]/ };
/** An explanation field written only in Korean when the learner chose English or Burmese. */
function languageProblem(language, raw, fields) {
    const script = SCRIPT[language];
    if (!script)
        return null;
    const leak = fieldStrings(raw, new Set(fields)).find(({ text }) => HANGUL.test(text) && !script.test(text));
    return leak
        ? `the "${leak.key}" field must be written in ${LANGUAGE_NAMES[language]}, but you wrote it in Korean ("${leak.text.slice(0, 60)}").`
        : null;
}
// Questions 52–54 are graded on the written -ㄴ다/는다 style; everything the coach writes in Korean should model it.
const WRITTEN_LOCK = `Written-style lock (questions 52–54): every Korean example sentence, corrected answer, revised text and alternative
you write must use the written -ㄴ다/는다 style (e.g. 먹는다, 좋다, 아니다, 증가하였다, -는 것으로 나타났다, -기 때문이다).
Do not use -습니다, -아요/어요 or casual -아/어 endings, except in ending.wrong, which must show a -습니다 or -아요 sentence.`;
const WORD_SPLIT = /[\s,.!?()'"’”·/\[\]~→]+/;
/** First plain-style (해라체) sentence ending, which question 51 must not show. */
function plainEndingIn(texts) {
    for (const text of texts) {
        for (const word of text.split(WORD_SPLIT)) {
            if (!/[가-힣]/.test(word) || !word.endsWith("다"))
                continue;
            if (/(?:니다|습니다|ㅂ니다)$/.test(word) || /^(바다|다|모두다|다다)$/.test(word))
                continue;
            return word;
        }
    }
    return null;
}
/** First polite ending (-습니다, -아요/어요, -세요 …), which the written style of questions 52–54 must not show. */
function politeEndingIn(texts) {
    for (const text of texts) {
        for (const word of text.split(WORD_SPLIT)) {
            if (/[가-힣](?:니다|[아어여해]요|예요|에요|세요|죠)$/.test(word))
                return word;
        }
    }
    return null;
}
/** The ending check that matches the question's register. */
function endingProblem(register, texts) {
    if (register === "formal") {
        const plain = plainEndingIn(texts);
        return plain ? `question 51 must use the formal -습니다 style, but you wrote the plain ending "${plain}".` : null;
    }
    const polite = politeEndingIn(texts);
    return polite ? `this question must use the written -ㄴ다/는다 style, but you wrote the polite ending "${polite}".` : null;
}
const squash = (s) => s.replace(/\s+/g, "");
/** One Structured Outputs call; the reply always matches `schema`. */
async function askJson(messages, name, schema, maxTokens = 2500) {
    let content;
    try {
        const completion = await completeText({
            model: coachModel(),
            messages,
            maxTokens,
            responseFormat: { type: "json_schema", json_schema: { name, strict: true, schema } },
        });
        const message = completion.choices[0]?.message;
        if (message?.refusal)
            throw new TutorError(502, "TUTOR_REFUSED", "AI 코치가 이 요청에 답하지 못했습니다.");
        content = message?.content;
    }
    catch (error) {
        throw toTutorError(error);
    }
    if (!content)
        throw new TutorError(502, "TUTOR_UPSTREAM_ERROR", "AI 코치가 응답하지 못했습니다. 다시 시도해 주세요.");
    try {
        return JSON.parse(content);
    }
    catch {
        throw new TutorError(502, "TUTOR_UPSTREAM_ERROR", "AI 코치의 응답을 읽지 못했습니다. 다시 시도해 주세요.");
    }
}
/** Ask once, check with `findProblem`, and ask again once with the problem named if a rule was broken. */
async function askChecked(messages, name, schema, findProblem, maxTokens) {
    const raw = await askJson(messages, name, schema, maxTokens);
    const problem = findProblem(raw);
    if (!problem)
        return raw;
    return askJson([...messages, { role: "system", content: `Your previous answer broke a rule: ${problem} Rewrite the whole answer and fix it.` }], name, schema, maxTokens);
}

module.exports = { languageRule, languageProblem, plainEndingIn, politeEndingIn, endingProblem, askJson, askChecked, squash, LANGUAGE_NAMES, WRITTEN_LOCK };
