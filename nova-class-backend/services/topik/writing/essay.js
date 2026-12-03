// 쓰기 클리닉 54번: an opinion essay of 600–700 characters in the written -ㄴ다/는다 style, built so a first-time writer
// is never stuck. Three coach steps and a check:
//   questions   – what the prompt asks (its three tasks), guiding questions and a stance to choose;
//   ideas       – turns the learner's own keyword memos into a paragraph plan (intro / body / conclusion);
//   expressions – level-6 replacements for plain words (그래서, 때문에, 좋다 …), from the learner's essay when there is one;
//   feedback    – 50-point check (content 12, structure 12, language 26), length, style consistency, polish, model answer.
// The official model answer reaches the model only at the feedback step, and before it the coach writes no essay sentences.
const { TutorError } = require("./coachAi");
const { endingProblem, languageProblem, languageRule, askChecked, WRITTEN_LOCK } = require("./common");
/** TOPIK counts every character, spaces included; line breaks are not characters. */
function countChars(text) {
    return [...text.replace(/\r?\n/g, "")].length;
}
/** Every polite ending (-습니다, -아요/어요 …) in the essay, in order; question 54 must use -ㄴ다/는다 throughout. */
function politeEndings(text) {
    return text.split(/[\s,.!?()'"’”·/\[\]~]+/).filter((w) => /[가-힣](?:니다|[아어여해]요|예요|에요|세요|죠)$/.test(w));
}
// ----- JSON schemas (strict) -----
const str = { type: "string" };
const strs = { type: "array", items: str };
const PART = { type: "string", enum: ["intro", "body", "conclusion"] };
const QUESTIONS_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["issue", "tasks", "stance"],
    properties: {
        issue: { ...str, description: "In one or two sentences: what the essay must argue, and the three things it has to cover." },
        tasks: {
            type: "array",
            description: "One item per task in the prompt, in order.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["task", "kind", "part", "question", "prompts"],
                properties: {
                    task: { ...str, description: "The task sentence copied exactly from the prompt (Korean)." },
                    kind: { type: "string", enum: ["status", "cause", "advantage", "problem", "solution", "outlook"] },
                    part: PART,
                    question: { ...str, description: "A simple question that helps the learner answer this task in their own words." },
                    prompts: { ...strs, description: "2-3 small thinking prompts (who? where? an example from daily life?). No answers." },
                },
            },
        },
        stance: {
            type: "object",
            additionalProperties: false,
            required: ["question", "options"],
            properties: {
                question: { ...str, description: "A question that makes the learner choose their own position." },
                options: { ...strs, description: "2-3 short possible positions, described not written as Korean essay sentences." },
            },
        },
    },
};
const IDEAS_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["plan", "chain", "missing", "nextStep"],
    properties: {
        plan: {
            type: "array",
            description: "Exactly 3 items: intro, body, conclusion, built from the learner's memo.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["part", "goal", "ideas", "keywords", "starter"],
                properties: {
                    part: PART,
                    goal: { ...str, description: "What this paragraph must do for this prompt." },
                    ideas: { ...strs, description: "2-4 ideas for this paragraph, starting from the learner's own memo words, explained simply." },
                    keywords: { ...strs, description: "3-5 Korean keywords or short noun phrases (not sentences) the learner can use here." },
                    starter: {
                        ...str,
                        description: "A generic Korean opening phrase that the learner continues (e.g. '이러한 문제를 해결하기 위해서는', '최근 우리 사회에서는'). It must end with a particle or connective such as -는, -에서, -기 위해서는, -면서, never with 다.",
                    },
                },
            },
        },
        chain: {
            type: "object",
            additionalProperties: false,
            required: ["why", "effect", "solution"],
            description: "The learner's ideas linked as why → effect → solution, one short line each in the learner's language.",
            properties: { why: str, effect: str, solution: str },
        },
        missing: { ...strs, description: "Tasks of the prompt the memo does not cover yet, as questions to think about. Empty if none." },
        nextStep: { ...str, description: "One concrete thing to do next (e.g. turn the body keywords into two short sentences)." },
    },
};
const EXPRESSIONS_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["swaps", "words", "ending"],
    properties: {
        swaps: {
            type: "array",
            description: "5-8 plain → level-6 replacements. When the learner's essay is given, take the plain words from it first.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["plain", "advanced", "meaning", "example", "exampleMeaning", "fromEssay"],
                properties: {
                    plain: { ...str, description: "The plain Korean expression (copied exactly from the essay when fromEssay is true)." },
                    advanced: { ...str, description: "The level-6 written expression or pattern (Korean)." },
                    meaning: { ...str, description: "What the advanced form means and when to use it." },
                    example: { ...str, description: "One Korean -ㄴ다/는다 sentence on a DIFFERENT topic than this prompt." },
                    exampleMeaning: str,
                    fromEssay: { type: "boolean" },
                },
            },
        },
        words: {
            type: "array",
            description: "4-6 level-6 words that fit this topic (e.g. 대두되다, 실효성, 심화되다, 기여하다).",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["word", "meaning", "collocation"],
                properties: {
                    word: str,
                    meaning: str,
                    collocation: { ...str, description: "A short Korean phrase showing how it is used (not a full sentence about this prompt)." },
                },
            },
        },
        ending: {
            type: "object",
            additionalProperties: false,
            required: ["rule", "wrong", "right"],
            properties: {
                rule: str,
                wrong: { ...str, description: "A short Korean sentence wrongly in -습니다 or -아요 style (different topic)." },
                right: { ...str, description: "The same sentence in the -ㄴ다/는다 style." },
            },
        },
    },
};
const criterion = (max, about) => ({
    type: "object",
    additionalProperties: false,
    required: ["points", "comment"],
    properties: { points: { type: "integer", description: `0-${max}` }, comment: { ...str, description: about } },
});
const FEEDBACK_SCHEMA = {
    type: "object",
    additionalProperties: false,
    required: ["criteria", "tasks", "style", "corrections", "polish", "advanced", "overall"],
    properties: {
        criteria: {
            type: "object",
            additionalProperties: false,
            required: ["content", "structure", "language"],
            properties: {
                content: criterion(12, "Task: are all three tasks answered with relevant, rich content and a clear opinion?"),
                structure: criterion(12, "Organisation: intro → body → conclusion paragraphs, logical links, connectives, paragraph breaks."),
                language: criterion(26, "Grammar and vocabulary range at level 5-6, spelling, spacing and the written -ㄴ다/는다 style."),
            },
        },
        tasks: {
            type: "array",
            description: "One item per task of the prompt, in order.",
            items: {
                type: "object",
                additionalProperties: false,
                required: ["task", "covered", "comment"],
                properties: { task: str, covered: { type: "string", enum: ["yes", "partly", "no"] }, comment: str },
            },
        },
        style: {
            type: "object",
            additionalProperties: false,
            required: ["consistent", "comment"],
            properties: { consistent: { type: "boolean" }, comment: { ...str, description: "About the -ㄴ다/는다 written style across the essay." } },
        },
        corrections: {
            type: "array",
            description: "Up to 10 fixes of errors (grammar, spelling, spacing, -습니다/-아요 endings). Empty if none.",
            items: { type: "object", additionalProperties: false, required: ["from", "to", "reason"], properties: { from: str, to: str, reason: str } },
        },
        polish: {
            type: "array",
            description: "2-4 sentences of the essay rewritten at level 6 (from = learner's sentence, to = better version).",
            items: { type: "object", additionalProperties: false, required: ["from", "to", "note"], properties: { from: str, to: str, note: str } },
        },
        advanced: {
            type: "array",
            description: "3-5 level-6 expressions the learner did not use that would fit this essay.",
            items: { type: "object", additionalProperties: false, required: ["expression", "note"], properties: { expression: str, note: str } },
        },
        overall: { type: "object", additionalProperties: false, required: ["summary", "nextStep"], properties: { summary: str, nextStep: str } },
    },
};
// ----- Prompts -----
const SYSTEM = `You are a TOPIK II writing coach for question 54: an opinion essay of 600–700 Korean characters in the written
-ㄴ다/는다 style, usually three paragraphs (intro, body, conclusion) answering the three tasks of the prompt. Many learners
have never written an essay, so be warm, simple and concrete. Coach Socratically: before the feedback step never write
Korean essay sentences about this prompt that the learner could copy; give questions, keywords, short phrases and examples
on other topics instead. Write explanations in the learner's language. Be short.`;
const STAGE_TASK = {
    questions: `Step 1 – questions. Explain in simple words what the prompt asks. For each of its tasks (copy the task
sentence exactly), say which paragraph it belongs to, ask one easy guiding question and give 2-3 small thinking prompts
(who? an example from daily life? what changes?). Then ask the learner to pick a position and offer 2-3 possible positions.`,
    ideas: `Step 2 – ideas. The learner wrote keyword memos (below). Build a paragraph plan from THEIR words: for intro, body and
conclusion give the goal, 2-4 ideas that start from the memo (expand them, keep them easy), 3-5 Korean keywords and a generic
opening phrase. Link their ideas as why → effect → solution. List tasks their memo does not cover yet, as questions. Do not
write essay sentences; keywords and short phrases only.`,
    expressions: `Step 3 – level-6 expressions. Give 5-8 swaps from plain to advanced written Korean (e.g. 그래서 → 이에 따라,
때문에 → -(으)로 인해, 좋다 → 긍정적인 영향을 미치다, -고 → -는 데 그치지 않고, 계기 → -을/를 계기로, 방법 → -ㅁ/음으로써).
If the learner's essay is given, take the plain expressions from it first (copy them exactly, fromEssay=true), and put
plain connectives and grammar first (그래서, 그리고, 하지만, 때문에, -아서/어서, -고, -지만, 많다, 좋다/나쁘다) before single
words. At least two swaps must be grammar patterns such as -는 데 그치지 않고, -을/를 계기로, -ㅁ/음으로써, -(으)로 인해. Then 4-6
level-6 words that suit this topic (e.g. 대두되다, 실효성, 심화되다, 기여하다) and the -ㄴ다/는다 ending rule. Examples must be on
other topics.`,
    feedback: `Step 4 – check the essay out of 50 (TOPIK 54): content 0-12, structure 0-12, language 0-26. Judge each task of
the prompt (yes/partly/no). An essay under the minimum or over the maximum length loses points; the -습니다/-아요 style or a
copied prompt loses language points. Say whether the -ㄴ다/는다 style is consistent. List up to 10 corrections, rewrite 2-4 of
the learner's sentences at level 6 (keep their meaning and tense), and suggest 3-5 level-6 expressions they did not use.
Essays that differ from the official model answer are fine.`,
};
const EXPLANATION_FIELDS = {
    questions: ["issue", "question", "prompts", "options"],
    ideas: ["goal", "ideas", "why", "effect", "solution", "missing", "nextStep"],
    expressions: ["meaning", "exampleMeaning", "rule"],
    feedback: ["comment", "reason", "note", "summary", "nextStep"],
};
// ----- Checks -----
/** Korean the coach wrote as a model of the written style. */
function modelKorean(stage, raw) {
    if (stage === "expressions") {
        const r = raw;
        return [...r.swaps.map((s) => s.example), r.ending.right];
    }
    if (stage === "feedback") {
        const r = raw;
        return [...r.corrections.map((c) => c.to), ...r.polish.map((p) => p.to)];
    }
    return [];
}
const ENDS_IN_DA = /[가-힣]다[.]?$/;
const isSentence = (t) => ENDS_IN_DA.test(t.trim());
/** Before feedback, Korean that ends in 다 is essay text the learner could copy: starters must stay open phrases, and
 *  keywords or stance options must not be long finished sentences. */
