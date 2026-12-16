import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import Sidebar from "../../components/Sidebar";
import DrillFlow from "./DrillFlow";
import { useTopikPractice } from "./useTopikPractice";
import { toAsciiDigits, clampQuestion, selectAll, keepSelection } from "./questionNumber";
import { MAX_NEW_PER_SET, levelAdvice, setsFor } from "./drillPlan";
import "./smartDrill.css";

// TOPIK Hub › Smart Drill. One page, two steps:
//  1. Set up: the target level, the exam section and the question numbers (1~50, or 51~54 for writing), then Start.
//  2. Drill: DrillFlow runs ① AI 변형 → ② 약점 반복. Every wrong answer comes back in a new round until all are right.
// Opening ?domain=&start=&end= (the "practise this type" link on a wrong past-exam answer) starts that drill straight away.

const LEVELS = [
  { id: "medium", label: "Level 3~4" },
  { id: "hard", label: "Level 5~6" },
];
const PER_NUMBER = [1, 2, 3];
const SKILL_LIMITS = { reading: [1, 50], listening: [1, 50], writing: [51, 54] };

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
          {o.label}
        </button>
      ))}
    </div>
  );
}

// The question numbers as one tap each. Shows the chosen range in the filled colour.
function NumberGrid({ min, max, from, to, onPick }) {
  const numbers = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <div className="sd-numgrid" role="group" aria-label="Question numbers" data-testid="number-grid">
      {numbers.map(n => (
        <button key={n} type="button" aria-label={`Question ${n}`} aria-pressed={n >= from && n <= to} onClick={() => onPick(n)}>
          {n}
        </button>
      ))}
    </div>
  );
}

