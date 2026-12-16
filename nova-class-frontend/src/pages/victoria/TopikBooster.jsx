import { Fragment, useState } from "react";
import Sidebar from "../../components/Sidebar";
import { useLang } from "../../LanguageContext";
import { BOOSTER, SKILLS, TIP_KINDS, GENERAL_TIP, GUIDES } from "./boosterData";
import { subOf, stepsOf, tipOf, kindLabel, guideOf, generalTipOf } from "./boosterText";
import Icon from "../../components/Icon";

// TOPIK Hub › TOPIK Booster: one collapsible box per TOPIK II question type. Opening a box shows a step-by-step solving
// guide and tips (Context First, Tense Check, Grammar Nuance, Time Limit, Watch Out). The text follows the
// language chosen in Settings (Burmese, otherwise English).
const UI = {
  en: { title: "TOPIK Booster", intro: "Quick solving guides for the main TOPIK II question types. Open a box to see the steps and the expert tips.", all: "All", steps: "How to solve it", tips: "Expert tips", min: "min", target: s => `Target: ${s >= 120 ? `${Math.round(s / 60)} min` : `${s} sec`} per question`, question: "Q" },
  my: { title: "TOPIK Booster", intro: "TOPIK II အဓိကမေးခွန်းအမျိုးအစားတွေအတွက် မြန်မြန်ဖြေနည်း လမ်းညွှန်ပါ။ အကွက်ကိုဖွင့်ပြီး အဆင့်တွေနဲ့ ကျွမ်းကျင်သူ အကြံပြုချက်တွေကို ကြည့်ပါ။", all: "အားလုံး", steps: "ဖြေနည်း အဆင့်ဆင့်", tips: "ကျွမ်းကျင်သူ အကြံပြုချက်", min: "မိနစ်", target: s => `ပစ်မှတ်: မေးခွန်းတစ်ခုကို ${s >= 120 ? `${Math.round(s / 60)} မိနစ်` : `${s} စက္ကန့်`}`, question: "မေး" },
  vi: { title: "TOPIK Booster", intro: "Hướng dẫn giải nhanh cho các dạng câu hỏi chính của TOPIK II. Mở từng ô để xem các bước và mẹo của chuyên gia.", all: "Tất cả", steps: "Cách giải", tips: "Mẹo của chuyên gia", min: "phút", target: s => `Mục tiêu: ${s >= 120 ? `${Math.round(s / 60)} phút` : `${s} giây`} mỗi câu`, question: "Câu" },
  ko: { title: "TOPIK Booster", intro: "TOPIK II 주요 문제 유형별 빠른 풀이 가이드입니다. 상자를 열어 풀이 순서와 전문가 팁을 확인하세요.", all: "전체", steps: "풀이 방법", tips: "전문가 팁", min: "분", target: s => `목표: 문제당 ${s >= 120 ? `${Math.round(s / 60)}분` : `${s}초`}`, question: "문" },
};

