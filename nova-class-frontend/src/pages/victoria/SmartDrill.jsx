import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Sidebar from "../../components/Sidebar";
import Icon from "../../components/Icon";
import { QuizMode } from "./KMate";
import DrillFlow from "./DrillFlow";
import { useTopikPractice, practiceFocus } from "./useTopikPractice";
import { toAsciiDigits, clampQuestion, selectAll, keepSelection } from "./questionNumber";
import { LEVEL_FOCUS, MAX_NEW_PER_SET, levelAdvice, setsFor } from "./drillPlan";
import "./smartDrill.css";

// TOPIK Hub › Smart Drill, built on three parts:
//  1. Target level (the bar on top): sets how hard the AI questions are and how their explanations are written, which range
//     the student should focus on, and stays fixed while a drill runs.
//  2. Practice by number (left): a section and a number range; "Start Smart Practice" runs ① AI 변형 → ② 약점 반복 (DrillFlow).
//     A range that needs more new questions than one request may write runs as sets, one after another.
//  3. 약한 부분 (right): the question types, numbers and past-exam points the student misses, each one click from practice.
// Opening the page with ?domain=&start=&end= (the "practise this type" link on a wrong past-exam answer) starts that drill.

const LEVELS = [
  { id: "medium", label: "Level 3~4", sub: "중급" },
  { id: "hard", label: "Level 5~6", sub: "고급" },
];
const PER_NUMBER = [1, 2, 3];

// The level's score plan. TOPIK II is 300 points (listening 100, reading 100, writing 100); Level 3 starts at 120, Level 4
// at 150, Level 5 at 190 and Level 6 at 230. Each reading / listening question is worth 2 points.
const TIPS = {
  medium: {
    title: "TOPIK Level 3~4 Master Tip",
    goal: "Aim for 120~150 / 300. Get the easy half right and take part marks on the rest.",
    ai: "AI questions use everyday and some formal topics, and explanations name the clue and grammar in plain words.",
    lines: [
      ["Reading", "Q1~25 all correct (50 pts), then about half of Q26~38."],
      ["Listening", "Q1~20 all correct (40 pts), then most of Q21~30."],
      ["Writing", "Finish Q51~52 (20 pts) and write something for Q53."],
    ],
  },
  hard: {
    title: "TOPIK Level 5~6 Master Tip",
    goal: "Aim for 190~230 / 300. The long passages decide the level.",
    ai: "AI questions use abstract, formal topics with options that differ in one nuance, and explanations point to that nuance.",
    lines: [
      ["Reading", "Q1~38 almost all correct, and at least 8 of Q39~50. Keep 15 minutes for the last passages."],
      ["Listening", "Q1~30 all correct, and at least 14 of Q31~50."],
      ["Writing", "Q51~52 full marks, Q53 about 200 characters, and a clear Q54 essay."],
    ],
  },
};

const SKILL_ICON_BY_KEY = { reading: "book", listening: "headphones", writing: "pencil" };
const SKILL_LIMITS = { reading: [1, 50], listening: [1, 50], writing: [51, 54] };
const DOMAIN_KO = { reading: "읽기", listening: "듣기", writing: "쓰기" };
const SOURCE_LABEL = { exam: "기출", quiz: "연습" };

/** ?domain=reading&start=13&end=13 -> drill settings, or null. */
function drillFromQuery(search) {
  const q = new URLSearchParams(search);
  const domain = q.get("domain");
  const start = Number(q.get("start")), end = Number(q.get("end") || q.get("start"));
  const [min, max] = SKILL_LIMITS[domain] || [];
  if (!min || !Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) return null;
  const exclude = (q.get("exclude") || "").split(",").map(s => s.trim()).filter(Boolean);
  return { domain, start, end, ...(exclude.length ? { exclude } : {}) };
}

const span = (a, b) => (a === b ? `Q${a}` : `Q${a}~${b}`);

function Segmented({ label, options, value, onChange, testId, disabled }) {
  return (
    <div className="sd-seg" role="group" aria-label={label} data-testid={testId}>
      {options.map(o => (
        <button key={o.id} type="button" aria-pressed={value === o.id} disabled={disabled} onClick={() => onChange(o.id)}>
          {o.label}{o.sub && <small>{o.sub}</small>}
        </button>
      ))}
    </div>
  );
}