export default function SmartDrill() {
  const location = useLocation();
  const navigate = useNavigate();
  // The number in the address (?domain=&start=&end=) is read once when the page opens
  const [fromLink] = useState(() => drillFromQuery(location.search));
  const base = useTopikPractice({ initial: { domain: fromLink?.domain || "reading", start: "1", end: "25" } });
  // Level 5~6 is the default; picking a level again does not unselect it
  const practice = { ...base, level: base.level || "hard" };
  const { domains, domain, setDomain, startQuestion, endQuestion, setQuestionStart, setQuestionEnd, setLevel } = practice;
  const level = practice.level;
  const levelInfo = LEVELS.find(l => l.id === level) || LEVELS[1];

  const [perNumber, setPerNumber] = useState(1);
  const paramsFor = ({ domain: d, start, end, exclude }) => ({
    domain: d, start: Number(start), end: Number(end),
    difficulty: level, language: practice.langCode || "en",
    ...(perNumber > 1 ? { perNumber } : {}), ...(exclude?.length ? { exclude } : {}),
  });
  // The drill that is running (null while the setup is shown), and the sets a long range runs as
  const [drillParams, setDrillParams] = useState(() => (fromLink ? paramsFor(fromLink) : null));
  const [plan, setPlan] = useState(null);
  const drillFor = target => {
    const sets = setsFor(target.start, target.end, perNumber);
    const first = sets[0] || { start: Number(target.start), end: Number(target.end) };
    setPlan(sets.length > 1 ? { sets, index: 0 } : null);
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

  const skills = domains.map(s => ({
    id: s.key, label: s.label,
    min: s.minQuestion ?? SKILL_LIMITS[s.key]?.[0] ?? 1,
    max: s.maxQuestion ?? SKILL_LIMITS[s.key]?.[1] ?? 50,
  }));
  const skill = skills.find(s => s.id === domain) || skills[0];

  const startNumber = Number(startQuestion);
  const endNumber = Number(endQuestion);
  let error = "";
  if (startQuestion === "" || endQuestion === "") error = "Enter both question numbers.";
  else if (startNumber < skill.min || endNumber > skill.max) error = `${skill.label} questions are numbered ${skill.min}~${skill.max}.`;
  else if (startNumber > endNumber) error = "The first number must be less than or equal to the last.";
  const count = error ? 0 : (endNumber - startNumber + 1) * perNumber;
  const sets = error ? [] : setsFor(startNumber, endNumber, perNumber);
  const advice = error ? null : levelAdvice(level, skill.id, startNumber, endNumber);

  // a recommended range: the section first (it resets the range), then its numbers
  const applyRange = (d, start, end) => {
    if (d !== domain) setDomain(d);
    setQuestionStart(String(start));
    setQuestionEnd(String(end));
  };

  // One tap picks a number. A tap on a second number makes the range between the two. A tap after that starts again.
  const pickNumber = n => {
    const single = startQuestion !== "" && startQuestion === endQuestion ? Number(startQuestion) : null;
    if (single !== null && n !== single) {
      setQuestionStart(String(Math.min(single, n)));
      setQuestionEnd(String(Math.max(single, n)));
    } else {
      setQuestionStart(String(n));
      setQuestionEnd(String(n));
    }
  };

  const rangeBox = (key, value, setValue, fallback) => (
    <label className="sd-range-box">
      <span>{key === "start" ? "From" : "To"}</span>
      <input type="text" inputMode="numeric" autoComplete="off" className="sd-input"
        aria-label={key === "start" ? "Start question" : "End question"} aria-invalid={Boolean(error)}
        data-testid={`range-${key}`} value={value}
        onFocus={selectAll} onMouseUp={keepSelection}
        onChange={e => setValue(toAsciiDigits(e.target.value))}
        onBlur={() => setValue(clampQuestion(value, skill.min, skill.max, fallback))} />
    </label>
  );

  const setup = (
    <section className="sd-card sd-setup" aria-label="Practice setup">
      <div className="sd-setup-row">
        <div>
          <p className="sd-field-label">Target level</p>
          <Segmented label="Target level" testId="level-picker" value={level} onChange={setLevel} options={LEVELS} />
        </div>
        <div>
          <p className="sd-field-label">Section</p>
          <Segmented label="Exam section" testId="domain-picker" value={skill.id} onChange={setDomain}
            options={skills.map(s => ({ id: s.id, label: s.label }))} />
        </div>
      </div>

      <div data-testid="question-span-picker">
        <div className="sd-field-head">
          <p className="sd-field-label">Question numbers <small>Q{skill.min}~Q{skill.max}</small></p>
          <div className="sd-range">
            {rangeBox("start", startQuestion, setQuestionStart, skill.min)}
            <span className="sd-tilde" aria-hidden="true">~</span>
            {rangeBox("end", endQuestion, setQuestionEnd, skill.max)}
          </div>
        </div>
        <NumberGrid min={skill.min} max={skill.max} from={startNumber} to={endNumber} onPick={pickNumber} />
        {error && <p className="sd-help" role="alert">{error}</p>}
        {advice && (
          <div className="sd-notice" data-testid="level-advice">
            {advice.why}
            <button type="button" className="sd-link" onClick={() => applyRange(skill.id, advice.start, advice.end)}>
              Use {span(advice.start, advice.end)}
            </button>
          </div>
        )}
      </div>

      <div>
        <p className="sd-field-label">Questions per number</p>
        <Segmented label="Questions per number" testId="per-number" value={perNumber} onChange={setPerNumber}
          options={PER_NUMBER.map(n => ({ id: n, label: String(n) }))} />
      </div>

      <div className="sd-footer">
        <div className="sd-summary">
          <p>
            <b>{levelInfo.label}</b> · {skill.label} · {error ? "—" : span(startNumber, endNumber)}
            {!error && <> · <b>{count} question{count > 1 ? "s" : ""}</b></>}
          </p>
          {sets.length > 1 && (
            <p className="sd-sets" data-testid="set-plan">
              Runs as {sets.length} sets: {sets.map(s => span(s.start, s.end)).join(" · ")}.
              <span className="sd-set-cap"> Max {MAX_NEW_PER_SET} new per set.</span>
            </p>
          )}
        </div>
        <button type="button" className="sd-btn primary" disabled={!!error}
          onClick={() => drillFor({ domain: skill.id, start: startQuestion, end: endQuestion })}>
          Start Smart Practice
        </button>
      </div>
    </section>
  );

  return (
    <div className="sd-layout">
      <Sidebar />
      <main className="sd-main">
        <div className="sd-page">
          <header className="sd-head">
            <h1 className="sd-h1">Smart Drill</h1>
            <p className="sd-sub">Choose question numbers, then keep drilling until every answer is right.</p>
          </header>
          {drillParams
            ? <DrillFlow key={JSON.stringify(drillParams)} params={drillParams} onExit={exitDrill} levelLabel={levelInfo.label}
                set={plan ? { index: plan.index, total: plan.sets.length } : null}
                nextSet={nextSet} onNextSet={runNextSet} />
            : setup}
        </div>
      </main>
    </div>
  );
}
