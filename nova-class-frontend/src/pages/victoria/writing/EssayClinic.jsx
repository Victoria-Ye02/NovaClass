// 쓰기 클리닉 54번 (600–700자 논술문). Top: the prompt with an idea memo pad beside the 원고지 builder; bottom: the coach
// steps 질문 → 아이디어 → 고급 표현 → 글 점검, full width. Built for learners who have never written an essay: think with
// keywords first, link them why → effect → solution, write in easy words, then polish. The model answer only comes with 점검.
import { BookOpen, ClipboardCheck, HelpCircle, Lightbulb, NotebookPen, RotateCcw, Send, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { cn } from "./cn";
import { Wongoji } from "./Wongoji";
import { countChars } from "./wongojiLayout";
import { requestCoach } from "./writingApi";
import { Card, ErrorBox, LanguagePicker, Loading, StageStrip } from "./writingUi";
import { scrollToCard } from "./writingLanguage";
import { EMPTY_ESSAY } from "./writingDefaults";
const STAGES = ["questions", "ideas", "expressions", "feedback"];
const PARTS = ["intro", "body", "conclusion"];
// One colour per part of the essay (writingClinic.css).
const PART_TINT = { intro: "wc-tone-intro", body: "wc-tone-body", conclusion: "wc-tone-conclusion" };
/** Polite endings (-습니다, -아요/어요 …) in the essay: 54 must stay in the written -ㄴ다/는다 style. Same rule as the API. */
function politeEndings(text) {
    return text.split(/[\s,.!?()'"’”·/[\]~]+/).filter((w) => /[가-힣](?:니다|[아어여해]요|예요|에요|세요|죠)$/.test(w));
}
const TEXT = {
    ko: {
        coach: "AI 코치",
        explainIn: "설명 언어",
        intro: "600~700자, 문어체 '-ㄴ다/는다'로 써요. 보통 도입·전개·결론 세 문단으로 쓰고, 문제 글을 그대로 옮겨 쓰면 안 돼요.",
        tasksTitle: "글에서 꼭 답할 질문",
        memoTitle: "아이디어 메모",
        memoHelp: "긴 문장 말고 키워드나 짧은 메모만 적어 보세요. 한국어가 어려우면 아는 말로 먼저 적어도 돼요.",
        memoLabels: ["① 왜? 지금 어떤가? (현황·원인)", "② 어떤 영향·문제가 있을까?", "③ 어떻게 해결할까? (대안·전망)"],
        memoPlaceholder: "예: 키오스크, 노인, 어려움 …",
        tipsTitle: "처음 쓰는 사람을 위한 3단계",
        tips: [
            "긴 문장보다 키워드·짧은 메모를 먼저 적어요.",
            "\"왜?(원인) → 어떤 영향이 있을까?(결과·문제) → 어떻게 해결할까?(대안)\" 순서로 생각을 이어요.",
            "처음엔 쉬운 말로 초안을 쓰고, [고급 표현]과 [글 점검]으로 나중에 다듬어요.",
        ],
        parts: { intro: "도입", body: "전개", conclusion: "결론" },
        stages: {
            questions: { title: "질문", desc: "무엇을 묻는지, 내 입장은 무엇인지 질문으로 정리해요.", run: "질문 받기", again: "다시 받기" },
            ideas: { title: "아이디어 만들기", desc: "내 메모로 문단별 아이디어 계획을 만들어요.", run: "메모로 계획 만들기", again: "다시 만들기" },
            expressions: { title: "고급 표현", desc: "쉬운 표현을 6급 논술 표현으로 바꿔요.", run: "표현 보기", again: "다시 보기" },
            feedback: { title: "글 점검", desc: "분량·문어체·문장 다듬기와 50점 기준 점검.", run: "제출하고 점검", again: "다시 점검" },
        },
        needMemo: "메모를 한 칸 이상 적으면 계획을 만들 수 있어요.",
        needEssay: "원고지에 글을 쓴 뒤 점검할 수 있어요.",
        next: "추천",
        done: "완료",
        paragraphs: (n) => `문단 ${n}개`,
        styleOk: "문어체 OK",
        styleBad: (n) => `'-습니다/-요' ${n}곳`,
        issue: "이 문제가 묻는 것",
        prompts: "생각해 볼 것",
        stance: "내 입장 정하기",
        chain: { why: "왜? (원인)", effect: "어떤 영향? (결과·문제)", solution: "어떻게? (해결)" },
        keywords: "쓸 수 있는 키워드",
        starter: "시작 표현",
        missing: "아직 빠진 내용",
        nextStep: "다음에 할 일",
        swaps: "쉬운 표현 → 6급 표현",
        fromEssay: "내 글에서",
        words: "주제에 맞는 6급 어휘",
        endingTitle: "어미 규칙",
        wrong: "틀린 예",
        right: "맞는 예",
        criteria: { content: "내용 및 과제 수행", structure: "글의 전개 구조", language: "언어 사용" },
        length: "글자 수",
        lengthStatus: { short: "부족", ok: "적정", long: "초과" },
        covered: { yes: "답함", partly: "일부", no: "빠짐" },
        taskCheck: "질문별 답변 확인",
        style: "문어체 일관성",
        corrections: "고칠 곳",
        noCorrections: "고칠 곳이 없어요.",
        polish: "문장 다듬기 (6급)",
        advanced: "더 써 볼 6급 표현",
        model: "공식 모범답안",
        restart: "처음부터 다시",
        loading: "AI 코치가 살펴보고 있어요…",
        retry: "다시 시도",
        wongoji: {
            label: "답안 쓰기",
            placeholder: "메모를 보며 쉬운 말로 먼저 써 보세요. 문단을 바꿀 때는 Enter를 누르세요.",
            tap: "원고지 칸을 눌러 바로 쓰세요. Enter로 문단을 바꾸면 새 문단의 첫 칸이 자동으로 비워져요.",
            write: "일반 입력",
            sheet: "원고지에 쓰기",
            count: "현재 글자 수",
            status: { empty: "시작 전", short: "부족", ok: "적정", long: "초과" },
            rulesTitle: "원고지 쓰기 규칙",
            rules: [
                "문단마다 첫 칸은 비우고 둘째 칸부터 써요(들여쓰기). 보통 도입·전개·결론 세 문단이에요.",
                "한 칸에 한 글자, 띄어쓰기도 한 칸이에요. 줄 첫 칸에서는 띄어 쓰지 않아요.",
                "숫자와 영어 소문자는 한 칸에 두 자씩 써요.",
                "마침표·쉼표도 한 칸을 써요. 줄 끝에 오면 마지막 글자와 같은 칸에 써요.",
                "글자 수는 띄어쓰기를 포함해서 세요 (600~700자).",
            ],
        },
    },
    en: {
        coach: "AI coach",
        explainIn: "Explain in",
        intro: "Write 600–700 characters in the written '-ㄴ다/는다' style, usually three paragraphs (intro, body, conclusion). Do not copy the prompt.",
        tasksTitle: "Questions your essay must answer",
        memoTitle: "Idea memo",
        memoHelp: "Write keywords or short notes, not long sentences. If Korean is hard, start with words you know.",
        memoLabels: ["① Why? How is it now? (status, causes)", "② What effects or problems?", "③ How to solve it? (solutions, outlook)"],
        memoPlaceholder: "e.g. kiosk, elderly, difficult …",
        tipsTitle: "3 steps for first-time writers",
        tips: [
            "Write keywords and short notes before long sentences.",
            "Link your thoughts: \"Why? (cause) → What effect? (result, problem) → How to fix it? (solution)\".",
            "Draft in easy words first; polish later with [Expressions] and [Check].",
        ],
        parts: { intro: "Intro", body: "Body", conclusion: "Conclusion" },
        stages: {
            questions: { title: "Questions", desc: "What the prompt asks, and your own position.", run: "Get questions", again: "Ask again" },
            ideas: { title: "Build ideas", desc: "Turn your memo into a paragraph plan.", run: "Plan from memo", again: "Plan again" },
            expressions: { title: "Expressions", desc: "Swap plain words for level-6 essay expressions.", run: "Show expressions", again: "Show again" },
            feedback: { title: "Check", desc: "Length, written style, polishing and a 50-point check.", run: "Submit & check", again: "Check again" },
        },
        needMemo: "Fill in at least one memo to build a plan.",
        needEssay: "Write your essay first, then you can check it.",
        next: "Next",
        done: "Done",
        paragraphs: (n) => `${n} paragraph${n === 1 ? "" : "s"}`,
        styleOk: "Written style OK",
        styleBad: (n) => `${n} '-습니다/-요' ending${n === 1 ? "" : "s"}`,
        issue: "What the prompt asks",
        prompts: "Think about",
        stance: "Choose your position",
        chain: { why: "Why? (cause)", effect: "What effect? (result, problem)", solution: "How? (solution)" },
        keywords: "Keywords you can use",
        starter: "Opening phrase",
        missing: "Still missing",
        nextStep: "Next step",
        swaps: "Plain → level-6",
        fromEssay: "from your essay",
        words: "Level-6 words for this topic",
        endingTitle: "Ending rule",
        wrong: "Wrong",
        right: "Right",
        criteria: { content: "Content & task", structure: "Organisation", language: "Language use" },
        length: "Length",
        lengthStatus: { short: "too short", ok: "in range", long: "too long" },
        covered: { yes: "answered", partly: "partly", no: "missing" },
        taskCheck: "Each question answered?",
        style: "Written style",
        corrections: "Fixes",
        noCorrections: "Nothing to fix.",
        polish: "Polished sentences (level 6)",
        advanced: "More level-6 expressions to try",
        model: "Official model answer",
        restart: "Start over",
        loading: "The AI coach is looking…",
        retry: "Try again",
        wongoji: {
            label: "Your answer",
            placeholder: "Look at your memo and write in easy words first. Press Enter for a new paragraph.",
            tap: "Tap a cell and write on the sheet. Press Enter for a new paragraph; its first cell is left empty for you.",
            write: "Plain text",
            sheet: "Write on the sheet",
            count: "Characters",
            status: { empty: "not started", short: "too short", ok: "in range", long: "too long" },
            rulesTitle: "Answer-sheet rules",
            rules: [
                "Leave the first cell of every paragraph empty (indent). Usually three paragraphs: intro, body, conclusion.",
                "One character per cell; a space takes a cell too. No space in the first cell of a line.",
                "Digits and lowercase letters go two per cell.",
                "Full stops and commas take a cell; at the end of a line they share the last cell.",
                "The count includes spaces (600–700).",
            ],
        },
    },
    my: {
        coach: "AI နည်းပြ",
        explainIn: "ရှင်းပြမယ့်ဘာသာ",
        intro: "စာလုံး ၆၀၀~၇၀၀ ကို '-ㄴ다/는다' စာရေးဟန်နဲ့ ရေးရမယ်။ များသောအားဖြင့် အစ·အလယ်·အဆုံး စာပိုဒ် ၃ ပိုဒ်ပါ။ မေးခွန်းစာကို ကူးမရေးရပါဘူးနော်။",
        tasksTitle: "စာထဲမှာ မဖြစ်မနေ ဖြေရမယ့် မေးခွန်း",
        memoTitle: "အိုင်ဒီယာ မှတ်စု",
        memoHelp: "ဝါကျရှည်တွေ မရေးပါနဲ့။ keyword ဒါမှမဟုတ် မှတ်စုတိုလေးတွေပဲ ရေးပါ။ ကိုရီးယားလို ခက်ရင် သိတဲ့စကားနဲ့ အရင်ရေးလို့ရပါတယ်။",
        memoLabels: ["① ဘာကြောင့်လဲ? အခု ဘယ်လိုလဲ? (အခြေအနေ·အကြောင်းရင်း)", "② ဘယ်လို အကျိုးဆက်·ပြဿနာ ရှိမလဲ?", "③ ဘယ်လို ဖြေရှင်းမလဲ? (နည်းလမ်း·အနာဂတ်)"],
        memoPlaceholder: "ဥပမာ 키오스크, 노인, 어려움 …",
        tipsTitle: "ပထမဆုံး ရေးမယ့်သူအတွက် အဆင့် ၃ ဆင့်",
        tips: [
            "ဝါကျရှည်ထက် keyword·မှတ်စုတိုကို အရင်ရေးပါ။",
            "\"ဘာကြောင့်လဲ?(အကြောင်းရင်း) → ဘာဖြစ်လာမလဲ?(အကျိုးဆက်·ပြဿနာ) → ဘယ်လိုဖြေရှင်းမလဲ?(နည်းလမ်း)\" ဆိုပြီး အတွေးကို ဆက်ပါ။",
            "အစမှာ လွယ်တဲ့စကားနဲ့ မူကြမ်းရေးပါ။ ပြီးမှ [고급 표현] နဲ့ [글 점검] နဲ့ ချောအောင် ပြင်ပါ။",
        ],
        parts: { intro: "အစပိုင်း", body: "အလယ်ပိုင်း", conclusion: "အဆုံးပိုင်း" },
        stages: {
            questions: { title: "မေးခွန်း", desc: "ဘာကို မေးနေလဲ၊ ကိုယ့်အမြင်က ဘာလဲ မေးခွန်းနဲ့ စဉ်းစားမယ်။", run: "မေးခွန်းယူမယ်", again: "ထပ်ယူမယ်" },
            ideas: { title: "အိုင်ဒီယာ", desc: "ကိုယ့်မှတ်စုနဲ့ စာပိုဒ်အလိုက် အစီအစဉ် လုပ်မယ်။", run: "မှတ်စုနဲ့ အစီအစဉ်လုပ်မယ်", again: "ထပ်လုပ်မယ်" },
            expressions: { title: "အဆင့်မြင့် အသုံး", desc: "လွယ်တဲ့ အသုံးကို အဆင့် ၆ အသုံးအနှုန်းနဲ့ လဲမယ်။", run: "အသုံးအနှုန်းကြည့်", again: "ထပ်ကြည့်" },
            feedback: { title: "စာစစ်", desc: "စာလုံးရေ·စာရေးဟန်·ဝါကျပြင်ခြင်း၊ ၅၀ မှတ်နဲ့ စစ်မယ်။", run: "တင်ပြီး စစ်မယ်", again: "ထပ်စစ်မယ်" },
        },
        needMemo: "မှတ်စု တစ်ကွက်လောက် ရေးပြီးရင် အစီအစဉ် လုပ်လို့ရပါပြီ။",
        needEssay: "အရင် စာရေးပြီးမှ စစ်လို့ရပါမယ်။",
        next: "နောက်တစ်ဆင့်",
        done: "ပြီးပြီ",
        paragraphs: (n) => `စာပိုဒ် ${n} ပိုဒ်`,
        styleOk: "စာရေးဟန် OK",
        styleBad: (n) => `'-습니다/-요' ${n} နေရာ`,
        issue: "ဒီမေးခွန်းက ဘာမေးနေလဲ",
        prompts: "စဉ်းစားကြည့်ရန်",
        stance: "ကိုယ့်အမြင် ရွေးပါ",
        chain: { why: "ဘာကြောင့်? (အကြောင်းရင်း)", effect: "ဘာဖြစ်လာမလဲ? (အကျိုးဆက်)", solution: "ဘယ်လို? (ဖြေရှင်းနည်း)" },
        keywords: "သုံးလို့ရတဲ့ keyword",
        starter: "စဖို့ အသုံးအနှုန်း",
        missing: "မပါသေးတာ",
        nextStep: "နောက်ထပ် လုပ်ရမှာ",
        swaps: "လွယ်တဲ့အသုံး → အဆင့် ၆",
        fromEssay: "ကိုယ့်စာထဲက",
        words: "ဒီခေါင်းစဉ်အတွက် အဆင့် ၆ ဝေါဟာရ",
        endingTitle: "အဆုံးသတ် စည်းမျဉ်း",
        wrong: "မှားတဲ့ပုံစံ",
        right: "မှန်တဲ့ပုံစံ",
        criteria: { content: "အကြောင်းအရာ", structure: "စာဖွဲ့စည်းပုံ", language: "ဘာသာစကားသုံးပုံ" },
        length: "စာလုံးရေ",
        lengthStatus: { short: "နည်းနေတယ်", ok: "သင့်တော်တယ်", long: "များနေတယ်" },
        covered: { yes: "ဖြေပြီး", partly: "တစ်ဝက်", no: "မပါ" },
        taskCheck: "မေးခွန်းတစ်ခုချင်း ဖြေထားလား",
        style: "စာရေးဟန် တစ်သမတ်တည်းလား",
        corrections: "ပြင်ရမယ့်နေရာ",
        noCorrections: "ပြင်စရာ မရှိပါဘူး။",
        polish: "ဝါကျ ချောအောင်ပြင်ခြင်း (အဆင့် ၆)",
        advanced: "ထပ်သုံးကြည့်ရမယ့် အဆင့် ၆ အသုံး",
        model: "တရားဝင် နမူနာအဖြေ",
        restart: "အစကနေ ပြန်စမယ်",
        loading: "AI နည်းပြ ကြည့်နေပါတယ်…",
        retry: "ထပ်ကြိုးစားမယ်",
        wongoji: {
            label: "အဖြေရေးရန်",
            placeholder: "မှတ်စုကိုကြည့်ပြီး လွယ်တဲ့စကားနဲ့ အရင်ရေးပါ။ စာပိုဒ်အသစ်အတွက် Enter နှိပ်ပါ။",
            tap: "원고지 အကွက်ကို နှိပ်ပြီး တန်းရေးပါ။ Enter နှိပ်ရင် စာပိုဒ်အသစ်ဖြစ်ပြီး ပထမအကွက်ကို အလိုလို ချန်ပေးပါတယ်။",
            write: "စာသားနဲ့ရေးမယ်",
            sheet: "원고지 ပေါ်မှာရေးမယ်",
            count: "အခုစာလုံးရေ",
            status: { empty: "မစရသေး", short: "နည်းနေတယ်", ok: "သင့်တော်တယ်", long: "များနေတယ်" },
            rulesTitle: "원고지 ရေးနည်း",
            rules: [
                "စာပိုဒ်တိုင်းရဲ့ ပထမအကွက်ကို ချန်ပြီး ဒုတိယအကွက်ကစရေးပါ။ များသောအားဖြင့် အစ·အလယ်·အဆုံး ၃ ပိုဒ်ပါ။",
                "တစ်ကွက်မှာ စာလုံးတစ်လုံး၊ space လည်း တစ်ကွက်ယူတယ်။ စာကြောင်းရဲ့ ပထမအကွက်မှာ space မထားပါနဲ့။",
                "ဂဏန်းနဲ့ အင်္ဂလိပ်စာလုံးအသေးကို တစ်ကွက်မှာ နှစ်လုံးစီ ရေးပါ။",
                "ပုဒ်မ၊ ကော်မာလည်း တစ်ကွက်ယူတယ်။ စာကြောင်းအဆုံးမှာဆိုရင် နောက်ဆုံးစာလုံးနဲ့ အကွက်တစ်ခုတည်းမှာ ရေးပါ။",
                "စာလုံးရေကို space ပါ ထည့်ရေတွက်ပါတယ် (၆၀၀~၇၀၀)။",
            ],
        },
    },
};
const STAGE_ICON = {
    questions: <HelpCircle size={15} aria-hidden/>,
    ideas: <Lightbulb size={15} aria-hidden/>,
    expressions: <BookOpen size={15} aria-hidden/>,
    feedback: <ClipboardCheck size={15} aria-hidden/>,
};
function PartTag({ part, t }) {
    return <span className={cn("wc-ptag", PART_TINT[part])}>{t.parts[part]}</span>;
}
function ScoreBar({ label, points, max, comment }) {
    return (<div className="wc-block">
      <div className="wc-row">
        <span className="wc-strong">{label}</span>
        <span className="wc-points">{points} <small>/ {max}</small></span>
      </div>
      <div className="wc-bar" aria-hidden><i style={{ width: `${(points / max) * 100}%` }}/></div>
      <p>{comment}</p>
    </div>);
}
/** The memo the API gets: each task with what the learner noted for it. */
function memoText(q, memo) {
    return memo
        .map((note, i) => (note.trim() ? `${i + 1}. ${q.tasks[i] ?? ""}\n메모: ${note.trim()}` : ""))
        .filter(Boolean)
        .join("\n\n");
}
export function EssayClinic({ q, lang, onPickLanguage, state, setState, }) {
    const [pending, startTransition] = useTransition();
    const [pendingStage, setPendingStage] = useState(null);
    const t = TEXT[lang];
    const c = state;
    const nextStage = STAGES.find((s) => !c[s]);
    const hasEssay = countChars(c.essay.trim()) > 0;
    const hasMemo = c.memo.some((m) => m.trim());
    const paragraphCount = c.essay.split(/\n+/).filter((p) => p.trim()).length;
    const polite = politeEndings(c.essay);
    function run(stage) {
        if (pending)
            return;
        setPendingStage(stage);
        setState((p) => ({ ...p, error: undefined, ...(stage === "feedback" ? { feedback: undefined } : {}) }));
        startTransition(async () => {
            const res = await requestCoach(q.id, stage, { essay: c.essay, notes: memoText(q, c.memo) }, lang);
            setPendingStage(null);
            if ("error" in res) {
                setState((p) => ({ ...p, error: { stage, message: res.error } }));
                return;
            }
            if (!("kind" in res) || res.kind !== "essay")
                return;
            setState((p) => ({ ...p, [res.stage]: res }));
            scrollToCard(`essay-coach-${stage}`);
        });
    }
    const blocked = (stage) => (stage === "ideas" && !hasMemo) || (stage === "feedback" && !hasEssay);
    const status = (stage) => pendingStage === stage && <Loading text={t.loading}/>;
    const error = (stage) => c.error?.stage === stage && <ErrorBox message={c.error.message} retry={t.retry} onRetry={() => run(stage)}/>;
    return (<div className="wc-stack">
      {/* Top: the prompt and the idea memo beside the 원고지 (stacked below xl) */}
      <div className="wc-split">
        <div className="wc-stack">
          <section aria-labelledby="essay-title" className="wc-card">
            <div className="wc-tags">
              <span className="wc-tag primary">54번 · 문어체 -ㄴ다/는다</span>
              <span className="wc-tag">{q.format}</span>
              <span className="wc-meta">{q.source} · {q.points}점</span>
            </div>
            <h2 id="essay-title" className="wc-instr">
              ※ {q.instruction}
            </h2>
            <p className="wc-intro">{t.intro}</p>
            <div className="wc-passage">
              <p className="wc-indent">{q.passage}</p>
              <div className="wc-tasks">
                <span className="wc-label">{t.tasksTitle}</span>
                <ul>
                  {q.tasks.map((task, i) => (<li key={task}>
                      <span>
                        {task}
                        <span style={{ marginLeft: 6 }}>
                          <PartTag part={PARTS[Math.min(i, 2)]} t={t}/>
                        </span>
                      </span>
                    </li>))}
                </ul>
              </div>
            </div>
          </section>

          <section aria-labelledby="memo-title" className="wc-card">
            <h2 id="memo-title" className="wc-h2">
              <NotebookPen size={17} aria-hidden/>
              {t.memoTitle}
            </h2>
            <p className="wc-intro">{t.memoHelp}</p>
            <div className="wc-answers" style={{ marginTop: 16 }}>
              {t.memoLabels.map((label, i) => (<label key={label} className="wc-field">
                  <span className="wc-field-label">
                    <PartTag part={PARTS[i]} t={t}/>
                    {label}
                  </span>
                  <textarea value={c.memo[i]} rows={2} maxLength={400} placeholder={t.memoPlaceholder} onChange={(e) => {
                const v = e.target.value;
                setState((p) => {
                    const memo = [...p.memo];
                    memo[i] = v;
                    return { ...p, memo };
                });
            }} className="wc-textarea"/>
                </label>))}
            </div>
            <div className="wc-actions" style={{ marginTop: 14 }}>
              <button type="button" onClick={() => run("ideas")} disabled={pending || !hasMemo} className="wc-btn line">
                <Lightbulb size={16} aria-hidden/> {c.ideas ? t.stages.ideas.again : t.stages.ideas.run}
              </button>
              {!hasMemo && <span className="wc-small">{t.needMemo}</span>}
            </div>
            <details className="wc-details" open>
              <summary>{t.tipsTitle}</summary>
              <ol className="wc-numbered">
                {t.tips.map((tip) => (<li key={tip}>{tip}</li>))}
              </ol>
            </details>
          </section>
        </div>

        <section aria-label={t.wongoji.label} className="wc-card wc-sticky">
          <Wongoji value={c.essay} onChange={(essay) => setState((p) => ({ ...p, essay }))} minChars={q.minChars} maxChars={q.maxChars} maxLength={2000} t={t.wongoji}/>
          {hasEssay && (<div className="wc-chips" style={{ marginTop: 12 }} aria-live="polite">
              <span className="wc-chip">{t.paragraphs(paragraphCount)}</span>
              {polite.length === 0 ? (<span className="wc-chip ok">{t.styleOk}</span>) : (<span className="wc-chip long" title={polite.join(", ")}>
                  {t.styleBad(polite.length)}: {polite.slice(0, 3).join(", ")}
                  {polite.length > 3 ? " …" : ""}
                </span>)}
            </div>)}
          <button type="button" onClick={() => run("feedback")} disabled={pending || !hasEssay} className="wc-btn primary block">
            <Send size={16} aria-hidden/> {c.feedback ? t.stages.feedback.again : t.stages.feedback.run}
          </button>
          {!hasEssay && <p className="wc-help center">{t.needEssay}</p>}
        </section>
      </div>

      {/* Bottom: the coach steps and their cards, full width */}
      <section aria-label={t.coach} className="wc-stack" style={{ gap: 16 }}>
        <div className="wc-card tight">
          <div className="wc-card-head">
            <h2 className="wc-h2">
              <Sparkles size={17} aria-hidden/>
              {t.coach}
            </h2>
            <LanguagePicker lang={lang} label={t.explainIn} onPick={onPickLanguage}/>
          </div>
          <StageStrip stages={STAGES} icons={STAGE_ICON} t={t} c={c} nextStage={nextStage} onRun={run} disabled={(stage) => pending || blocked(stage)} titleFor={(stage) => (stage === "ideas" && !hasMemo ? t.needMemo : stage === "feedback" && !hasEssay ? t.needEssay : undefined)}/>
        </div>

        {status("questions")}
        {error("questions")}
        {c.questions && <QuestionsCard r={c.questions} t={t}/>}

        {status("ideas")}
        {error("ideas")}
        {c.ideas && <IdeasCard r={c.ideas} t={t}/>}

        {status("expressions")}
        {error("expressions")}
        {c.expressions && <ExpressionsCard r={c.expressions} t={t}/>}

        {status("feedback")}
        {error("feedback")}
        {c.feedback && <FeedbackCard g={c.feedback} t={t} onRestart={() => setState(() => EMPTY_ESSAY)}/>}
      </section>
    </div>);
}
function QuestionsCard({ r, t }) {
    return (<Card id="essay-coach-questions" icon={<HelpCircle size={17} aria-hidden/>} title={`1. ${t.stages.questions.title}`}>
      <div className="wc-block accent">
        <span className="wc-label">{t.issue}</span>
        <p>{r.issue}</p>
      </div>
      <ol className="wc-cols3">
        {r.tasks.map((task, i) => (<li key={i} className="wc-block">
            <PartTag part={task.part} t={t}/>
            <p className="wc-small">{task.task}</p>
            <p className="wc-strong">{task.question}</p>
            <span className="wc-label">{t.prompts}</span>
            <ul className="wc-bullets">
              {task.prompts.map((p) => (<li key={p}>{p}</li>))}
            </ul>
          </li>))}
      </ol>
      <div className="wc-block accent">
        <span className="wc-label">{t.stance}</span>
        <p className="wc-strong">{r.stance.question}</p>
        <ul className="wc-chips">
          {r.stance.options.map((o) => (<li key={o} className="wc-chip">{o}</li>))}
        </ul>
      </div>
    </Card>);
}
function IdeasCard({ r, t }) {
    return (<Card id="essay-coach-ideas" icon={<Lightbulb size={17} aria-hidden/>} title={`2. ${t.stages.ideas.title}`}>
      <ol className="wc-cols3">
        {["why", "effect", "solution"].map((k, i) => (<li key={k} className="wc-block accent">
            <span className="wc-label">
              {i > 0 && "→ "}
              {t.chain[k]}
            </span>
            <p>{r.chain[k]}</p>
          </li>))}
      </ol>
      <div className="wc-cols3">
        {r.plan.map((p) => (<div key={p.part} className="wc-block">
            <PartTag part={p.part} t={t}/>
            <p className="wc-strong">{p.goal}</p>
            <ul className="wc-bullets">
              {p.ideas.map((idea) => (<li key={idea}>{idea}</li>))}
            </ul>
            <span className="wc-label">{t.keywords}</span>
            <ul className="wc-chips">
              {p.keywords.map((k) => (<li key={k} className={cn("wc-ptag", PART_TINT[p.part])} style={{ fontWeight: 500 }}>{k}</li>))}
            </ul>
            {p.starter && (<>
                <span className="wc-label">{t.starter}</span>
                <p className="wc-strong">{p.starter} …</p>
              </>)}
          </div>))}
      </div>
      {r.missing.length > 0 && (<div className="wc-block warn">
          <span className="wc-label">{t.missing}</span>
          <ul className="wc-bullets">
            {r.missing.map((m) => (<li key={m}>{m}</li>))}
          </ul>
        </div>)}
      <p className="wc-callout">
        {t.nextStep}: {r.nextStep}
      </p>
    </Card>);
}
function ExpressionsCard({ r, t }) {
    return (<Card id="essay-coach-expressions" icon={<BookOpen size={17} aria-hidden/>} title={`3. ${t.stages.expressions.title}`}>
      <span className="wc-label">{t.swaps}</span>
      <div className="wc-cols2">
        {r.swaps.map((s) => (<div key={`${s.plain}-${s.advanced}`} className="wc-block">
            <p className="wc-inline" style={{ gap: 6 }}>
              <span className="wc-strike">{s.plain}</span>
              <span aria-hidden>→</span>
              <span className="wc-accent">{s.advanced}</span>
              {s.fromEssay && <span className="wc-chip short">{t.fromEssay}</span>}
            </p>
            <p>{s.meaning}</p>
            <p>
              {s.example}
              <span className="wc-small" style={{ display: "block" }}>{s.exampleMeaning}</span>
            </p>
          </div>))}
      </div>
      <div className="wc-cols2">
        <div className="wc-block">
          <span className="wc-label">{t.words}</span>
          <ul className="wc-list">
            {r.words.map((w) => (<li key={w.word}>
                <span className="wc-strong">{w.word}</span> <span className="wc-small">{w.collocation}</span>
                <span style={{ display: "block" }}>{w.meaning}</span>
              </li>))}
          </ul>
        </div>
        <div className="wc-block">
          <span className="wc-label">{t.endingTitle}</span>
          <p>{r.ending.rule}</p>
          <p>
            <span className="wc-small">{t.wrong}</span> <span className="wc-del">{r.ending.wrong}</span>
          </p>
          <p>
            <span className="wc-small">{t.right}</span> <span className="wc-ins">{r.ending.right}</span>
          </p>
        </div>
      </div>
    </Card>);
}
function FeedbackCard({ g, t, onRestart }) {
    const styleOk = g.style.consistent && !g.politeEndings.length;
    return (<Card id="essay-coach-feedback" icon={<ClipboardCheck size={17} aria-hidden/>} title={`4. ${t.stages.feedback.title}`}>
      <div className="wc-row end">
        <p className="wc-score">
          {g.score}<small>/ {g.maxScore}</small>
        </p>
        <div className="wc-chips">
          <span className={cn("wc-chip", g.lengthStatus)}>
            {t.length} {g.charCount} / {g.minChars}~{g.maxChars}자 · {t.lengthStatus[g.lengthStatus]}
          </span>
          <span className="wc-chip">{t.paragraphs(g.paragraphs)}</span>
        </div>
      </div>

      <div className="wc-cols3">
        <ScoreBar label={t.criteria.content} points={g.criteria.content.points} max={12} comment={g.criteria.content.comment}/>
        <ScoreBar label={t.criteria.structure} points={g.criteria.structure.points} max={12} comment={g.criteria.structure.comment}/>
        <ScoreBar label={t.criteria.language} points={g.criteria.language.points} max={26} comment={g.criteria.language.comment}/>
      </div>

      <div className="wc-cols2">
        <div className="wc-block">
          <span className="wc-label">{t.taskCheck}</span>
          <ul className="wc-list">
            {g.tasks.map((task) => (<li key={task.task}>
                <span className={cn("wc-chip", task.covered)} style={{ marginRight: 6 }}>{t.covered[task.covered]}</span>
                <span className="wc-small">{task.task}</span>
                <span style={{ display: "block" }}>{task.comment}</span>
              </li>))}
          </ul>
        </div>
        <div className={cn("wc-block", !styleOk && "bad")}>
          <span className="wc-label">{t.style}</span>
          <p className="wc-strong">{styleOk ? t.styleOk : t.styleBad(g.politeEndings.length)}</p>
          {g.politeEndings.length > 0 && <p className="wc-bad-text">{g.politeEndings.join(", ")}</p>}
          <p>{g.style.comment}</p>
        </div>
      </div>

      <div className="wc-cols2">
        <div className="wc-block">
          <span className="wc-label">{t.corrections}</span>
          {g.corrections.length ? (<ul className="wc-list">
              {g.corrections.map((fix, i) => (<li key={i}>
                  <span className="wc-del">{fix.from}</span> → <span className="wc-ins">{fix.to}</span>
                  <span className="wc-small" style={{ display: "block" }}>{fix.reason}</span>
                </li>))}
            </ul>) : (<p className="wc-muted">{t.noCorrections}</p>)}
        </div>
        <div className="wc-block">
          <span className="wc-label">{t.polish}</span>
          <ul className="wc-list">
            {g.polish.map((p, i) => (<li key={i}>
                <span className="wc-muted" style={{ display: "block" }}>{p.from}</span>
                <span className="wc-ins" style={{ display: "block" }}>→ {p.to}</span>
                <span className="wc-small" style={{ display: "block" }}>{p.note}</span>
              </li>))}
          </ul>
        </div>
      </div>

      <div className="wc-block">
        <span className="wc-label">{t.advanced}</span>
        <ul className="wc-cols2" style={{ gap: 8 }}>
          {g.advanced.map((a) => (<li key={a.expression}>
              <span className="wc-strong">{a.expression}</span>
              <span className="wc-small" style={{ display: "block" }}>{a.note}</span>
            </li>))}
        </ul>
      </div>

      <div className="wc-block accent">
        <span className="wc-label">{t.model} · {countChars(g.modelAnswer)}자</span>
        {g.modelAnswer.split("\n").map((para, i) => (<p key={i} className="wc-indent">
            {para}
          </p>))}
      </div>

      <p>{g.overall.summary}</p>
      <p className="wc-callout">
        {t.nextStep}: {g.overall.nextStep}
      </p>
      <button type="button" onClick={onRestart} className="wc-btn ghost">
        <RotateCcw size={14} aria-hidden/> {t.restart}
      </button>
    </Card>);
}