export default function SmartDrill() {
  const location = useLocation();
  const navigate = useNavigate();
  // "이 유형 AI 문제로 연습하기" on a wrong past-exam answer opens this page with the number in the address (?domain=&start=&end=):
  // that drill starts straight away, read once when the page opens
  const [fromLink] = useState(() => drillFromQuery(location.search));
  const base = useTopikPractice({ initial: { domain: fromLink?.domain || "reading", start: "1", end: "25" } });
  // Level 5~6 is chosen from the start; picking a level again does not unselect it
  const practice = { ...base, level: base.level || "hard" };
  const { weak, domains, domain, setDomain, startQuestion, endQuestion, setQuestionStart, setQuestionEnd } = practice;
  const level = practice.level;
  const levelInfo = LEVELS.find(l => l.id === level);

  const tip = TIPS[level] || TIPS.hard;
  const [followup, setFollowup] = useState(null);                 // { weaknesses } while a retake is running
  const [session, setSession] = useState(0);                      // a new key restarts the quiz card
  const [perNumber, setPerNumber] = useState(1);
  // The drill that "Start Smart Practice" runs (① AI 변형 → ② 약점 반복); null while the settings card is shown
  const paramsFor = ({ domain: d, start, end, exclude }) => ({
    domain: d, start: Number(start), end: Number(end),
    difficulty: level, language: practice.langCode || "en",
    ...(perNumber > 1 ? { perNumber } : {}), ...(exclude?.length ? { exclude } : {}),
  });
  const [drillParams, setDrillParams] = useState(() => (fromLink ? paramsFor(fromLink) : null));
  // the sets a long range runs as: { sets: [{start, end}], index } (one set when the range fits in one request)
  const [plan, setPlan] = useState(null);
  const drillFor = target => {
    const sets = setsFor(target.start, target.end, perNumber);
    const first = sets[0] || { start: Number(target.start), end: Number(target.end) };
    setPlan(sets.length > 1 ? { domain: target.domain, sets, index: 0 } : null);
    setDrillParams(paramsFor({ ...target, ...first }));
  };
  const nextSet = plan && plan.index + 1 < plan.sets.length ? plan.sets[plan.index + 1] : null;
  const runNextSet = () => {
    if (!nextSet) return;
    setPlan(p => ({ ...p, index: p.index + 1 }));
    setDrillParams(prev => ({ ...prev, start: nextSet.start, end: nextSet.end }));
  };
  const exitDrill = () => { setDrillParams(null); setPlan(null); };
  // the link's numbers are used once: clear them from the address so a reload or "back" does not start it again
  useEffect(() => {
    if (location.search && drillFromQuery(location.search)) navigate(location.pathname, { replace: true });
  }, [location.search, location.pathname, navigate]);

  // the 약한 부분 practice buttons run the quiz card, so they leave a running drill
  const runQuiz = next => { exitDrill(); setFollowup(next); setSession(n => n + 1); };

  const skills = domains.map(s => {
    const [min, max] = [s.minQuestion ?? SKILL_LIMITS[s.key]?.[0] ?? 1, s.maxQuestion ?? SKILL_LIMITS[s.key]?.[1] ?? 50];
    return { id: s.key, icon: SKILL_ICON_BY_KEY[s.key] || "book", label: s.label, sub: s.ko, min, max };
  });
  const skill = skills.find(s => s.id === domain) || skills[0];
  const skillLabel = key => skills.find(s => s.id === key)?.label || key;

  const missed = (weak?.weaknesses || []).filter(w => w.wrong > 0);
  const missedNumbers = weak?.missedNumbers || [];                   // exam numbers answered wrongly, most-missed first
  const weakTypes = (weak?.weakTypes || []).filter(t => t.wrong > 0).slice(0, 3);
  const examPoints = missed.filter(w => w.source === "exam").slice(0, 4);   // question types missed in 기출 exams
  // practice points are the same mistakes as the numbers, so they are listed only when there are no numbers to show
  const quizPoints = missedNumbers.length ? [] : missed.filter(w => w.source !== "exam").slice(0, 4);
  const toReview = missedNumbers.length || missed.length;
  const avgScore = weak ? Math.round(weak.averageScore || 0) : 0;

  const startNumber = Number(startQuestion);
  const endNumber = Number(endQuestion);
  let error = "";
  if (startQuestion === "" || endQuestion === "") error = "Enter both question numbers.";
  else if (startNumber < skill.min || endNumber > skill.max) error = `${skill.label} questions are numbered ${skill.min}~${skill.max}.`;
  else if (startNumber > endNumber) error = "Start number must be less than or equal to the end number.";
  const count = error ? 0 : (endNumber - startNumber + 1) * perNumber;
  const sets = error ? [] : setsFor(startNumber, endNumber, perNumber);
  const advice = error ? null : levelAdvice(level, skill.id, startNumber, endNumber);

  // a recommended range: the section first (it resets the range), then its numbers
  const applyRange = (d, start, end) => {
    if (d !== domain) setDomain(d);
    setQuestionStart(String(start));
    setQuestionEnd(String(end));
  };

  const retake = () => runQuiz({ weaknesses: missed.slice(0, 4).map(practiceFocus) });

  // practise ONE missed point again: the model writes this many new questions of the same pattern
  const [repeats, setRepeats] = useState({});                      // row key -> how many questions
  const practiceOne = (w, key) => runQuiz({ weaknesses: [practiceFocus(w)], count: repeats[key] || 5 });
  // practise ONE missed exam number again: new questions written in the pattern of that number
  const practiceNumber = (m, key) => runQuiz({ number: { domain: m.domain, number: m.number }, count: repeats[key] || 5 });

  const repeatSelect = (key, label) => (
    <select className="sd-select" aria-label={`Questions to practise: ${label}`} value={repeats[key] || 5}
      onChange={e => setRepeats(r => ({ ...r, [key]: Number(e.target.value) }))}>
      {[3, 5, 8].map(n => <option key={n} value={n}>{n} Qs</option>)}
    </select>
  );

  const pointRows = (points, testId) => (
    <ul className="sd-list" data-testid={testId}>
      {points.map(w => {
        const key = `${w.source}|${w.weakness}`;
        return (
          <li key={key} className="sd-row">
            <span className={`sd-src ${w.source === "exam" ? "exam" : ""}`}>{SOURCE_LABEL[w.source] || "연습"}</span>
            <div className="sd-row-main">
              <b title={w.weakness}>{w.weakness}</b>
              <small>{w.skillArea ? `${DOMAIN_KO[w.skillArea] || w.skillArea} · ` : ""}{w.wrong} wrong · {w.accuracy}% correct</small>
            </div>
            <div className="sd-act">
              {repeatSelect(key, w.weakness)}
              <button type="button" className="sd-btn line small" onClick={() => practiceOne(w, key)}>Practice</button>
            </div>
          </li>
        );
      })}
    </ul>
  );

  const renderSettings = () => (
    <section className="sd-card">
      <div className="sd-card-head">
        <div>
          <h2 className="sd-h2"><Icon name="target" size={18} /> Practice by question number</h2>
          <p className="sd-note">Pick a section and a range. AI writes new questions in the pattern of each number.</p>
        </div>
      </div>

      <div className="sd-form">
        <div>
          <p className="sd-field-label">Exam section</p>
          <div className="sd-options" role="group" aria-label="Exam section" data-testid="domain-picker">
            {skills.map(s => (
              <button key={s.id} type="button" className="sd-option" aria-pressed={skill.id === s.id} onClick={() => setDomain(s.id)}>
                <Icon name={s.icon} size={20} />
                <span><b>{s.label}</b><small>{s.sub}</small></span>
              </button>
            ))}
          </div>
        </div>

        <div data-testid="question-span-picker">
          <p className="sd-field-label">Question range <small>Available: Q{skill.min} ~ Q{skill.max}</small></p>
          <div className="sd-range">
            {[
              ["start", "From", startQuestion, setQuestionStart, skill.min],
              ["end", "To", endQuestion, setQuestionEnd, skill.max],
            ].map(([key, label, value, setValue, fallback], i) => (
              <div key={key} style={{ display: "contents" }}>
                {i === 1 && <span className="sd-tilde" aria-hidden="true">~</span>}
                <label>
                  <span>{label}</span>
                  <input type="text" inputMode="numeric" autoComplete="off" className="sd-input"
                    aria-label={key === "start" ? "Start question" : "End question"} aria-invalid={Boolean(error)}
                    data-testid={`range-${key}`} value={value}
                    onFocus={selectAll} onMouseUp={keepSelection}
                    onChange={e => setValue(toAsciiDigits(e.target.value))}
                    onBlur={() => setValue(clampQuestion(value, skill.min, skill.max, fallback))} />
                </label>
              </div>
            ))}
          </div>
          <p className={`sd-help${error ? " bad" : ""}`} role={error ? "alert" : undefined}>
            {error || "Questions are numbered as in the official TOPIK II paper."}
          </p>
          {advice && (
            <div className="sd-notice warn" data-testid="level-advice">
              <Icon name="target" size={16} />
              <p>
                {advice.why}
                <button type="button" className="sd-link" onClick={() => applyRange(skill.id, advice.start, advice.end)}>
                  Use {span(advice.start, advice.end)}
                </button>
              </p>
            </div>
          )}
        </div>

        <div>
          <p className="sd-field-label">Questions per number <small>New AI questions for each number</small></p>
          <Segmented label="Questions per number" testId="per-number" value={perNumber} onChange={setPerNumber}
            options={PER_NUMBER.map(n => ({ id: n, label: String(n) }))} />
        </div>

        <div className="sd-summary">
          <p>
            <b>{levelInfo.label}</b> · {skill.label} · Q{startQuestion || "?"}~Q{endQuestion || "?"}
            {!error && <> · <b>{count} question{count > 1 ? "s" : ""}</b></>}
          </p>
          {sets.length > 1 && (
            <p className="sd-sets" data-testid="set-plan">
              AI writes up to {MAX_NEW_PER_SET} new questions at a time, so this runs as {sets.length} sets:{" "}
              {sets.map(s => span(s.start, s.end)).join(" · ")}. The next set starts when you finish one.
            </p>
          )}
        </div>

        <button type="button" className="sd-btn primary block" disabled={!!error}
          onClick={() => { if (!error) drillFor({ domain: skill.id, start: startQuestion, end: endQuestion }); }}>
          Start Smart Practice
        </button>
      </div>
    </section>
  );

  const hasWeak = weakTypes.length || missedNumbers.length || examPoints.length || quizPoints.length;

  return (
    <div style={{ display: "flex", minHeight: "100vh", background: "var(--bg)" }}>
      <Sidebar />
      <main style={{ marginLeft: "var(--sidebar-w)", flex: 1, minWidth: 0, padding: "34px 40px 64px", boxSizing: "border-box" }}>
        <div className="sd-page">
          <header className="sd-head">
            <h1 className="sd-h1">Smart Drill</h1>
            <p className="sd-sub">Pick a range of TOPIK II numbers. AI writes a new question for each, then drills the question types you miss.</p>
          </header>

          {/* 1. Target level: decides question difficulty, explanation style and the range to focus on */}
          <section className="sd-levelbar" aria-label="Target level">
            <div className="sd-levelbar-pick">
              <p className="sd-field-label" style={{ margin: 0 }}>Target level</p>
              <Segmented label="Target level" testId="level-picker" value={level} onChange={base.setLevel}
                options={LEVELS} disabled={!!drillParams} />
            </div>
            <p className="sd-levelbar-text">
              {drillParams
                ? <>This drill runs at <b>{levelInfo.label}</b>. Press 처음부터 or finish it to change the level.</>
                : <><b>{tip.goal}</b> {tip.ai}</>}
            </p>
          </section>

          <div className="sd-grid">
            <div className="sd-col">
              {drillParams
                ? <DrillFlow key={JSON.stringify(drillParams)} params={drillParams} onExit={exitDrill}
                    levelLabel={levelInfo.label}
                    set={plan ? { index: plan.index, total: plan.sets.length } : null}
                    nextSet={nextSet} onNextSet={runNextSet} />
                : <QuizMode key={session} practice={practice} followup={followup} simple renderSettings={renderSettings} />}
            </div>

            <aside className="sd-col">
              {/* 2. 약한 부분: every weak spot, from drills, practice and 기출 exams, one click from practice at the target level */}
              <section className="sd-card" data-testid="weak-areas">
                <div className="sd-card-head">
                  <div>
                    <h2 className="sd-h2"><Icon name="hub" size={18} /> 약한 부분</h2>
                    <p className="sd-note">What you miss most · practised at {levelInfo.label}</p>
                  </div>
                  <span className={`sd-count${toReview ? "" : " zero"}`}>{toReview} to review</span>
                </div>

                {!hasWeak && (
                  <p className="sd-empty">{weak?.attempts ? "No weak spots yet. Keep practising." : "Answer some drill or past-exam questions and the parts you miss will show here."}</p>
                )}

                {weakTypes.length > 0 && (
                  <div className="sd-group" data-testid="weak-types">
                    <h3 className="sd-group-h">Question types <small>drills the whole type</small></h3>
                    <ul className="sd-list">
                      {weakTypes.map(t => (
                        <li key={`${t.domain}:${t.typeKey}`} className="sd-row">
                          <div className="sd-row-main">
                            <b title={t.label}>{t.label}</b>
                            <small>{DOMAIN_KO[t.domain] || t.domain} {t.start === t.end ? `${t.start}번` : `${t.start}~${t.end}번`} · {t.wrong} wrong of {t.asked} ({t.accuracy}%)</small>
                          </div>
                          <button type="button" className="sd-btn line small" onClick={() => { setDomain(t.domain); drillFor(t); }}
                            aria-label={`Drill ${t.label}`}>Drill</button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {missedNumbers.length > 0 && (
                  <div className="sd-group">
                    <h3 className="sd-group-h">Question numbers <small>new questions of that number</small></h3>
                    <ul className="sd-list" data-testid="missed-numbers">
                      {missedNumbers.slice(0, 5).map(m => {
                        const key = `${m.domain}|${m.number}`;
                        return (
                          <li key={key} className="sd-row">
                            <span className="sd-num">Q{m.number}</span>
                            <div className="sd-row-main">
                              <b>{skillLabel(m.domain)} Q{m.number}</b>
                              <small>{m.wrong} wrong · {m.accuracy}% correct</small>
                            </div>
                            <div className="sd-act">
                              {repeatSelect(key, `${m.domain} Q${m.number}`)}
                              <button type="button" className="sd-btn line small" onClick={() => practiceNumber(m, key)}>Practice</button>
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {examPoints.length > 0 && (
                  <div className="sd-group">
                    <h3 className="sd-group-h">From past exams <small>기출에서 틀린 유형</small></h3>
                    {pointRows(examPoints, "exam-points")}
                  </div>
                )}

                {quizPoints.length > 0 && (
                  <div className="sd-group">
                    <h3 className="sd-group-h">From practice <small>points you missed</small></h3>
                    {pointRows(quizPoints, "quiz-points")}
                  </div>
                )}

                <div className="sd-card-foot">
                  <button type="button" className="sd-btn line block" onClick={retake} disabled={missed.length === 0}>
                    <Icon name="refresh" size={16} /> Retake Missed Questions
                  </button>
                </div>
              </section>

              {/* 3. the target level's plan, with its focus range one click away */}
              <section className="sd-card sd-tip" data-testid="level-guide">
                <h2 className="sd-h2" style={{ marginBottom: "10px" }}><Icon name="idea" size={18} /> {tip.title}</h2>
                <p className="sd-tip-goal">{tip.goal}</p>
                <dl>
                  {tip.lines.map(([label, text]) => (
                    <div key={label} style={{ display: "contents" }}><dt>{label}</dt><dd>{text}</dd></div>
                  ))}
                </dl>
                <div className="sd-focus-ranges">
                  <p className="sd-label">Focus range for {levelInfo.label}</p>
                  <div className="sd-chips">
                    {Object.entries(LEVEL_FOCUS[level] || {}).map(([d, f]) => (
                      <button key={d} type="button" className="sd-chip-btn" disabled={!!drillParams}
                        aria-label={`Focus range ${DOMAIN_KO[d]} ${span(f.start, f.end)}`} onClick={() => applyRange(d, f.start, f.end)}>
                        {DOMAIN_KO[d]} {span(f.start, f.end)}
                      </button>
                    ))}
                  </div>
                </div>
              </section>

              {/* the server keeps one running average, not a list of past sets */}
              <section className="sd-card">
                <div className="sd-card-head">
                  <h2 className="sd-h2"><Icon name="bar-chart" size={18} /> Recent Activity</h2>
                  <span className="sd-note">{weak?.attempts || 0} quiz{weak?.attempts === 1 ? "" : "zes"}</span>
                </div>
                {weak?.attempts ? (
                  <div>
                    <div className="sd-meter-row"><span>Average score</span><b>{avgScore}%</b></div>
                    <div className="sd-meter" role="img" aria-label={`Average score ${avgScore}%`}>
                      <i style={{ transform: `scaleX(${Math.max(0, Math.min(100, avgScore)) / 100})` }} />
                    </div>
                  </div>
                ) : (
                  <p className="sd-empty">Finish a practice set and your score shows here.</p>
                )}
              </section>
            </aside>
          </div>
        </div>
      </main>
    </div>
  );
}
