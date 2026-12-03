// 쓰기 클리닉 53번: the chart (with its text) beside the 원고지 builder on top, the four coach steps
// chart_read → hint → grammar → grade full width below; stacked below xl. The model answer only comes with grade.
import { BarChart3, BookOpen, Check, Eye, Lightbulb, RotateCcw, Send, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { cn } from "./cn";
import { Wongoji } from "./Wongoji";
import { countChars } from "./wongojiLayout";
import { requestCoach } from "./writingApi";
import { Card, ErrorBox, LanguagePicker, Loading, StageStrip } from "./writingUi";
import { scrollToCard } from "./writingLanguage";
import { EMPTY_CHART } from "./writingDefaults";
const STAGES = ["chart_read", "hint", "grammar", "grade"];
// One colour per part of the paragraph (writingClinic.css), used for highlights, part tags, chart outlines and numbers.
const PART_TINT = { intro: "wc-tone-intro", body: "wc-tone-body", conclusion: "wc-tone-conclusion" };
const PARTS = ["intro", "body", "conclusion"];
/** A highlight lights a region when it contains one of the region's chart words, or is a (specific enough) part of one. */
function lights(h, match) {
    const specific = h.text.length >= 3 || /\d/.test(h.text);
    return match.some((m) => h.text.includes(m) || (specific && m.includes(h.text)));
}
/** The chart image with the hint's items outlined in their part colour and numbered like the hint list. */
function ChartFigureView({ src, alt, figure, highlights }) {
    const marks = figure
        ? figure.regions
            .map((region) => ({ region, hits: highlights.flatMap((h, i) => (lights(h, region.match) ? [{ h, n: i + 1 }] : [])) }))
            .filter((m) => m.hits.length > 0)
        : [];
    return (<div className="wc-fig">
      <img src={src} alt={alt}/>
      {figure &&
            marks.map(({ region, hits }, i) => {
                const [x, y, w, h] = region.box;
                return (<div key={i} title={hits.map(({ h, n }) => `${n}. ${h.role}`).join("\n")} className={cn("wc-region", hits[0].h.part)} style={{
                        left: `${(x / figure.width) * 100}%`,
                        top: `${(y / figure.height) * 100}%`,
                        width: `${(w / figure.width) * 100}%`,
                        height: `${(h / figure.height) * 100}%`,
                        animationDelay: `${i * 80}ms`,
                    }}>
              <span className="wc-region-badges">
                {hits.map(({ h, n }) => (<span key={n} className={cn("wc-badge", h.part)}>
                    {n}
                  </span>))}
              </span>
            </div>);
            })}
    </div>);
}
/** Numbered list under the chart: what each marked item is and why it matters. */
function FigureNotes({ highlights, t }) {
    return (<ol className="wc-notes">
      {highlights.map((h, i) => (<li key={h.text}>
          <span className={cn("wc-badge", h.part)}>{i + 1}</span>
          <span>
            <mark className={cn("wc-hl", PART_TINT[h.part])}>{h.text}</mark>
            <span className="wc-small" style={{ marginLeft: 6 }}>{t.parts[h.part]}</span>
            <span style={{ display: "block" }}>{h.role}</span>
          </span>
        </li>))}
    </ol>);
}
const TEXT = {
    ko: {
        coach: "AI 코치",
        explainIn: "설명 언어",
        intro: "도표를 읽고 200~300자로 한 문단을 써요. 제목 없이, 문어체 '-ㄴ다/는다'로 끝내요. 코치는 답을 대신 써 주지 않고 단계별로 도와요.",
        chartTitle: "도표",
        chartText: "도표 내용 (글)",
        highlightNote: "색은 글의 어느 부분에 쓸 정보인지 나타내요.",
        parts: { intro: "도입", body: "전개", conclusion: "마무리" },
        stages: {
            chart_read: { title: "도표 읽기", desc: "무엇을 찾아야 할지 질문으로 안내해요.", run: "질문 받기", again: "다시 받기" },
            hint: { title: "힌트", desc: "핵심 정보를 도표에 표시하고 부분별로 정리해요.", run: "힌트 보기", again: "다시 보기" },
            grammar: { title: "구조·표현", desc: "3단 구조와 보고문 표현을 알려 줘요.", run: "표현 보기", again: "다시 보기" },
            grade: { title: "채점", desc: "30점 기준 채점, 교정, 모범답안을 보여 줘요.", run: "제출 및 채점", again: "다시 채점" },
        },
        needEssay: "원고지에 글을 쓴 뒤 채점할 수 있어요.",
        next: "추천",
        done: "완료",
        overview: "도표 구성",
        focus: { survey: "조사 개요", change: "전체 변화", comparison: "비교", cause: "원인", outlook: "전망" },
        lookAt: "볼 곳",
        why: "필요한 이유",
        include: "넣을 정보",
        connector: "시작 표현",
        structure: "3단 구조",
        expressions: "보고문 표현",
        endingTitle: "어미 규칙",
        wrong: "틀린 예",
        right: "맞는 예",
        numberRule: "숫자 쓰기",
        criteria: { content: "내용 및 과제 수행", structure: "글의 전개 구조", language: "언어 사용" },
        length: "글자 수",
        lengthStatus: { short: "부족", ok: "적정", long: "초과" },
        missing: "빠지거나 틀린 정보",
        noMissing: "빠진 정보가 없어요.",
        corrections: "문장별 교정",
        noCorrections: "고칠 곳이 없어요.",
        revised: "교정만 반영한 글",
        advanced: "6급 표현",
        model: "공식 모범답안",
        nextStep: "다음 연습",
        restart: "처음부터 다시",
        loading: "AI 코치가 살펴보고 있어요…",
        retry: "다시 시도",
        wongoji: {
            label: "답안 쓰기",
            placeholder: "도표를 보고 200~300자로 써 보세요. 예: ○○에서 ~을/를 대상으로 ~에 대해 조사하였다. …",
            tap: "원고지 칸을 눌러 바로 써 보세요. 첫 칸은 자동으로 비워 둬요.",
            write: "일반 입력",
            sheet: "원고지에 쓰기",
            count: "현재 글자 수",
            status: { empty: "시작 전", short: "부족", ok: "적정", long: "초과" },
            rulesTitle: "원고지 쓰기 규칙",
            rules: [
                "문단의 첫 칸은 비우고 둘째 칸부터 써요(들여쓰기).",
                "한 칸에 한 글자씩 쓰고, 띄어쓰기도 한 칸이에요. 줄 첫 칸에서는 띄어 쓰지 않아요.",
                "숫자와 영어 소문자는 한 칸에 두 자씩 써요 (2019 → 20|19).",
                "마침표·쉼표도 한 칸을 써요. 줄 끝에 오면 마지막 글자와 같은 칸에 써요.",
                "글자 수는 띄어쓰기를 포함해서 세요.",
            ],
        },
    },
    en: {
        coach: "AI coach",
        explainIn: "Explain in",
        intro: "Read the chart and write one paragraph of 200–300 characters, no title, ending in the written '-ㄴ다/는다' style. The coach guides you step by step instead of writing it for you.",
        chartTitle: "Chart",
        chartText: "Chart contents (text)",
        highlightNote: "Colours show which part of the paragraph each item belongs to.",
        parts: { intro: "Intro", body: "Body", conclusion: "Conclusion" },
        stages: {
            chart_read: { title: "Read the chart", desc: "Questions that show what to look for.", run: "Get questions", again: "Ask again" },
            hint: { title: "Hints", desc: "Key items marked on the chart, sorted by part.", run: "Show hints", again: "Show again" },
            grammar: { title: "Structure", desc: "The 3-part structure and report expressions.", run: "Show expressions", again: "Show again" },
            grade: { title: "Grade", desc: "Score out of 30, corrections and the model answer.", run: "Submit & grade", again: "Grade again" },
        },
        needEssay: "Write your paragraph first, then you can grade it.",
        next: "Next",
        done: "Done",
        overview: "What the chart shows",
        focus: { survey: "Survey", change: "Overall change", comparison: "Comparison", cause: "Causes", outlook: "Outlook" },
        lookAt: "Look at",
        why: "Why",
        include: "Include",
        connector: "Opening phrase",
        structure: "3-part structure",
        expressions: "Report expressions",
        endingTitle: "Ending rule",
        wrong: "Wrong",
        right: "Right",
        numberRule: "Writing numbers",
        criteria: { content: "Content & task", structure: "Organisation", language: "Language use" },
        length: "Length",
        lengthStatus: { short: "too short", ok: "in range", long: "too long" },
        missing: "Missing or wrong information",
        noMissing: "Nothing is missing.",
        corrections: "Sentence corrections",
        noCorrections: "Nothing to fix.",
        revised: "Your text with only the fixes",
        advanced: "Level-6 expressions",
        model: "Official model answer",
        nextStep: "Next practice",
        restart: "Start over",
        loading: "The AI coach is looking…",
        retry: "Try again",
        wongoji: {
            label: "Your answer",
            placeholder: "Describe the chart in 200–300 characters, e.g. ○○에서 ~을/를 대상으로 ~에 대해 조사하였다. …",
            tap: "Tap a cell and write straight onto the sheet. The first cell is left empty for you.",
            write: "Plain text",
            sheet: "Write on the sheet",
            count: "Characters",
            status: { empty: "not started", short: "too short", ok: "in range", long: "too long" },
            rulesTitle: "Answer-sheet rules",
            rules: [
                "Leave the first cell of a paragraph empty (indent).",
                "One character per cell; a space takes a cell too. Do not put a space in the first cell of a line.",
                "Digits and lowercase letters go two per cell (2019 → 20|19).",
                "Full stops and commas take a cell; at the end of a line they share the last cell.",
                "The count includes spaces.",
            ],
        },
    },
    my: {
        coach: "AI နည်းပြ",
        explainIn: "ရှင်းပြမယ့်ဘာသာ",
        intro: "ဇယားကိုကြည့်ပြီး စာလုံး ၂၀၀~၃၀၀ နဲ့ စာပိုဒ်တစ်ပိုဒ် ရေးရမယ်။ ခေါင်းစဉ်မပါဘဲ '-ㄴ다/는다' စာရေးဟန်နဲ့ အဆုံးသတ်ရမယ်နော်။ နည်းပြက အဖြေကို ရေးမပေးဘဲ တစ်ဆင့်ချင်း ကူညီပေးမှာပါ။",
        chartTitle: "ဇယား",
        chartText: "ဇယားထဲက အချက်တွေ (စာ)",
        highlightNote: "အရောင်က စာပိုဒ်ရဲ့ ဘယ်အပိုင်းမှာ ထည့်ရမယ့် အချက်လဲ ဆိုတာ ပြတာပါ။",
        parts: { intro: "အစပိုင်း", body: "အလယ်ပိုင်း", conclusion: "အဆုံးပိုင်း" },
        stages: {
            chart_read: { title: "ဇယားဖတ်", desc: "ဘာကို ရှာရမလဲ မေးခွန်းနဲ့ လမ်းပြပေးမယ်။", run: "မေးခွန်းယူမယ်", again: "ထပ်မေးမယ်" },
            hint: { title: "အရိပ်အမြွက်", desc: "အရေးကြီးတဲ့ အချက်တွေကို ဇယားမှာ အရောင်ခြယ်ပြမယ်။", run: "အရိပ်အမြွက်ကြည့်", again: "ထပ်ကြည့်" },
            grammar: { title: "ဖွဲ့စည်းပုံ", desc: "အပိုင်း ၃ ပိုင်းနဲ့ အစီရင်ခံစာ အသုံးအနှုန်းတွေ။", run: "အသုံးအနှုန်းကြည့်", again: "ထပ်ကြည့်" },
            grade: { title: "အမှတ်ပေး", desc: "၃၀ မှတ်နဲ့ စစ်မယ်၊ ပြင်ပေးမယ်၊ နမူနာအဖြေ ပြမယ်။", run: "တင်ပြီး စစ်မယ်", again: "ထပ်စစ်မယ်" },
        },
        needEssay: "အရင် စာရေးပြီးမှ အမှတ်စစ်လို့ရပါမယ်။",
        next: "နောက်တစ်ဆင့်",
        done: "ပြီးပြီ",
        overview: "ဇယားမှာ ဘာတွေပါလဲ",
        focus: { survey: "စစ်တမ်းအကြောင်း", change: "ပြောင်းလဲမှု", comparison: "နှိုင်းယှဉ်ချက်", cause: "အကြောင်းရင်း", outlook: "မျှော်မှန်းချက်" },
        lookAt: "ကြည့်ရမယ့်နေရာ",
        why: "ဘာလို့ လိုလဲ",
        include: "ထည့်ရမယ့်အချက်",
        connector: "စဖို့ အသုံးအနှုန်း",
        structure: "အပိုင်း ၃ ပိုင်း ဖွဲ့စည်းပုံ",
        expressions: "အစီရင်ခံစာ အသုံးအနှုန်း",
        endingTitle: "အဆုံးသတ် စည်းမျဉ်း",
        wrong: "မှားတဲ့ပုံစံ",
        right: "မှန်တဲ့ပုံစံ",
        numberRule: "ဂဏန်းရေးနည်း",
        criteria: { content: "အကြောင်းအရာ", structure: "စာဖွဲ့စည်းပုံ", language: "ဘာသာစကားသုံးပုံ" },
        length: "စာလုံးရေ",
        lengthStatus: { short: "နည်းနေတယ်", ok: "သင့်တော်တယ်", long: "များနေတယ်" },
        missing: "ကျန်နေတဲ့ / မှားနေတဲ့ အချက်",
        noMissing: "ကျန်နေတဲ့ အချက် မရှိပါဘူး။",
        corrections: "စာကြောင်းအလိုက် ပြင်ဆင်ချက်",
        noCorrections: "ပြင်စရာ မရှိပါဘူး။",
        revised: "ပြင်ဆင်ချက်ပဲ ထည့်ထားတဲ့ စာ",
        advanced: "အဆင့် ၆ အသုံးအနှုန်း",
        model: "တရားဝင် နမူနာအဖြေ",
        nextStep: "နောက်ထပ် လေ့ကျင့်ရန်",
        restart: "အစကနေ ပြန်စမယ်",
        loading: "AI နည်းပြ ကြည့်နေပါတယ်…",
        retry: "ထပ်ကြိုးစားမယ်",
        wongoji: {
            label: "အဖြေရေးရန်",
            placeholder: "ဇယားကိုကြည့်ပြီး စာလုံး ၂၀၀~၃၀၀ ရေးကြည့်ပါ။ ဥပမာ ○○에서 ~을/를 대상으로 ~에 대해 조사하였다. …",
            tap: "원고지 အကွက်ကို နှိပ်ပြီး တန်းရေးလို့ရပါတယ်။ ပထမအကွက်ကို အလိုလို ချန်ပေးထားပါတယ်။",
            write: "စာသားနဲ့ရေးမယ်",
            sheet: "원고지 ပေါ်မှာရေးမယ်",
            count: "အခုစာလုံးရေ",
            status: { empty: "မစရသေး", short: "နည်းနေတယ်", ok: "သင့်တော်တယ်", long: "များနေတယ်" },
            rulesTitle: "원고지 ရေးနည်း",
            rules: [
                "စာပိုဒ်ရဲ့ ပထမအကွက်ကို ချန်ထားပြီး ဒုတိယအကွက်ကစရေးပါ။",
                "တစ်ကွက်မှာ စာလုံးတစ်လုံး ရေးပါ။ space လည်း တစ်ကွက်ယူတယ်။ စာကြောင်းရဲ့ ပထမအကွက်မှာတော့ space မထားပါနဲ့။",
                "ဂဏန်းနဲ့ အင်္ဂလိပ်စာလုံးအသေးကို တစ်ကွက်မှာ နှစ်လုံးစီ ရေးပါ (2019 → 20|19)။",
                "ပုဒ်မ၊ ကော်မာလည်း တစ်ကွက်ယူတယ်။ စာကြောင်းအဆုံးမှာဆိုရင် နောက်ဆုံးစာလုံးနဲ့ အကွက်တစ်ခုတည်းမှာ ရေးပါ။",
                "စာလုံးရေကို space ပါ ထည့်ရေတွက်ပါတယ်။",
            ],
        },
    },
};
const STAGE_ICON = {
    chart_read: <Eye size={15} aria-hidden/>,
    hint: <Lightbulb size={15} aria-hidden/>,
    grammar: <BookOpen size={15} aria-hidden/>,
    grade: <Check size={15} aria-hidden/>,
};
/** The chart text with the hint's items highlighted in their part colour. */
function ChartPassage({ text, highlights }) {
    const spans = highlights
        .map((h) => ({ ...h, start: text.indexOf(h.text) }))
        .filter((h) => h.start >= 0)
        .sort((x, y) => x.start - y.start)
        .filter((h, i, arr) => i === 0 || h.start >= arr[i - 1].start + arr[i - 1].text.length);
    const out = [];
    let pos = 0;
    spans.forEach((h, i) => {
        if (h.start > pos)
            out.push(text.slice(pos, h.start));
        out.push(<mark key={i} title={h.role} className={cn("wc-hl", PART_TINT[h.part])}>
        {h.text}
      </mark>);
        pos = h.start + h.text.length;
    });
    out.push(text.slice(pos));
    return <p className="wc-passage-text" style={{ lineHeight: 1.9 }}>{out}</p>;
}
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
export function ChartClinic({ q, lang, onPickLanguage, state, setState, }) {
    const [pending, startTransition] = useTransition();
    const [pendingStage, setPendingStage] = useState(null);
    const t = TEXT[lang];
    const c = state;
    const nextStage = STAGES.find((s) => !c[s]);
    const hasEssay = countChars(c.essay.trim()) > 0;
    function run(stage) {
        if (pending)
            return;
        setPendingStage(stage);
        setState((p) => ({ ...p, error: undefined, ...(stage === "grade" ? { grade: undefined } : {}) }));
        startTransition(async () => {
            const res = await requestCoach(q.id, stage, { essay: c.essay }, lang);
            setPendingStage(null);
            if ("error" in res) {
                setState((p) => ({ ...p, error: { stage, message: res.error } }));
                return;
            }
            if (!("kind" in res) || res.kind !== "chart")
                return;
            setState((p) => ({ ...p, [res.stage]: res }));
            // Hints are drawn on the chart itself, so show the chart; other steps show their card.
            scrollToCard(stage === "hint" ? "chart-figure" : `chart-coach-${stage}`);
        });
    }
    const status = (stage) => pendingStage === stage && <Loading text={t.loading}/>;
    const error = (stage) => c.error?.stage === stage && <ErrorBox message={c.error.message} retry={t.retry} onRetry={() => run(stage)}/>;
    return (<div className="wc-stack">
      {/* Top: the chart and its text beside the 원고지, so the learner reads while writing (stacked below xl) */}
      <div className="wc-split">
        <section aria-labelledby="chart-title" className="wc-card">
          <div className="wc-tags">
            <span className="wc-tag primary">53번 · 문어체 -ㄴ다/는다</span>
            <span className="wc-tag">{q.format}</span>
            <span className="wc-meta">{q.source} · {q.points}점</span>
          </div>
          <h2 id="chart-title" className="wc-instr">
            ※ {q.instruction}
          </h2>
          <p className="wc-intro">{t.intro}</p>

          <figure id="chart-figure" className="wc-figure">
            <ChartFigureView src={q.imageUrl} alt={q.imageAlt} figure={q.chart.figure} highlights={c.hint?.highlights ?? []}/>
            <figcaption className={cn(!c.hint?.highlights.length && "wc-sr")}>
              {c.hint && c.hint.highlights.length > 0 ? <FigureNotes highlights={c.hint.highlights} t={t}/> : t.chartTitle}
            </figcaption>
          </figure>

          <details open className="wc-details">
            <summary>
              <BarChart3 size={16} aria-hidden/>
              {t.chartText}
            </summary>
            <ChartPassage text={q.passage} highlights={c.hint?.highlights ?? []}/>
            {c.hint && c.hint.highlights.length > 0 && (<div className="wc-inline wc-small" style={{ paddingTop: 10, borderTop: "1px solid var(--border)" }}>
                {PARTS.map((part) => (<PartTag key={part} part={part} t={t}/>))}
                <span>{t.highlightNote}</span>
              </div>)}
          </details>
        </section>

        <section aria-label={t.wongoji.label} className="wc-card wc-sticky">
          <Wongoji value={c.essay} onChange={(essay) => setState((p) => ({ ...p, essay }))} minChars={q.minChars} maxChars={q.maxChars} t={t.wongoji}/>
          <button type="button" onClick={() => run("grade")} disabled={pending || !hasEssay} className="wc-btn primary block">
            <Send size={16} aria-hidden/> {c.grade ? t.stages.grade.again : t.stages.grade.run}
          </button>
          {!hasEssay && <p className="wc-help center">{t.needEssay}</p>}
        </section>
      </div>

      {/* Bottom: the four coach steps and their cards, full width */}
      <section aria-label={t.coach} className="wc-stack" style={{ gap: 16 }}>
        <div className="wc-card tight">
          <div className="wc-card-head">
            <h2 className="wc-h2">
              <Sparkles size={17} aria-hidden/>
              {t.coach}
            </h2>
            <LanguagePicker lang={lang} label={t.explainIn} onPick={onPickLanguage}/>
          </div>
          <StageStrip stages={STAGES} icons={STAGE_ICON} t={t} c={c} nextStage={nextStage} onRun={run} disabled={(stage) => pending || (stage === "grade" && !hasEssay)}/>
        </div>

        {status("chart_read")}
        {error("chart_read")}
        {c.chart_read && (<Card id="chart-coach-chart_read" icon={<Eye size={17} aria-hidden/>} title={`1. ${t.stages.chart_read.title}`}>
            <div className="wc-block accent">
              <span className="wc-label">{t.overview}</span>
              <p>{c.chart_read.overview}</p>
            </div>
            <ol className="wc-cols2">
              {c.chart_read.questions.map((item, i) => (<li key={i} className="wc-block">
                  <span className="wc-chip primary">Q{i + 1} · {t.focus[item.focus]}</span>
                  <p className="wc-strong">{item.question}</p>
                  <p className="wc-small">
                    {t.lookAt}: <mark className="wc-hl wc-tone-intro">{item.lookAt}</mark>
                  </p>
                  <p className="wc-small">
                    {t.why}: {item.why}
                  </p>
                </li>))}
            </ol>
          </Card>)}

        {status("hint")}
        {error("hint")}
        {c.hint && (<Card id="chart-coach-hint" icon={<Lightbulb size={17} aria-hidden/>} title={`2. ${t.stages.hint.title}`}>
            <p className="wc-small">{t.highlightNote}</p>
            <div className="wc-cols3">
              {PARTS.map((part) => {
                const p = c.hint.parts[part];
                const marks = c.hint.highlights.filter((h) => h.part === part);
                return (<div key={part} className="wc-block">
                    <PartTag part={part} t={t}/>
                    <p>{p.goal}</p>
                    <span className="wc-label">{t.include}</span>
                    <ul className="wc-bullets">
                      {p.include.map((item) => (<li key={item}>{item}</li>))}
                    </ul>
                    <span className="wc-label">{t.connector}</span>
                    <p className="wc-strong">{p.connector}</p>
                    {marks.length > 0 && (<ul className="wc-list">
                        {marks.map((h) => (<li key={h.text} className="wc-small">
                            <span className="wc-strong" style={{ marginRight: 4, color: "var(--text)" }}>{c.hint.highlights.indexOf(h) + 1}.</span>
                            <mark className={cn("wc-hl", PART_TINT[part])}>{h.text}</mark>{" "}
                            {h.role}
                          </li>))}
                      </ul>)}
                  </div>);
            })}
            </div>
          </Card>)}

        {status("grammar")}
        {error("grammar")}
        {c.grammar && (<Card id="chart-coach-grammar" icon={<BookOpen size={17} aria-hidden/>} title={`3. ${t.stages.grammar.title}`}>
            <span className="wc-label">{t.structure}</span>
            <div className="wc-cols3">
              {c.grammar.structure.map((s) => (<div key={s.part} className="wc-block">
                  <PartTag part={s.part} t={t}/>
                  <p>{s.purpose}</p>
                  <ul className="wc-chips">
                    {s.patterns.map((pattern) => (<li key={pattern} className="wc-chip">{pattern}</li>))}
                  </ul>
                </div>))}
            </div>
            <span className="wc-label">{t.expressions}</span>
            <div className="wc-cols2">
              {c.grammar.expressions.map((e) => (<div key={e.pattern} className="wc-block">
                  <p className="wc-inline">
                    <span className="wc-accent">{e.pattern}</span>
                    <PartTag part={e.useFor} t={t}/>
                  </p>
                  <p>{e.meaning}</p>
                  <p>
                    {e.example}
                    <span className="wc-small" style={{ display: "block" }}>{e.exampleMeaning}</span>
                  </p>
                </div>))}
            </div>
            <div className="wc-cols2">
              <div className="wc-block">
                <span className="wc-label">{t.endingTitle}</span>
                <p className="wc-strong">{c.grammar.ending.style}</p>
                <p>{c.grammar.ending.rule}</p>
                <p>
                  <span className="wc-small">{t.wrong}</span> <span className="wc-del">{c.grammar.ending.wrong}</span>
                </p>
                <p>
                  <span className="wc-small">{t.right}</span> <span className="wc-ins">{c.grammar.ending.right}</span>
                </p>
              </div>
              <div className="wc-block">
                <span className="wc-label">{t.numberRule}</span>
                <p>{c.grammar.numberRule}</p>
              </div>
            </div>
          </Card>)}

        {status("grade")}
        {error("grade")}
        {c.grade && <GradeCard g={c.grade} t={t} onRestart={() => setState(() => EMPTY_CHART)}/>}
      </section>
    </div>);
}
function GradeCard({ g, t, onRestart }) {
    return (<Card id="chart-coach-grade" icon={<Check size={17} aria-hidden/>} title={`4. ${t.stages.grade.title}`}>
      <div className="wc-row end">
        <p className="wc-score">
          {g.score}<small>/ {g.maxScore}</small>
        </p>
        <span className={cn("wc-chip", g.lengthStatus)}>
          {t.length} {g.charCount} / {g.minChars}~{g.maxChars}자 · {t.lengthStatus[g.lengthStatus]}
        </span>
      </div>

      <div className="wc-cols3">
        <ScoreBar label={t.criteria.content} points={g.criteria.content.points} max={7} comment={g.criteria.content.comment}/>
        <ScoreBar label={t.criteria.structure} points={g.criteria.structure.points} max={7} comment={g.criteria.structure.comment}/>
        <ScoreBar label={t.criteria.language} points={g.criteria.language.points} max={16} comment={g.criteria.language.comment}/>
      </div>

      <div className="wc-cols2">
        <div className="wc-block">
          <span className="wc-label">{t.missing}</span>
          {g.missing.length ? (<ul className="wc-bullets wc-list">
              {g.missing.map((m) => (<li key={m}>{m}</li>))}
            </ul>) : (<p className="wc-muted">{t.noMissing}</p>)}
        </div>
        <div className="wc-block">
          <span className="wc-label">{t.corrections}</span>
          {g.corrections.length ? (<ul className="wc-list">
              {g.corrections.map((fix, i) => (<li key={i}>
                  <span className="wc-del">{fix.from}</span> → <span className="wc-ins">{fix.to}</span>
                  <span className="wc-small" style={{ display: "block" }}>{fix.reason}</span>
                </li>))}
            </ul>) : (<p className="wc-muted">{t.noCorrections}</p>)}
        </div>
      </div>

      <div className="wc-block">
        <span className="wc-label">{t.revised}</span>
        <p className="wc-pre">{g.revised}</p>
      </div>

      <div className="wc-block">
        <span className="wc-label">{t.advanced}</span>
        <ul className="wc-list">
          {g.advanced.map((a) => (<li key={a.expression}>
              <span className="wc-strong">{a.expression}</span>
              <span className="wc-small" style={{ display: "block" }}>{a.note}</span>
            </li>))}
        </ul>
      </div>

      <div className="wc-block accent">
        <span className="wc-label">{t.model} · {countChars(g.modelAnswer)}자</span>
        <p className="wc-pre">{g.modelAnswer}</p>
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