function essaySentence(stage, raw) {
    if (stage !== "questions" && stage !== "ideas")
        return null;
    const r = raw;
    if (stage === "ideas") {
        const plan = r.plan;
        const starter = plan.map((p) => p.starter).find(isSentence);
        if (starter)
            return starter;
        return plan.flatMap((p) => p.keywords).find((k) => (k.match(/[가-힣]/g) ?? []).length >= 12 && isSentence(k)) ?? null;
    }
    const options = r.stance.options;
    return options.find((o) => (o.match(/[가-힣]/g) ?? []).length >= 12 && isSentence(o)) ?? null;
}
const PLAIN_CONNECTIVES = ["그래서", "때문에", "그리고", "하지만"];
const GRAMMAR_PATTERN = /는 데 그치지 않고|을\/?를 계기로|계기로|[ㅁ음]으로써|으로써|로써|(?:으)?로 인해|로 인하여|에 따라|뿐만 아니라|-[가-힣]/;
/** The expressions step must address the essay's plain connectives and include real grammar patterns, not only words. */
function swapProblem(raw, essay) {
    const swaps = raw.swaps;
    const used = PLAIN_CONNECTIVES.filter((w) => essay.includes(w));
    if (used.length && !swaps.some((s) => used.some((w) => s.plain.includes(w)))) {
        return `the essay uses ${used.join(", ")} but no swap replaces them; start with those connectives.`;
    }
    if (swaps.filter((s) => GRAMMAR_PATTERN.test(s.advanced)).length < 2) {
        return "give at least two swaps whose advanced form is a grammar pattern (e.g. -는 데 그치지 않고, -을/를 계기로, -ㅁ/음으로써, -(으)로 인해).";
    }
    return null;
}
function findProblem(stage, raw, q, language, essay) {
    const ending = endingProblem(q.register, modelKorean(stage, raw));
    if (ending)
        return ending;
    if (stage === "expressions") {
        const swap = swapProblem(raw, essay);
        if (swap)
            return swap;
    }
    const sentence = essaySentence(stage, raw);
    if (sentence)
        return `you wrote an essay sentence ("${sentence}"); give keywords or a short phrase so the learner writes it.`;
    return languageProblem(language, raw, EXPLANATION_FIELDS[stage]);
}
// ----- Result -----
function toResult(stage, raw, q, essay) {
    if (stage === "ideas") {
        // If the retry still wrote a finished sentence as a starter, leave the starter out rather than hand over essay text.
        const r = raw;
        return { stage, kind: "essay", ...r, plan: r.plan.map((p) => ({ ...p, starter: isSentence(p.starter) ? "" : p.starter })) };
    }
    if (stage !== "feedback")
        return { stage, kind: "essay", ...raw };
    const r = raw;
    const clamp = (n, max) => Math.max(0, Math.min(max, Math.round(n)));
    const criteria = {
        content: { ...r.criteria.content, points: clamp(r.criteria.content.points, 12) },
        structure: { ...r.criteria.structure, points: clamp(r.criteria.structure.points, 12) },
        language: { ...r.criteria.language, points: clamp(r.criteria.language.points, 26) },
    };
    const charCount = countChars(essay);
    return {
        stage,
        kind: "essay",
        ...r,
        criteria,
        score: criteria.content.points + criteria.structure.points + criteria.language.points,
        maxScore: q.points,
        charCount,
        minChars: q.minChars,
        maxChars: q.maxChars,
        lengthStatus: charCount < q.minChars ? "short" : charCount > q.maxChars ? "long" : "ok",
        paragraphs: essay.split(/\n+/).filter((p) => p.trim()).length,
        politeEndings: politeEndings(essay),
        modelAnswer: q.modelAnswer,
    };
}
const SCHEMAS = {
    questions: QUESTIONS_SCHEMA,
    ideas: IDEAS_SCHEMA,
    expressions: EXPRESSIONS_SCHEMA,
    feedback: FEEDBACK_SCHEMA,
};
async function coachEssay(q, stage, input, language) {
    const { essay, notes } = input;
    if (stage === "feedback" && !essay)
        throw new TutorError(400, "EMPTY_ANSWER", "글을 쓴 뒤 제출해 주세요.");
    if (stage === "ideas" && !notes)
        throw new TutorError(400, "EMPTY_NOTES", "키워드나 짧은 메모를 먼저 적어 주세요.");
    const parts = [
        `Question: TOPIK II round ${q.round}, writing 54 (${q.points} points). ${q.instruction}`,
        `Prompt (${q.topic}):\n${q.passage}\nTasks:\n${q.tasks.map((t, i) => `${i + 1}. ${t}`).join("\n")}`,
        `Length: ${q.minChars}–${q.maxChars} characters including spaces. Style: written -ㄴ다/는다. No title.`,
        STAGE_TASK[stage],
    ];
    if (notes && stage !== "feedback")
        parts.push(`Learner's memo:\n${notes}`);
    if (essay && stage !== "questions" && stage !== "ideas")
        parts.push(`Learner's essay (${countChars(essay)} characters):\n${essay}`);
    if (stage === "feedback") {
        const polite = politeEndings(essay);
        if (polite.length)
            parts.push(`Polite endings found by the checker (style breaks): ${polite.join(", ")}`);
        // Only the feedback step sees the official answer, so nothing before it can leak it.
        parts.push(`Official model answer (for reference; do not require the same wording):\n${q.modelAnswer}`);
    }
    const messages = [
        { role: "system", content: SYSTEM },
        { role: "user", content: parts.join("\n\n") },
        { role: "system", content: WRITTEN_LOCK },
        { role: "system", content: languageRule(language, EXPLANATION_FIELDS[stage]) },
    ];
    const raw = await askChecked(messages, `writing54_${stage}`, SCHEMAS[stage], (r) => findProblem(stage, r, q, language, essay), stage === "feedback" ? 5000 : 3500);
    return toResult(stage, raw, q, essay);
}

module.exports = { countChars, politeEndings, coachEssay };