// A card above the question types of a skill: an optional time table and a numbered list of key habits.
function GuideCard({ guide, lang }) {
  const ui = UI[lang] || UI.en;
  const text = guideOf(guide, lang);
  return (
    <section style={b.guide} data-testid="booster-guide" data-guide={guide.id}>
      <h3 style={b.guideTitle}><Icon name={guide.icon} size={18} /> {text.title}</h3>
      {guide.table && (
        <table style={b.table} data-testid="guide-table">
          <thead><tr>{text.head.map(h => <th key={h} style={b.th}>{h}</th>)}</tr></thead>
          <tbody>
            {guide.table.rows.map(([, minutes], i) => (
              <tr key={i}><td style={b.td}>{text.rows[i]}</td><td style={b.td}>~ {minutes} {ui.min}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {text.listTitle && <h4 style={b.h}>{text.listTitle}</h4>}
      <ol style={b.steps}>
        {text.list.map((line, i) => (
          <li key={i} style={b.step}>{text.leads[i] && <strong>{text.leads[i]} – </strong>}{line}</li>
        ))}
      </ol>
    </section>
  );
}

function BoosterBox({ item, lang, open, onToggle }) {
  const ui = UI[lang] || UI.en;
  const skill = SKILLS[item.skill];
  const steps = stepsOf(item, lang);

  return (
    <article style={b.box} data-testid="booster-box">
      <button type="button" style={b.head} onClick={onToggle} aria-expanded={open}>
        <span style={b.range}>{ui.question} {item.range}</span>
        <span style={b.headText}>
          <span style={b.ko}>{item.ko}</span>
          <span style={b.sub}>{subOf(item, lang)}</span>
        </span>
        <span style={{ ...b.badge, color: skill.color, background: `${skill.color}1A`, borderColor: `${skill.color}55` }} data-testid="skill-badge">{skill.short}</span>
        {item.targetSeconds && <span style={b.time} data-testid="target-time"><Icon name="timer" size="1em" /> {ui.target(item.targetSeconds)}</span>}
        <span style={{ ...b.chevron, transform: open ? "rotate(180deg)" : "none" }}><Icon name="chevron-down" size={18} /></span>
      </button>

      {open && (
        <div style={b.body} data-testid="booster-body">
          {steps.length > 0 && (
            <>
              <h4 style={b.h}>{ui.steps}</h4>
              <ol style={b.steps}>
                {steps.map((step, i) => <li key={i} style={b.step}>{step}</li>)}
              </ol>
            </>
          )}

          <h4 style={b.h}>{ui.tips}</h4>
          <div style={b.tips}>
            {item.tips.map((tip, i) => {
              const kind = TIP_KINDS[tip.kind];
              return (
                <div key={i} style={{ ...b.tip, ...(tip.kind === "time" ? b.tipTime : {}) }} data-testid="booster-tip" data-kind={tip.kind}>
                  <span style={b.tipIcon}><Icon name={kind.icon} size={16} /></span>
                  <div>
                    <div style={b.tipLabel}>{kindLabel(kind, lang)}</div>
                    <div style={b.tipText}>{tipOf(item, i, lang)}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </article>
  );
}

export default function TopikBooster() {
  const { lang } = useLang();
  const ui = UI[lang] || UI.en;
  const [skill, setSkill] = useState("all");               // all | reading | writing | listening
  const [openId, setOpenId] = useState("");                // one box open at a time keeps the page short

  const items = BOOSTER.filter(x => skill === "all" || x.skill === skill);
  const chip = on => ({ ...b.chip, ...(on ? b.chipOn : {}) });

  return (
    <div style={b.layout}>
      <Sidebar />
      <main style={b.main}>
        <p style={b.eyebrow}>TOPIK Hub</p>
        <h1 style={b.title}>{ui.title}</h1>
        <p style={b.intro}>{ui.intro}</p>

        <div style={b.general} data-testid="general-tip">
          <Icon name={GENERAL_TIP.icon} size={18} /> {generalTipOf(GENERAL_TIP, lang)}
        </div>

        <div style={b.chips} role="group" aria-label="Section">
          <button type="button" style={chip(skill === "all")} aria-pressed={skill === "all"} onClick={() => setSkill("all")}>{ui.all}</button>
          {Object.entries(SKILLS).map(([key, s]) => (
            <button key={key} type="button" style={chip(skill === key)} aria-pressed={skill === key} onClick={() => setSkill(key)}>{s.label}</button>
          ))}
        </div>

        <div style={b.list} data-testid="booster-list">
          {items.map((item, i) => (
            <Fragment key={item.id}>
              {items.findIndex(x => x.skill === item.skill) === i && GUIDES.filter(g => g.skill === item.skill).map(g => <GuideCard key={g.id} guide={g} lang={lang} />)}
              <BoosterBox item={item} lang={lang} open={openId === item.id} onToggle={() => setOpenId(openId === item.id ? "" : item.id)} />
            </Fragment>
          ))}
        </div>
      </main>
    </div>
  );
}

const b = {
  layout: { display: "flex", minHeight: "100vh", background: "var(--bg)" },
  main: { marginLeft: "var(--sidebar-w)", flex: 1, minWidth: 0, padding: "34px 40px 64px", boxSizing: "border-box" },
  eyebrow: { margin: 0, fontSize: "12.5px", fontWeight: 700, letterSpacing: ".06em", textTransform: "uppercase", color: "var(--primary-text)" },
  title: { margin: "0 0 4px", color: "var(--text)", fontSize: "clamp(26px, 2.6vw, 34px)", fontWeight: 800, letterSpacing: "-.02em", lineHeight: 1.2 },
  intro: { margin: "0 0 22px", color: "var(--text-muted)", fontSize: "15px" },
  general: { margin: "0 0 14px", padding: "12px 16px", borderRadius: "12px", background: "var(--primary-tint)", color: "var(--primary-text)", fontSize: "14px", lineHeight: 1.6 },
  chips: { display: "flex", flexWrap: "wrap", gap: "6px", marginBottom: "14px" },
  chip: { padding: "7px 14px", borderRadius: "999px", border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text-muted)", fontSize: "13.5px", fontWeight: 600, cursor: "pointer" },
  chipOn: { background: "var(--primary)", borderColor: "var(--primary)", color: "var(--primary-ink)", fontWeight: 700 },
  list: { display: "flex", flexDirection: "column", gap: "10px" },
  guide: { padding: "18px 20px", borderRadius: "16px", border: "1px solid var(--border)", background: "var(--surface)", boxShadow: "var(--shadow)" },
  guideTitle: { margin: "0 0 10px", color: "var(--text)", fontSize: "16px" },
  table: { width: "100%", borderCollapse: "collapse", marginBottom: "6px", border: "1px solid var(--border)", borderRadius: "10px", overflow: "hidden" },
  th: { textAlign: "left", padding: "9px 14px", background: "var(--surface-alt, transparent)", color: "var(--text-muted)", fontSize: "13px", fontWeight: 700, borderBottom: "1px solid var(--border)" },
  td: { padding: "9px 14px", color: "var(--text)", fontSize: "14px", borderBottom: "1px solid var(--border)" },
  box: { background: "var(--surface)", border: "1px solid var(--border)", borderRadius: "16px", overflow: "hidden", boxShadow: "var(--shadow)" },
  head: { display: "flex", alignItems: "center", gap: "14px", width: "100%", padding: "14px 18px", border: "none", background: "transparent", cursor: "pointer", textAlign: "left", color: "inherit", flexWrap: "wrap" },
  range: { minWidth: "70px", padding: "4px 10px", borderRadius: "8px", background: "var(--surface-alt)", color: "var(--text-muted)", fontWeight: 800, fontSize: "12.5px", textAlign: "center", whiteSpace: "nowrap" },
  headText: { flex: "1 1 240px", minWidth: 0, display: "flex", flexDirection: "column", gap: "3px" },
  ko: { color: "var(--text)", fontWeight: 700, fontSize: "15.5px" },
  sub: { color: "var(--text-muted)", fontSize: "13px", lineHeight: 1.5 },
  badge: { padding: "2px 10px", borderRadius: "999px", border: "1px solid", fontSize: "12px", fontWeight: 700 },
  time: { color: "var(--text-muted)", fontSize: "12.5px", fontWeight: 600 },
  chevron: { color: "var(--text-muted)", fontSize: "20px", lineHeight: 1, transition: "transform .15s" },
  body: { padding: "4px 20px 20px", borderTop: "1px solid var(--border)" },
  h: { margin: "14px 0 8px", color: "var(--text-muted)", fontSize: "12.5px", textTransform: "uppercase", letterSpacing: ".05em" },
  steps: { margin: 0, paddingLeft: "22px", display: "flex", flexDirection: "column", gap: "6px" },
  step: { color: "var(--text)", fontSize: "14px", lineHeight: 1.65 },
  tips: { display: "flex", flexDirection: "column", gap: "8px" },
  tip: { display: "flex", gap: "12px", padding: "9px 12px", borderRadius: "10px", background: "var(--surface-alt)" },
  tipTime: { background: "var(--warn-soft)" },
  tipIcon: { fontSize: "17px", lineHeight: 1.4 },
  tipLabel: { marginBottom: "2px", color: "var(--text)", fontWeight: 700, fontSize: "13px" },
  tipText: { color: "var(--text)", fontSize: "13.5px", lineHeight: 1.6, whiteSpace: "pre-line" },
};
