// 쓰기 클리닉 53번: describe a chart in 200–300 characters, written -ㄴ다/는다 style, no title.
// The coach goes chart_read (questions that make the learner read the chart) → hint (clue highlights per part)
// → grammar (intro-body-conclusion structure and report expressions) → grade (30 points + official model answer).
// Before grading the model never sees the official answer and must not write a sentence describing this chart.
const { TutorError } = require("./coachAi");
const { endingProblem, languageRule, languageProblem, askChecked, WRITTEN_LOCK } = require("./common");
/** The chart as text: what the model reads, and the string hint highlights must come from. */
function chartText(q) {
    const lines = [`조사 기관: ${q.chart.source}`];
    for (const panel of q.chart.panels) {
        lines.push(`[${panel.title}]${panel.unit ? ` (단위: ${panel.unit})` : ""}`, ...panel.facts.map((f) => `- ${f}`));
    }
    lines.push("[원인]", ...q.chart.causes.map((c) => `- ${c}`));
    if (q.chart.outlook?.length)
        lines.push("[전망]", ...q.chart.outlook.map((o) => `- ${o}`));
    return lines.join("\n");
}
/** TOPIK counts every character the learner writes, spaces included; line breaks are not characters. */
function countChars(text) {
    return [...text.replace(/\r?\n/g, "")].length;
}
// ----- JSON schemas (strict) -----
const str = { type: "string" };
const PART = { type: "string", enum: ["intro", "body", "conclusion"] };
const CHART_READ_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["overview", "questions"],
    properties: {
        overview: { ...str, description: "What kinds of information the chart contains (panels, what each compares). No numbers, no conclusions." },
        questions: {
            type: "array",
            description: "3-5 questions in reading order: survey → overall change → comparison → causes (→ outlook if present).",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["focus", "question", "lookAt", "why"],
                properties: {
                    focus: { type: "string", enum: ["survey", "change", "comparison", "cause", "outlook"] },
                    question: { ...str, description: "A question the learner answers by reading the chart. Do not include the answer." },
                    lookAt: { ...str, description: "The chart label or panel title to look at, copied exactly in Korean." },
                    why: { ...str, description: "Why this information is needed in the 53 essay." },
                },
            },
        },
    },
};
const partHint = {
    type: "object",
    additionalProperties: false,
    required: ["goal", "include", "connector"],
    properties: {
        goal: { ...str, description: "What this part of the paragraph must do." },
        include: { type: "array", items: str, description: "Which chart items belong here, named not written out as sentences (e.g. 'the survey agency', 'start and end values')." },
        connector: { ...str, description: "A generic Korean linking phrase to start this part (e.g. '이를 연령별로 살펴보면'), never containing this chart's numbers." },
    },
};
const CHART_HINT_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["highlights", "parts"],
    properties: {
        highlights: {
            type: "array",
            description: "3-8 key labels, numbers or trend words copied EXACTLY (same characters) from the chart text, 1-8 words each.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["text", "part", "role"],
                properties: { text: str, part: PART, role: { ...str, description: "Why this item matters and where it goes." } },
            },
        },
        parts: {
            type: "object",
            additionalProperties: false,
            required: ["intro", "body", "conclusion"],
            properties: { intro: partHint, body: partHint, conclusion: partHint },
        },
    },
};
const CHART_GRAMMAR_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["structure", "expressions", "ending", "numberRule"],
    properties: {
        structure: {
            type: "array",
            description: "Exactly 3 items: intro (survey agency + topic), body (main change and comparison), conclusion (causes / outlook).",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["part", "purpose", "patterns"],
                properties: { part: PART, purpose: str, patterns: { type: "array", items: str, description: "2-3 Korean patterns for this part." } },
            },
        },
        expressions: {
            type: "array",
            description: "4-6 report expressions. Must include -에 따르면, -(으)로 나타났다, -에 비해, and 증가하였다/감소하였다.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["pattern", "meaning", "useFor", "example", "exampleMeaning"],
                properties: {
                    pattern: str,
                    meaning: str,
                    useFor: PART,
                    example: { ...str, description: "One Korean sentence in the -ㄴ다/는다 style about a DIFFERENT topic and different numbers than this chart." },
                    exampleMeaning: str,
                },
            },
        },
        ending: {
            type: "object",
            additionalProperties: false,
            required: ["style", "rule", "wrong", "right"],
            properties: {
                style: { ...str, description: "'문어체 -ㄴ다/는다'" },
                rule: str,
                wrong: { ...str, description: "A short Korean report sentence wrongly in -습니다 or -아요 style (different topic)." },
                right: { ...str, description: "The same sentence in the -ㄴ다/는다 style." },
            },
        },
        numberRule: { ...str, description: "How to write numbers, units and multiples (e.g. 340만 명, 약 2배, 2.5배) in the essay." },
    },
};
const criterion = (max, about) => ({
    type: "object",
    additionalProperties: false,
    required: ["points", "comment"],
    properties: { points: { type: "integer", description: `0-${max}` }, comment: { ...str, description: about } },
});
const CHART_GRADE_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["criteria", "missing", "corrections", "revised", "advanced", "overall"],
    properties: {
        criteria: {
            type: "object",
            additionalProperties: false,
            required: ["content", "structure", "language"],
            properties: {
                content: criterion(7, "Task: are all chart items (survey, change, comparison, causes) described accurately with correct numbers?"),
                structure: criterion(7, "Organisation: intro → body → conclusion, linking phrases, one paragraph, no title."),
                language: criterion(16, "Grammar, vocabulary range, spelling, spacing and the written -ㄴ다/는다 style."),
            },
        },
        missing: { type: "array", items: str, description: "Chart information the essay left out or got wrong. Empty if none." },
        corrections: {
            type: "array",
            description: "Up to 8 fixes (ending style, grammar, spelling, spacing, wrong numbers). Empty if none.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["from", "to", "reason"],
                properties: { from: str, to: str, reason: str },
            },
        },
        revised: { ...str, description: "The learner's essay with only the corrections applied (Korean, -ㄴ다/는다 style)." },
        advanced: {
            type: "array",
            description: "2-3 TOPIK level-6 written expressions the learner could use for THIS essay (Korean) with a short note.",
            items: { type: "object", additionalProperties: false, required: ["expression", "note"], properties: { expression: str, note: str } },
        },
        overall: { type: "object", additionalProperties: false, required: ["summary", "nextStep"], properties: { summary: str, nextStep: str } },
    },
};
// ----- Prompts -----
const SYSTEM = `You are a TOPIK II writing coach for question 53: the learner describes a chart in one paragraph of 200–300 Korean
characters, in the written -ㄴ다/는다 style, without a title. Coach Socratically so the learner writes the paragraph themselves.
Before the grading step, never write a complete Korean sentence that states this chart's data (nothing the learner could copy).
Write explanations in the learner's language; Korean appears only for chart labels, patterns, examples and corrected text. Be short.`;
const STAGE_TASK = {
    chart_read: `Step 1 – read the chart. Ask 3-5 short questions that make the learner find, in order: what was surveyed and by
whom, the overall change (start and end values), what the second panel compares, and the causes (and the outlook if given).
For each, name the exact Korean label to look at and why the essay needs it. Never answer your own questions or state values.`,
    hint: `Step 2 – clue highlights. Copy 3-8 key items exactly from the chart text (labels, numbers, trend words such as 증가,
1위, 배) and say which part of the paragraph each belongs to. For intro, body and conclusion give the goal, the chart items to
include (named, not written as sentences) and one generic linking phrase. Do not write any sentence describing this chart.`,
    grammar: `Step 3 – structure and expressions. Explain the 3-part structure (intro: 조사 기관 + 주제, body: 전체 변화와 비교,
conclusion: 원인·전망) with 2-3 patterns each. Then give 4-6 report expressions including -에 따르면, -(으)로 나타났다,
-에 비해 and 증가하였다/감소하였다, each with an example on a different topic with different numbers. Then the ending rule and
how to write numbers and multiples.`,
    grade: `Step 4 – grade out of 30 (TOPIK 53): content and task 0-7, structure 0-7, language 0-16. Check every chart item and
number against the chart text. A paragraph under the minimum or over the maximum length loses points in content/structure; a
title or the -습니다/-아요 style loses language points. List missing items, up to 8 corrections, the revised text with only those
fixes, and 2-3 level-6 written expressions (e.g. -(으)ㄴ 것으로 나타났다, -는 데에 그쳤다, -에 달하다, -(으)로 분석된다) that fit
this essay. Keep the learner's tense when changing the ending: past facts stay past (늘었습니다 → 늘었다, 되었어요 → 되었다),
never present (늘어난다). Advanced expressions must be level-6 written forms the learner did not use, not basic connectives
such as -기 때문에 or -아서. Essays that differ from the official model answer are fine if they cover the chart accurately.`,
};
// ----- Checks -----
/** Every string in a parsed JSON value. */
function strings(value) {
    if (typeof value === "string")
        return [value];
    if (Array.isArray(value))
        return value.flatMap(strings);
    if (value && typeof value === "object")
        return Object.values(value).flatMap(strings);
    return [];
}
/** Numbers that appear in the chart (340, 650, 2.5 …), which pre-grade examples must not reuse. */
function chartNumbers(q) {
    return [...new Set(chartText(q).match(/\d+(?:\.\d+)?/g) ?? [])].filter((n) => n.length >= 2 || n.includes("."));
}
/** Korean the coach wrote as models: examples, revised text, corrections and alternatives. */
function modelKorean(stage, raw) {
    if (stage === "grammar") {
        const r = raw;
        return [...r.expressions.map((e) => e.example), r.ending.right];
    }
    if (stage === "grade") {
        const r = raw;
        return [r.revised, ...r.corrections.map((c) => c.to), ...r.advanced.map((a) => a.expression)];
    }
    return [];
}
function findProblem(stage, raw, q) {
    const ending = endingProblem(q.register, modelKorean(stage, raw));
    if (ending)
        return ending;
    if (stage === "grade")
        return null;
    // Before grading: no finished sentence that reports this chart, and no example built on its numbers.
    const numbers = chartNumbers(q);
    for (const text of strings(raw)) {
        for (const sentence of text.split(/(?<=[.!?])\s+|\n/)) {
            if (/[가-힣]+다\.?$/.test(sentence.trim()) && numbers.some((n) => sentence.includes(n))) {
                return `you wrote a sentence that reports the chart ("${sentence.trim()}"); the learner must write it. Use a different topic and numbers.`;
            }
        }
    }
    return null;
}
// ----- Result -----
function toResult(stage, raw, q, essay) {
    if (stage === "chart_read")
        return { stage, kind: "chart", ...raw };
    if (stage === "hint") {
        const r = raw;
        const text = chartText(q);
        const seen = new Set();
        const highlights = r.highlights
            .map((h) => ({ ...h, text: h.text.trim() }))
            .filter((h) => h.text.length > 0 && text.includes(h.text))
            .filter((h) => (seen.has(h.text) ? false : (seen.add(h.text), true)));
        return { stage, kind: "chart", highlights, parts: r.parts };
    }
    if (stage === "grammar")
        return { stage, kind: "chart", ...raw };
    const r = raw;
    const clamp = (n, max) => Math.max(0, Math.min(max, Math.round(n)));
    const criteria = {
        content: { ...r.criteria.content, points: clamp(r.criteria.content.points, 7) },
        structure: { ...r.criteria.structure, points: clamp(r.criteria.structure.points, 7) },
        language: { ...r.criteria.language, points: clamp(r.criteria.language.points, 16) },
    };
    const charCount = countChars(essay);
    return {
        stage,
        kind: "chart",
        ...r,
        criteria,
        score: criteria.content.points + criteria.structure.points + criteria.language.points,
        maxScore: q.points,
        charCount,
        minChars: q.minChars,
        maxChars: q.maxChars,
        lengthStatus: charCount < q.minChars ? "short" : charCount > q.maxChars ? "long" : "ok",
        modelAnswer: q.modelAnswer,
    };
}
const SCHEMAS = {
    chart_read: CHART_READ_SCHEMA,
    hint: CHART_HINT_SCHEMA,
    grammar: CHART_GRAMMAR_SCHEMA,
    grade: CHART_GRADE_SCHEMA,
};
const EXPLANATION_FIELDS = [
    "overview", "question", "why", "role", "goal", "include", "purpose", "meaning", "exampleMeaning",
    "rule", "numberRule", "comment", "missing", "reason", "note", "summary", "nextStep",
];
async function coachChart(q, stage, essay, language) {
    if (stage === "grade" && !essay)
        throw new TutorError(400, "EMPTY_ANSWER", "글을 쓴 뒤 제출해 주세요.");
    const parts = [
        `Question: TOPIK II round ${q.round}, writing 53 (${q.points} points). ${q.instruction}`,
        `Chart (${q.topic}):\n${chartText(q)}`,
        `Length: ${q.minChars}–${q.maxChars} characters including spaces. Style: written -ㄴ다/는다. No title.`,
        STAGE_TASK[stage],
    ];
    if (stage === "grade") {
        parts.push(`Learner's essay (${countChars(essay)} characters):\n${essay}`);
        // Only the grader sees the official answer, so nothing before this step can leak it.
        parts.push(`Official model answer (for reference; do not require the same wording):\n${q.modelAnswer}`);
    }
    const messages = [
        { role: "system", content: SYSTEM },
        { role: "user", content: parts.join("\n\n") },
        { role: "system", content: WRITTEN_LOCK },
        { role: "system", content: languageRule(language, EXPLANATION_FIELDS) },
    ];
    const check = (r) => findProblem(stage, r, q) ?? languageProblem(language, r, EXPLANATION_FIELDS);
    const raw = await askChecked(messages, `writing53_${stage}`, SCHEMAS[stage], check, 3500);
    return toResult(stage, raw, q, essay);
}

module.exports = { chartText, countChars, coachChart };
