import { BookOpen, Check, Lightbulb, PenLine, RotateCcw, Send, Sparkles } from "lucide-react";
import { useState, useTransition } from "react";
import { cn } from "./cn";
import { SelectField } from "./SelectField";
import { ChartClinic } from "./ChartClinic";
import { EssayClinic } from "./EssayClinic";
import { EMPTY_CHART, EMPTY_ESSAY } from "./writingDefaults";
import { requestCoach } from "./writingApi";
import { Card, ErrorBox, LanguagePicker, Loading } from "./writingUi";
import { readLanguage, scrollToCard, storeLanguage } from "./writingLanguage";
const MARK = { a: "㉠", b: "㉡" };
// Highlight colours per blank (writingClinic.css), so the learner can see which clue belongs to which blank.
const TINT = { a: "wc-tone-a", b: "wc-tone-b" };
const TEXT = {
    ko: {
        coach: "AI 코치",
        explainIn: "설명 언어",
        steps: ["직접 쓰기", "힌트", "핵심 문법", "첨삭"],
        startTitle: "1단계 · 먼저 직접 써 보세요",
        start: (n) => `지문을 읽고 ㉠과 ㉡을 직접 채워 보세요. 막히면 [도움 요청]을 누르세요. ${n}번은 정답을 바로 알려 주지 않고 스스로 찾도록 도와요.`,
        register: {
            formal: "51번은 이메일·안내문 같은 실용문이라 격식체 '-습니다'로 끝내요.",
            written: "52번은 설명문이라 문어체 '-ㄴ다/는다'로 끝내요. '-습니다', '-아요'는 감점이에요.",
        },
        hintTitle: "2단계 · 힌트",
        direction: "들어갈 의미",
        clue: "단서",
        form: "어미 형태",
        highlightNote: "지문에 색으로 표시한 말이 단서예요.",
        grammarTitle: "3단계 · 핵심 문법",
        endingTitle: "어미 규칙",
        wrong: "틀린 예",
        right: "맞는 예",
        gradeTitle: "4단계 · 채점과 첨삭",
        context: "문맥 적합성",
        corrections: "어미·띄어쓰기 교정",
        noCorrections: "고칠 곳이 없어요.",
        corrected: "고친 답",
        advanced: "6급 수준 대안 표현",
        model: "공식 모범답안",
        fit: { good: "잘 맞음", partial: "일부 맞음", poor: "맞지 않음" },
        nextStep: "다음 연습",
        loading: "AI 코치가 살펴보고 있어요…",
        retry: "다시 시도",
    },
    en: {
        coach: "AI coach",
        explainIn: "Explain in",
        steps: ["Write", "Hints", "Grammar", "Feedback"],
        startTitle: "Step 1 · Try it yourself first",
        start: (n) => `Read the passage and fill in ㉠ and ㉡ yourself. Stuck? Press [도움 요청]. For question ${n} the coach guides you instead of giving the answer.`,
        register: {
            formal: "Question 51 is a practical text (email, notice), so end with the formal '-습니다'.",
            written: "Question 52 is an expository text, so end with the written '-ㄴ다/는다'. '-습니다' or '-아요' lose points.",
        },
        hintTitle: "Step 2 · Hints",
        direction: "Meaning needed",
        clue: "Clue",
        form: "Ending",
        highlightNote: "Coloured words in the passage are the clues.",
        grammarTitle: "Step 3 · Key grammar",
        endingTitle: "Ending rule",
        wrong: "Wrong",
        right: "Right",
        gradeTitle: "Step 4 · Score & corrections",
        context: "Fits the context",
        corrections: "Ending & spacing fixes",
        noCorrections: "Nothing to fix.",
        corrected: "Corrected",
        advanced: "Level-6 alternatives",
        model: "Official model answer",
        fit: { good: "fits", partial: "partly fits", poor: "does not fit" },
        nextStep: "Next practice",
        loading: "The AI coach is looking…",
        retry: "Try again",
    },
    my: {
        coach: "AI နည်းပြ",
        explainIn: "ရှင်းပြမည့်ဘာသာ",
        steps: ["ကိုယ်တိုင်ရေး", "အရိပ်အမြွက်", "သဒ္ဒါ", "စစ်ဆေးချက်"],
        startTitle: "အဆင့် ၁ · အရင်ဆုံး ကိုယ်တိုင်ရေးကြည့်ပါ",
        start: (n) => `စာပိုဒ်ကိုဖတ်ပြီး ㉠ နဲ့ ㉡ ကို ကိုယ်တိုင်ဖြည့်ကြည့်ပါ။ မသိရင် [도움 요청] ကိုနှိပ်ပါ။ ${n}번 မှာ အဖြေကို တန်းမပြောဘဲ ကိုယ်တိုင်ရှာနိုင်အောင် ကူညီပေးပါမယ်။`,
        register: {
            formal: "51번 က အီးမေးလ်/ကြေညာစာလို လက်တွေ့စာမို့ ယဉ်ကျေးတဲ့ '-습니다' နဲ့ အဆုံးသတ်ရပါတယ်။",
            written: "52번 က ရှင်းလင်းချက်စာမို့ စာရေးဟန် '-ㄴ다/는다' နဲ့ အဆုံးသတ်ရပါတယ်။ '-습니다'၊ '-아요' သုံးရင် အမှတ်လျော့ပါတယ်။",
        },
        hintTitle: "အဆင့် ၂ · အရိပ်အမြွက်",
        direction: "ထည့်ရမည့် အဓိပ္ပာယ်",
        clue: "သဲလွန်စ",
        form: "အဆုံးသတ်ပုံစံ",
        highlightNote: "စာပိုဒ်ထဲမှာ အရောင်ခြယ်ထားတဲ့ စကားလုံးတွေက သဲလွန်စတွေပါ။",
        grammarTitle: "အဆင့် ၃ · အဓိကသဒ္ဒါ",
        endingTitle: "အဆုံးသတ် စည်းမျဉ်း",
        wrong: "မှားသောပုံစံ",
        right: "မှန်သောပုံစံ",
        gradeTitle: "အဆင့် ၄ · အမှတ်နဲ့ ပြင်ဆင်ချက်",
        context: "အကြောင်းအရာနဲ့ ကိုက်ညီမှု",
        corrections: "အဆုံးသတ်·စာလုံးခြား ပြင်ဆင်ချက်",
        noCorrections: "ပြင်စရာ မရှိပါ။",
        corrected: "ပြင်ပြီးအဖြေ",
        advanced: "အဆင့် ၆ အဆင့်မြင့် အသုံးအနှုန်း",
        model: "တရားဝင် နမူနာအဖြေ",
        fit: { good: "ကိုက်ညီ", partial: "တစ်စိတ်တစ်ပိုင်း", poor: "မကိုက်ညီ" },
        nextStep: "နောက်လေ့ကျင့်ရန်",
        loading: "AI နည်းပြ စစ်ကြည့်နေပါတယ်…",
        retry: "ထပ်ကြိုးစားမည်",
    },
};
const EMPTY = { answers: { a: "", b: "" } };
/** Passage with ( ㉠ )/( ㉡ ) blanks drawn as slots and the hint's clue words highlighted. */
function Passage({ text, highlights }) {
    // Place each clue at its first occurrence; drop overlaps so marks never nest.
    const spans = highlights
        .map((h) => ({ ...h, start: text.indexOf(h.text) }))
        .filter((h) => h.start >= 0)
        .sort((x, y) => x.start - y.start)
        .filter((h, i, arr) => i === 0 || h.start >= arr[i - 1].start + arr[i - 1].text.length);
    const renderPlain = (s, key) => s.split(/(\(㉠\)|\(㉡\))/g).map((part, i) => part === "(㉠)" || part === "(㉡)" ? (<span key={`${key}-${i}`} className="wc-blank">
          {part.slice(1, -1)}
        </span>) : (<span key={`${key}-${i}`}>{part}</span>));
    const out = [];
    let pos = 0;
    spans.forEach((h, i) => {
        if (h.start > pos)
            out.push(...renderPlain(text.slice(pos, h.start), `p${i}`));
        out.push(<mark key={`h${i}`} title={h.role} className={cn("wc-hl", TINT[h.blank])}>
        {h.text}
      </mark>);
        pos = h.start + h.text.length;
    });
    out.push(...renderPlain(text.slice(pos), "end"));
    return <p className="wc-passage-text">{out}</p>;
}
function BlankTag({ blank }) {
    return <span className={cn("wc-ptag", TINT[blank])}>{MARK[blank]}</span>;
}
function GradeBlankView({ blank, data, t }) {
    return (<div className="wc-block">
      <div className="wc-row">
        <span className="wc-inline">
          <BlankTag blank={blank}/>
          <span className="wc-strong">{data.studentAnswer || "—"}</span>
        </span>
        <span className="wc-points">{data.points} <small>/ 5</small></span>
      </div>
      <span className="wc-label">① {t.context}</span>
      <p>
        <span className={cn("wc-chip", data.contextFit.level)} style={{ marginRight: 6 }}>{t.fit[data.contextFit.level]}</span>
        {data.contextFit.comment}
      </p>
      <span className="wc-label">② {t.corrections}</span>
      {data.corrections.length ? (<ul className="wc-list">
          {data.corrections.map((c, i) => (<li key={i}>
              <span className="wc-del">{c.from}</span> → <span className="wc-ins">{c.to}</span>
              <span className="wc-small" style={{ display: "block" }}>{c.reason}</span>
            </li>))}
        </ul>) : (<p className="wc-muted">{t.noCorrections}</p>)}
      {data.corrected && data.corrected !== data.studentAnswer && (<p>
          {t.corrected}: <span className="wc-strong">{data.corrected}</span>
        </p>)}
      <span className="wc-label">③ {t.advanced}</span>
      <ul className="wc-list">
        {data.advanced.map((a, i) => (<li key={i}>
            <span className="wc-strong">{a.expression}</span>
            <span className="wc-small" style={{ display: "block" }}>{a.note}</span>
          </li>))}
      </ul>
      <p className="wc-small" style={{ paddingTop: 8, borderTop: "1px solid var(--border)" }}>
        {t.model}: <span className="wc-strong" style={{ color: "var(--text)" }}>{data.modelAnswers.join(" / ")}</span>
      </p>
    </div>);
}
export function WritingClinic({ questions }) {
    const [activeId, setActiveId] = useState(questions[0]?.id);
    const [clinics, setClinics] = useState({});
    const [charts, setCharts] = useState({});
    const [essays, setEssays] = useState({});
    const [lang, setLang] = useState(readLanguage);
    const [pendingStage, setPendingStage] = useState(null);
    const [, startTransition] = useTransition();
    const q = questions.find((item) => item.id === activeId) ?? questions[0];
    if (!q)
        return null;
    const t = TEXT[lang];
    const patch = (fn) => setClinics((prev) => ({ ...prev, [q.id]: fn(prev[q.id] ?? EMPTY) }));
    function pickLanguage(code) {
        setLang(code);
        storeLanguage(code);
    }
    // 회차 ▼ then 문제 ▼: two short dropdowns instead of one pill per question.
    const rounds = [...new Set(questions.map((item) => item.round))].sort((a, b) => b - a);
    const inRound = questions.filter((item) => item.round === q.round).sort((a, b) => a.number - b.number);
    const isGraded = (item) => !!(item.number === 54 ? essays[item.id]?.feedback : item.number === 53 ? charts[item.id]?.grade : clinics[item.id]?.grade);
    const FORMAT = { 51: "실용문", 52: "설명문", 53: "도표 분석", 54: "논술문" };
    function pickRound(round) {
        const same = questions.find((item) => item.round === round && item.number === q.number);
        const next = same ?? questions.find((item) => item.round === round);
        if (next)
            setActiveId(next.id);
    }
    const nav = (<nav aria-label="쓰기 문제" className="wc-nav">
      <SelectField label="회차" value={String(q.round)} onChange={(v) => pickRound(Number(v))}>
        {rounds.map((round) => (<option key={round} value={round}>
            TOPIK II 제{round}회
          </option>))}
      </SelectField>
      <SelectField label="문제" value={q.id} onChange={setActiveId}>
        {inRound.map((item) => (<option key={item.id} value={item.id}>
            {item.number}번 · {FORMAT[item.number] ?? item.format}
            {isGraded(item) ? " · 채점 완료" : ""}
          </option>))}
      </SelectField>
      {isGraded(q) && (<span className="wc-graded">
          <Check size={15} aria-hidden/> 채점 완료
        </span>)}
    </nav>);
    // 54번: prompt + idea memo + 원고지 builder + coach (질문 → 아이디어 → 고급 표현 → 점검).
    if (q.number === 54) {
        const id = q.id;
        return (<div>
        {nav}
        <EssayClinic key={id} q={q} lang={lang} onPickLanguage={pickLanguage} state={essays[id] ?? EMPTY_ESSAY} setState={(fn) => setEssays((prev) => ({ ...prev, [id]: fn(prev[id] ?? EMPTY_ESSAY) }))}/>
      </div>);
    }
    // 53번 has its own workspace: chart + 원고지 builder + four coach steps.
    if (q.number === 53) {
        const id = q.id;
        return (<div>
        {nav}
        <ChartClinic key={id} q={q} lang={lang} onPickLanguage={pickLanguage} state={charts[id] ?? EMPTY_CHART} setState={(fn) => setCharts((prev) => ({ ...prev, [id]: fn(prev[id] ?? EMPTY_CHART) }))}/>
      </div>);
    }
    const c = clinics[q.id] ?? EMPTY;
    const stepReached = c.grade ? 4 : c.grammar ? 3 : c.hint ? 2 : 1;
    function run(stage) {
        if (pendingStage)
            return;
        const id = q.id;
        setPendingStage(stage);
        patch((p) => ({ ...p, error: undefined, ...(stage === "grade" ? { grade: undefined } : {}) }));
        startTransition(async () => {
            const res = await requestCoach(id, stage, { answers: c.answers }, lang);
            setClinics((prev) => {
                const cur = prev[id] ?? EMPTY;
                if ("error" in res)
                    return { ...prev, [id]: { ...cur, error: { stage, message: res.error } } };
                return { ...prev, [id]: { ...cur, [res.stage]: res } };
            });
            setPendingStage(null);
            // On phones the coach sits below the question, so bring the new card into view.
            if (!("error" in res) && window.matchMedia("(max-width: 1023px)").matches)
                scrollToCard(`coach-${stage}`);
        });
    }
    const loadingCard = (stage) => pendingStage === stage && <Loading text={t.loading}/>;
    const errorCard = (stage) => c.error?.stage === stage && <ErrorBox message={c.error.message} retry={t.retry} onRetry={() => run(stage)}/>;
    const canSubmit = !!(c.answers.a.trim() || c.answers.b.trim());
    return (<div>
      {nav}

      <div className="wc-qa">
        {/* Left: the question and the learner's answers */}
        <section aria-labelledby="writing-title" className="wc-card">
          <div className="wc-tags">
            <span className="wc-tag primary">
              {q.number}번 · {q.register === "formal" ? "격식체 -습니다" : "문어체 -ㄴ다/는다"}
            </span>
            <span className="wc-tag">{q.format}</span>
            <span className="wc-meta">{q.source} · {q.points}점</span>
          </div>
          <h2 id="writing-title" className="wc-instr">
            ※ {q.instruction}
          </h2>

          <div className="wc-passage">
            {q.header && <p className="wc-passage-head">{q.header}</p>}
            <Passage text={q.passage} highlights={c.hint?.highlights ?? []}/>
          </div>
          {c.hint && c.hint.highlights.length > 0 && <p className="wc-help">{t.highlightNote}</p>}

          <div className="wc-answers">
            {["a", "b"].map((b) => (<label key={b} className="wc-field">
                <span className="wc-field-label">
                  <BlankTag blank={b}/> 답 쓰기
                </span>
                <input type="text" value={c.answers[b]} maxLength={200} onChange={(e) => {
                const v = e.target.value;
                patch((p) => ({ ...p, answers: { ...p.answers, [b]: v } }));
            }} placeholder={b === "a" ? "㉠에 들어갈 말" : "㉡에 들어갈 말"} className="wc-input"/>
              </label>))}
          </div>

          <div className="wc-actions">
            <button type="button" onClick={() => run("hint")} disabled={!!pendingStage} className="wc-btn line">
              <Lightbulb size={16} aria-hidden/> 도움 요청
            </button>
            <button type="button" onClick={() => run("grammar")} disabled={!!pendingStage} className="wc-btn line">
              <BookOpen size={16} aria-hidden/> 핵심 문법 보기
            </button>
            <button type="button" onClick={() => run("grade")} disabled={!!pendingStage || !canSubmit} className="wc-btn primary wc-push">
              <Send size={16} aria-hidden/> 제출 및 채점
            </button>
          </div>
        </section>

        {/* Right: the step-by-step coach */}
        <aside aria-label={t.coach} className="wc-stack">
          <div className="wc-card tight">
            <div className="wc-card-head">
              <h2 className="wc-h2">
                <Sparkles size={17} aria-hidden/>
                {t.coach}
              </h2>
              <LanguagePicker lang={lang} label={t.explainIn} onPick={pickLanguage}/>
            </div>
            <ol className="wc-steps" aria-label="학습 단계">
              {t.steps.map((label, i) => (<li key={label} aria-current={i + 1 === stepReached ? "step" : undefined} data-state={i + 1 < stepReached ? "done" : i + 1 === stepReached ? "now" : "todo"}>
                  <span className="wc-step-n">{i + 1 < stepReached ? <Check size={12} aria-hidden/> : i + 1}</span>
                  {label}
                </li>))}
            </ol>
          </div>

          <Card icon={<PenLine size={17} aria-hidden/>} title={t.startTitle}>
            <p>{t.start(q.number)}</p>
            <p className="wc-callout">{t.register[q.register]}</p>
          </Card>

          {loadingCard("hint")}
          {errorCard("hint")}
          {c.hint && (<Card id="coach-hint" icon={<Lightbulb size={17} aria-hidden/>} title={t.hintTitle}>
              {["a", "b"].map((b) => (<div key={b} className="wc-block">
                  <BlankTag blank={b}/>
                  <dl className="wc-list">
                    <div>
                      <dt className="wc-label">{t.direction}</dt>
                      <dd>{c.hint.blanks[b].direction}</dd>
                    </div>
                    <div>
                      <dt className="wc-label">{t.clue}</dt>
                      <dd>{c.hint.blanks[b].clue}</dd>
                    </div>
                    <div>
                      <dt className="wc-label">{t.form}</dt>
                      <dd>{c.hint.blanks[b].formHint}</dd>
                    </div>
                  </dl>
                  {c.hint.highlights.filter((h) => h.blank === b).length > 0 && (<ul className="wc-chips">
                      {c.hint.highlights
                        .filter((h) => h.blank === b)
                        .map((h) => (<li key={h.text} className={cn("wc-ptag", TINT[b])} style={{ fontWeight: 500 }} title={h.role}>
                            {h.text}
                          </li>))}
                    </ul>)}
                </div>))}
            </Card>)}

          {loadingCard("grammar")}
          {errorCard("grammar")}
          {c.grammar && (<Card id="coach-grammar" icon={<BookOpen size={17} aria-hidden/>} title={t.grammarTitle}>
              {c.grammar.patterns.map((p) => (<div key={p.pattern} className="wc-block">
                  <p className="wc-inline">
                    <span className="wc-accent">{p.pattern}</span>
                    {p.useFor !== "both" ? <BlankTag blank={p.useFor}/> : <span className="wc-small">㉠ ㉡</span>}
                  </p>
                  <p>{p.meaning}</p>
                  {p.fit && <p className="wc-muted">{p.fit}</p>}
                  <p>
                    {p.example}
                    <span className="wc-small" style={{ display: "block" }}>{p.exampleMeaning}</span>
                  </p>
                </div>))}
              <div className="wc-block">
                <span className="wc-label">{t.endingTitle}</span>
                <p className="wc-strong">{c.grammar.ending.style}</p>
                <p>{c.grammar.ending.rule}</p>
                <p>
                  <span className="wc-small">{t.wrong}</span> <span className="wc-del">{c.grammar.ending.wrong}</span>
                  <span className="wc-muted" style={{ margin: "0 6px" }}>→</span>
                  <span className="wc-small">{t.right}</span>{" "}
                  <span className="wc-ins">{c.grammar.ending.right}</span>
                </p>
              </div>
            </Card>)}

          {loadingCard("grade")}
          {errorCard("grade")}
          {c.grade && (<Card id="coach-grade" icon={<Check size={17} aria-hidden/>} title={t.gradeTitle}>
              <p className="wc-score">
                {c.grade.score}<small>/ {c.grade.maxScore}</small>
              </p>
              <GradeBlankView blank="a" data={c.grade.blanks.a} t={t}/>
              <GradeBlankView blank="b" data={c.grade.blanks.b} t={t}/>
              <p>{c.grade.overall.summary}</p>
              <p className="wc-callout">
                {t.nextStep}: {c.grade.overall.nextStep}
              </p>
              <button type="button" onClick={() => patch(() => EMPTY)} className="wc-btn ghost">
                <RotateCcw size={14} aria-hidden/> 처음부터 다시
              </button>
            </Card>)}
        </aside>
      </div>
    </div>);
}
