// 쓰기 클리닉 (TOPIK II writing 51–54): a step-by-step coach that never hands over the finished answer early.
// Each step asks the model for JSON that matches a strict schema (OpenAI Structured Outputs), so the UI can render
// cards without parsing prose. The official model answers are only shown to the model at the grading step.
// Question 53 (chart essay) lives in writing-chart.ts and 54 (opinion essay) in writing-essay.ts; this file routes to them.
const { readFileSync } = require("fs");
const path = require("path");
const { TutorError } = require("./coachAi");
const { chartText, coachChart } = require("./chart");
const { coachEssay } = require("./essay");
const { languageRule, languageProblem, askChecked, endingProblem, squash, WRITTEN_LOCK } = require("./common");
const DATA_FILE = path.join(__dirname, "../../../data/topik/writing/samples.json");
const IMAGE_DIR = path.join(__dirname, "../../../data/topik/writing/images");
// Which steps each question number has.
const STAGES = {
    51: ["hint", "grammar", "grade"],
    52: ["hint", "grammar", "grade"],
    53: ["chart_read", "hint", "grammar", "grade"],
    54: ["questions", "ideas", "expressions", "feedback"],
};
let cache = null;
function load() {
    cache ??= JSON.parse(readFileSync(DATA_FILE, "utf8"));
    return cache;
}
/** `imageBase` is the public path of the figure route, relative to the API base (e.g. "/topik/writing"). */
function listWritingQuestions(imageBase) {
    return load().map((q) => {
        if (q.number === 53) {
            const { modelAnswer: _m, image, ...rest } = q;
            return { ...rest, passage: chartText(q), imageUrl: `${imageBase}/${q.round}/images/${image}` };
        }
        if (q.number === 54) {
            const { modelAnswer: _m, ...rest } = q;
            return rest;
        }
        const { modelAnswers: _m, ...rest } = q;
        return rest;
    });
}
const IMAGE_NAME = /^w(\d+)_5[1-4]\.png$/;
/** A chart figure such as w102_53.png, only for its own round and only from the images folder. */
function readWritingImage(round, file) {
    const match = IMAGE_NAME.exec(file);
    if (!match || Number(match[1]) !== round)
        return null;
    try {
        return readFileSync(path.join(IMAGE_DIR, file));
    }
    catch {
        return null;
    }
}
const REGISTER_RULE = {
    formal: "51번은 실용문(이메일·안내문·게시판 글)이며 격식체 '-습니다/ㅂ니다'로 끝맺습니다. 빈칸이 문장 끝이면 '-습니다'형(-아야/어야 합니다, -(으)려고 합니다, -(으)ㄹ 수 있습니다, -기 바랍니다 등)으로, 문장 중간이면 연결 어미(-(으)려면, -기 전에, -는지 등)로 씁니다. '-아요/어요'(해요체)와 '-ㄴ다/는다'(해라체)는 감점입니다.",
    written: "52번은 설명문이며 문어체 '-ㄴ다/는다'(해라체)로 쓴다. '-습니다', '-아요/어요'는 문체 불일치로 감점된다. 빈칸이 문장 끝이면 '-ㄴ다/는다/다'형으로 쓴다.",
};
const SYSTEM = `You are a TOPIK II writing coach for questions 51–52 (fill blanks ㉠ and ㉡). You coach Socratically: help the
learner reach the answer themselves. Never write a complete answer phrase for a blank unless the step explicitly allows it.
Write every explanation, hint and comment in the learner's language given in the request. Korean appears only when you quote
Korean words, endings or grammar patterns (then give the meaning in the learner's language). Be short and concrete.`;
// Question 51 is graded on the formal -습니다 style, so nothing the coach writes for it may model the plain -ㄴ다 style.
const FORMAL_LOCK = `Question 51 style lock (strict): every Korean ending, grammar pattern, example sentence, corrected answer and alternative
you write must use the formal -습니다/ㅂ니다 style: -아야/어야 합니다, -(으)려고 합니다, -(으)ㄹ 수 있습니다, -기 바랍니다, -(으)ㄹ 것입니다.
Never write plain-style (해라체) endings such as -ㄴ다/는다, -다, -아야/어야 한다, -(으)ㄹ 수 있다, -(으)려고 하다, -기 때문이다.
Name sentence-final patterns in their -습니다 form (write "-아야/어야 합니다", not "-아야/어야 하다"); name connectives without a
final ending (-(으)려면, -기 전에, -는지). The only exception is ending.wrong, which must show a 해요체 (-아요/어요) sentence.`;
// ----- JSON schemas (strict: every property required, no extra keys) -----
const str = { type: "string" };
const blankHint = {
    type: "object",
    additionalProperties: false,
    required: ["direction", "clue", "formHint"],
    properties: {
        direction: { ...str, description: "What meaning must go in the blank (e.g. 'a reason', 'a contrast with the previous sentence'). No answer phrase." },
        clue: { ...str, description: "Which words around the blank point to that meaning, and why." },
        formHint: { ...str, description: "What kind of ending the blank needs (sentence-final -습니다 / -ㄴ다, or a connective). No answer phrase." },
    },
};
const HINT_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["highlights", "blanks"],
    properties: {
        highlights: {
            type: "array",
            description: "1-3 clue expressions per blank, copied EXACTLY (same characters) from the passage, each 1-6 words.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["text", "blank", "role"],
                properties: {
                    text: str,
                    blank: { type: "string", enum: ["a", "b"] },
                    role: { ...str, description: "Why this word is a clue (e.g. 'shows a reason follows'), in the learner's language." },
                },
            },
        },
        blanks: { type: "object", additionalProperties: false, required: ["a", "b"], properties: { a: blankHint, b: blankHint } },
    },
};
const GRAMMAR_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["patterns", "ending"],
    properties: {
        patterns: {
            type: "array",
            description: "1-2 patterns, each one directly completing ㉠ or ㉡ in this passage (at most one per blank).",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["pattern", "meaning", "fit", "example", "exampleMeaning", "useFor"],
                properties: {
                    pattern: { ...str, description: "e.g. -기 때문이다, -(으)려면, -기 전에 (in -습니다 form for question 51)" },
                    meaning: str,
                    fit: {
                        ...str,
                        description: "Why THIS blank needs this pattern: quote the clue words right before/after the blank. No answer phrase.",
                    },
                    example: { ...str, description: "A short Korean example sentence on a DIFFERENT topic than the passage." },
                    exampleMeaning: str,
                    useFor: { type: "string", enum: ["a", "b", "both"] },
                },
            },
        },
        ending: {
            type: "object",
            additionalProperties: false,
            required: ["style", "rule", "wrong", "right"],
            properties: {
                style: { ...str, description: "e.g. '격식체 -습니다' or '문어체 -ㄴ다/는다'" },
                rule: str,
                wrong: { ...str, description: "A short Korean example in the wrong style (not from the passage answer)." },
                right: { ...str, description: "The same example in the right style." },
            },
        },
    },
};
const gradeBlank = {
    type: "object",
    additionalProperties: false,
    required: ["studentAnswer", "points", "contextFit", "corrections", "corrected", "advanced"],
    properties: {
        studentAnswer: str,
        points: { type: "integer", description: "0-5" },
        contextFit: {
            type: "object",
            additionalProperties: false,
            required: ["level", "comment"],
            properties: { level: { type: "string", enum: ["good", "partial", "poor"] }, comment: str },
        },
        corrections: {
            type: "array",
            description: "Ending, spelling and spacing fixes. Empty if none.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["from", "to", "reason"],
                properties: { from: str, to: str, reason: str },
            },
        },
        corrected: { ...str, description: "The student's answer with only the fixes applied (Korean)." },
        advanced: {
            type: "array",
            description: "1-2 TOPIK level-6 alternatives that fit this blank (Korean) with a short note.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["expression", "note"],
                properties: { expression: str, note: str },
            },
        },
    },
};
const GRADE_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["blanks", "overall"],
    properties: {
        blanks: { type: "object", additionalProperties: false, required: ["a", "b"], properties: { a: gradeBlank, b: gradeBlank } },
        overall: {
            type: "object",
            additionalProperties: false,
            required: ["summary", "nextStep"],
            properties: { summary: str, nextStep: str },
        },
    },
};
function questionBlock(q, answers) {
    return [
        `Question: TOPIK II round ${q.round}, writing ${q.number} (${q.format}). ${q.instruction}`,
        q.header ? `Header: ${q.header}` : "",
        `Passage (㉠ = blank a, ㉡ = blank b):\n${q.passage}`,
        `Ending rule for this question: ${REGISTER_RULE[q.register]}`,
        answers ? `Learner's current answers: ㉠ "${answers.a ?? ""}" / ㉡ "${answers.b ?? ""}"` : "",
    ]
        .filter(Boolean)
        .join("\n\n");
}
const STAGE_TASK = {
    hint: `Step 2 – hints only. Find the clue words around each blank (connectives such as 그런데, 왜냐하면, 반면, 따라서,
endings such as -려면, -기 때문이다, -자마자, time words, contrasts) and say what MEANING each blank needs and what KIND of
ending it needs. Copy highlight texts exactly from the passage. Do NOT write any phrase that could be pasted into a blank.`,
    grammar: `Step 3 – core grammar. Pick only the 1-2 grammar patterns (connective or final endings, not adverbs or nouns) that
directly complete ㉠ and/or ㉡ in THIS passage: the pattern the blank itself is built on, at most one per blank. Use the private
reference answers below only to choose the right pattern; never copy them or any part with the passage's verb or noun. For each
pattern explain in "fit" which clue words around the blank call for it, then give a short example on a completely different
topic. A generic pattern that merely appears somewhere in the passage is wrong. Then explain the ending rule for this question.`,
    grade: `Step 4 – grade and correct. Grade each blank out of 5 points (TOPIK 51/52: 10 points per question). Judge context
fit against the passage, then list ending/spelling/spacing corrections, then give 1-2 level-6 alternatives. Answers different
from the official model answers are fine if they fit the context and grammar. A blank left empty gets 0 points with a hint.`,
};
// Last line of defence for question 51: dictionary-form endings the model still slips into pattern names
// (-아/어야 하다, -(으)ㄹ 수 있다) are turned into their -습니다 form.
const FORMAL_FORMS = [
    [/하다$/, "합니다"],
    [/있다$/, "있습니다"],
    [/없다$/, "없습니다"],
    [/되다$/, "됩니다"],
    [/이다$/, "입니다"],
    [/한다$/, "합니다"],
];
function toFormal(text) {
    return text
        .split(/(\s+)/)
        .map((word) => {
        const core = word.replace(/[.,!?)'"’”\]]+$/, "");
        const tail = word.slice(core.length);
        for (const [re, to] of FORMAL_FORMS)
            if (re.test(core))
                return core.replace(re, to) + tail;
        return word;
    })
        .join("");
}
function enforceFormal(stage, raw) {
    if (stage === "grammar") {
        const r = raw;
        return {
            ...r,
            patterns: r.patterns.map((p) => ({ ...p, pattern: toFormal(p.pattern), example: toFormal(p.example) })),
            ending: { ...r.ending, right: toFormal(r.ending.right) },
        };
    }
    if (stage === "grade") {
        const r = raw;
        const fix = (b) => ({
            ...b,
            corrected: toFormal(b.corrected),
            corrections: b.corrections.map((c) => ({ ...c, to: toFormal(c.to) })),
            advanced: b.advanced.map((a) => ({ ...a, expression: toFormal(a.expression) })),
        });
        return { ...r, blanks: { a: fix(r.blanks.a), b: fix(r.blanks.b) } };
    }
    return raw;
}
function toResult(stage, raw, q) {
    if (q.register === "formal")
        raw = enforceFormal(stage, raw);
    if (stage === "hint") {
        const r = raw;
        // Keep only clue words that really appear in the passage, so the UI can highlight them.
        const seen = new Set();
        const highlights = r.highlights
            .map((h) => ({ ...h, text: h.text.trim() }))
            .filter((h) => h.text.length > 0 && !/[㉠㉡]/.test(h.text) && q.passage.includes(h.text))
            .filter((h) => (seen.has(h.text) ? false : (seen.add(h.text), true)));
        return { stage, highlights, blanks: r.blanks };
    }
    if (stage === "grammar")
        return { stage, ...raw };
    const r = raw;
    const clamp = (n) => Math.max(0, Math.min(5, Math.round(n)));
    const blanks = {
        a: { ...r.blanks.a, points: clamp(r.blanks.a.points), modelAnswers: q.modelAnswers.a },
        b: { ...r.blanks.b, points: clamp(r.blanks.b.points), modelAnswers: q.modelAnswers.b },
    };
    return { stage, score: blanks.a.points + blanks.b.points, maxScore: q.points, blanks, overall: r.overall };
}
async function coachWriting(id, req) {
    const q = load().find((item) => item.id === id);
    if (!q)
        throw new TutorError(404, "QUESTION_NOT_FOUND", "No writing question has this id.");
    const language = req.language ?? "ko";
    if (!STAGES[q.number].includes(req.stage)) {
        throw new TutorError(400, "STAGE_NOT_SUPPORTED", `Question ${q.number} has the steps: ${STAGES[q.number].join(", ")}.`);
    }
    const essay = (req.essay ?? "").trim();
    if (q.number === 54)
        return coachEssay(q, req.stage, { essay, notes: (req.notes ?? "").trim() }, language);
    if (q.number === 53)
        return coachChart(q, req.stage, essay, language);
    return coachBlanks(q, req.stage, req.answers, language);
}
// Fields the prompt asks for in the learner's language. formHint, fit and rule often quote Korean endings at length, so
// only the rest are checked for a Korean-only reply.
const BLANK_EXPLANATION_FIELDS = [
    "role", "direction", "clue", "formHint", "meaning", "fit", "exampleMeaning", "rule", "comment", "reason", "note", "summary", "nextStep",
];
const BLANK_CHECKED_FIELDS = ["role", "direction", "clue", "meaning", "exampleMeaning", "comment", "reason", "note", "summary", "nextStep"];
async function coachBlanks(q, stage, input, language) {
    const answers = { a: (input?.a ?? "").trim(), b: (input?.b ?? "").trim() };
    if (stage === "grade" && !answers.a && !answers.b) {
        throw new TutorError(400, "EMPTY_ANSWER", "㉠ 또는 ㉡에 답을 쓴 뒤 제출해 주세요.");
    }
    const schema = stage === "hint" ? HINT_SCHEMA : stage === "grammar" ? GRAMMAR_SCHEMA : GRADE_SCHEMA;
    const parts = [questionBlock(q, stage === "hint" ? undefined : answers), STAGE_TASK[stage]];
    // The grader sees the official answers; the grammar step sees them privately to pick the right pattern (checked for
    // leaks below); the hint step never sees them.
    if (stage === "grade")
        parts.push(`Official model answers: ㉠ ${q.modelAnswers.a.join(" / ")} · ㉡ ${q.modelAnswers.b.join(" / ")}`);
    if (stage === "grammar") {
        parts.push(`Private reference answers (for choosing patterns only, never shown): ㉠ ${q.modelAnswers.a.join(" / ")} · ㉡ ${q.modelAnswers.b.join(" / ")}`);
    }
    const messages = [
        { role: "system", content: SYSTEM },
        { role: "user", content: parts.join("\n\n") },
        { role: "system", content: q.register === "formal" ? FORMAL_LOCK : WRITTEN_LOCK },
        { role: "system", content: languageRule(language, BLANK_EXPLANATION_FIELDS) },
    ];
    // One retry when the answer breaks a rule we can check: plain endings on question 51, a leaked answer phrase, or an
    // explanation left in Korean for an English or Burmese learner.
    const check = (r) => findProblem(stage, r, q) ?? languageProblem(language, r, BLANK_CHECKED_FIELDS);
    const raw = await askChecked(messages, `writing_${stage}`, schema, check);
    return toResult(stage, raw, q);
}
/** Korean the coach wrote itself (not the learner's own words, not the deliberate "wrong" example). */
function coachKorean(stage, raw) {
    if (stage === "hint") {
        const r = raw;
        return ["a", "b"].flatMap((b) => [r.blanks[b].direction, r.blanks[b].formHint]);
    }
    if (stage === "grammar") {
        const r = raw;
        return [...r.patterns.flatMap((p) => [p.pattern, p.example, p.fit]), r.ending.style, r.ending.rule, r.ending.right];
    }
    const r = raw;
    return ["a", "b"].flatMap((b) => [
        r.blanks[b].corrected,
        ...r.blanks[b].corrections.map((c) => c.to),
        ...r.blanks[b].advanced.map((a) => a.expression),
    ]);
}
function findProblem(stage, raw, q) {
    // Question 51 is checked for plain endings. Question 52's explanation fields may be polite Korean, so only its prompt
    // lock applies; question 53 checks its own example sentences in writing-chart.ts.
    if (q.register === "formal") {
        const problem = endingProblem("formal", coachKorean(stage, raw));
        if (problem)
            return problem;
    }
    if (stage === "grammar") {
        const text = squash(JSON.stringify(raw));
        const leaked = [...q.modelAnswers.a, ...q.modelAnswers.b].find((answer) => text.includes(squash(answer)));
        if (leaked)
            return `you revealed a reference answer ("${leaked}"); use examples on a different topic.`;
    }
    return null;
}

module.exports = { listWritingQuestions, readWritingImage, coachWriting };
