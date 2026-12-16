import { useState, useRef, useEffect } from "react";
import { s, CODE_LINE_PX, keepCaretInView } from "./coachShared";

const CODE_KEYWORDS = new Set(["for","while","if","else","elif","in","range","return","def","class","import","from","let","const","var","function","int","String","public","static","void","new","true","false","True","False","None","null","and","or","not","print","console","System"]);
const CODE_COLORS = { keyword: "var(--syn-keyword)", func: "var(--syn-func)", number: "var(--syn-number)", string: "var(--syn-string)", comment: "var(--syn-comment)", plain: "var(--c-ink)", ident: "var(--c-acc-text)" };

// Tiny language-agnostic tokenizer (Python/JS/Java-ish) — enough to colour
// hints and the student's own code without pulling in a highlighter library.
function codeTokens(text) {
  const re = /(#.*|\/\/.*)|("[^"]*"|'[^']*')|(\b\d+(?:\.\d+)?\b)|([A-Za-z_]\w*)(?=\s*\()|([A-Za-z_]\w*)|(\s+|.)/g;
  const out = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    let type = "plain";
    if (m[1]) type = "comment";
    else if (m[2]) type = "string";
    else if (m[3]) type = "number";
    else if (m[4]) type = CODE_KEYWORDS.has(m[4]) ? "keyword" : "func";
    else if (m[5]) type = CODE_KEYWORDS.has(m[5]) ? "keyword" : "ident";
    out.push({ text: m[0], type });
  }
  return out;
}

export function HighlightedCode({ text }) {
  return codeTokens(text).map((tok, i) => <span key={i} style={{ color: CODE_COLORS[tok.type] }}>{tok.text}</span>);
}

// Step-through execution view: code with the running line highlighted on the
// left, variable values in memory on the right (changed values are marked).
export function TraceView({ trace, t, onClose }) {
  const [idx, setIdx] = useState(0);
  const step = trace.steps[idx];
  const prev = idx > 0 ? trace.steps[idx - 1].memory : {};
  const lines = trace.code.split("\n");
  const names = Object.keys(step.memory);
  return (
    <div style={s.traceCard}>
      <div style={s.traceHead}>
        <span style={s.coachEyebrow}>{t("coachVisualize")}</span>
        <span style={s.traceStep}>{t("coachStep")} {idx + 1} / {trace.total}</span>
        <button type="button" style={s.traceClose} aria-label="close" onClick={onClose}>×</button>
      </div>
      <div style={s.traceBody}>
        <div style={s.tracePane}>
          <span style={s.tracePaneTitle}>{t("coachExecution")}</span>
          <pre style={s.traceCode}>
            {lines.map((line, i) => (
              <div key={i} style={{ ...s.traceLine, ...(i + 1 === step.line ? s.traceLineOn : {}) }}>
                <span style={s.traceNum}>{i + 1}</span>
                <span><HighlightedCode text={line || " "} /></span>
              </div>
            ))}
          </pre>
        </div>
        <div style={s.tracePane}>
          <span style={s.tracePaneTitle}>{t("coachMemory")}</span>
          <div style={s.traceMemory}>
            {names.length === 0 && <span style={s.nextStep}>—</span>}
            {names.map(name => (
              <div key={name} style={{ ...s.traceVar, ...(prev[name] !== step.memory[name] ? s.traceVarChanged : {}) }}>
                <span style={{ color: CODE_COLORS.ident }}>{name}</span>
                <strong>{step.memory[name]}</strong>
              </div>
            ))}
          </div>
          {step.printed && <pre style={s.tracePrinted}>{step.printed}</pre>}
        </div>
      </div>
      <p style={s.traceExplain}>{step.explanation}</p>
      <div style={s.coachActions}>
        <button type="button" style={s.coachSecondaryBtn} disabled={idx === 0} onClick={() => setIdx(idx - 1)}>← {t("coachPrev")}</button>
        <button type="button" style={s.coachPrimaryBtn} disabled={idx === trace.steps.length - 1} onClick={() => setIdx(idx + 1)}>{t("coachNext")} →</button>
      </div>
    </div>
  );
}

// The wrong line, marked the way the HyperFrames "code-highlight" block does it: a band with a
// 3px left edge sweeps across the line (0.9s, ease in-out) while every other line dims to ~45%.
function WrongLineMark({ line, lineCount, padTop }) {
  const top = padTop + (line - 1) * CODE_LINE_PX;
  const bottom = top + CODE_LINE_PX;
  const dim = { position: "absolute", left: 0, width: "max(100%, 2400px)", background: "color-mix(in srgb, var(--c-code) 58%, transparent)", zIndex: 1 };
  return (
    <>
      <span className="coach-mark-band" data-wrong-line={line} style={{ position: "absolute", left: "2px", right: "2px", top: `${top - 1}px`, height: `${CODE_LINE_PX + 2}px`, background: "color-mix(in srgb, var(--c-bad) 16%, transparent)", borderLeft: "3px solid var(--c-bad)", borderRadius: "6px", zIndex: -1 }} />
      <span className="coach-mark-dim" style={{ ...dim, top: 0, height: `${Math.max(0, top - 1)}px` }} />
      <span className="coach-mark-dim" style={{ ...dim, top: `${bottom + 1}px`, height: `${(lineCount + 2) * CODE_LINE_PX}px` }} />
    </>
  );
}

// Chat-style answer box: a transparent textarea laid over a coloured <pre>, so
// the student's own code is syntax-coloured while they type. With `maxHeight` the box
// grows with the code up to that height and then scrolls inside.
export function ColoredCodeBox({ value, onChange, onKeyDown, placeholder, rows = 6, disabled, bare, autoFocus, lineNumbers, maxHeight, fill, markLine = 0 }) {
  const preRef = useRef();
  const gutterRef = useRef();
  const areaRef = useRef();
  // Enter / Tab are handled by the parent, which moves the cursor a frame later; wait for that.
  useEffect(() => {
    const box = areaRef.current;
    if (!box || document.activeElement !== box) return undefined;
    let second;
    const first = requestAnimationFrame(() => { second = requestAnimationFrame(() => keepCaretInView(box)); });
    return () => { cancelAnimationFrame(first); cancelAnimationFrame(second); };
  }, [value]);
  // A newly marked (wrong) line is scrolled into the middle of the box if it is out of view.
  useEffect(() => {
    const box = areaRef.current;
    if (!box || !markLine) return;
    const top = (markLine - 1) * CODE_LINE_PX;
    if (top < box.scrollTop || top + CODE_LINE_PX > box.scrollTop + box.clientHeight) box.scrollTop = Math.max(0, top - box.clientHeight / 3);
  }, [markLine]);
  const shared = { margin: 0, padding: bare ? "8px 6px" : "14px", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "14px", lineHeight: 1.7, whiteSpace: "pre", boxSizing: "border-box", border: "none" };
  const fullHeight = `${rows * CODE_LINE_PX + (bare ? 16 : 28)}px`;
  const height = fill ? "100%" : fullHeight;
  const cap = maxHeight ? { maxHeight } : {};
  const lineCount = Math.max(1, String(value || "").split("\n").length);
  const box = (
    <div style={{ position: "relative", flex: 1, minWidth: 0, height, ...cap, ...(bare ? {} : { background: "var(--c-code)", border: "1px solid var(--c-line)", borderRadius: "10px" }) }}>
      <pre ref={preRef} aria-hidden="true" style={{ ...shared, position: "absolute", inset: 0, overflow: "hidden", pointerEvents: "none", color: CODE_COLORS.plain, isolation: "isolate" }}>
        {markLine > 0 && <WrongLineMark key={markLine} line={markLine} lineCount={lineCount} padTop={bare ? 8 : 14} />}
        {value ? <HighlightedCode text={value} /> : <span style={{ color: "var(--c-faint)" }}>{placeholder}</span>}
        {"\n"}
      </pre>
      <textarea
        ref={areaRef}
        className="coach-answer"
        value={value}
        onChange={e => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        onKeyUp={e => { if (e.key.startsWith("Arrow") || e.key.startsWith("Page") || e.key === "Home" || e.key === "End") keepCaretInView(e.target); }}
        onScroll={e => {
          if (preRef.current) { preRef.current.scrollTop = e.target.scrollTop; preRef.current.scrollLeft = e.target.scrollLeft; }
          if (gutterRef.current) gutterRef.current.scrollTop = e.target.scrollTop;
        }}
        spellCheck={false}
        autoComplete="off"
        autoCapitalize="off"
        autoFocus={autoFocus}
        disabled={disabled}
        style={{ ...shared, position: "absolute", inset: 0, width: "100%", height: "100%", resize: "none", overflow: "auto", background: "transparent", color: "transparent", WebkitTextFillColor: "transparent", caretColor: "var(--c-ink)", outline: "none" }}
      />
    </div>
  );
  if (!lineNumbers) return box;
  // Line numbers beside the code, so "line 3" in a hint or an error can be found.
  return (
    <div style={{ display: "flex", height, ...cap }}>
      <pre ref={gutterRef} aria-hidden="true" data-line-numbers style={{ ...shared, width: "34px", flexShrink: 0, overflow: "hidden", textAlign: "right", color: "var(--c-faint)", userSelect: "none", paddingRight: "10px" }}>
        {Array.from({ length: lineCount }, (_, i) => (
          <span key={i} style={i + 1 === markLine ? { color: "var(--c-bad)", fontWeight: 800 } : undefined}>{i + 1}{i + 1 < lineCount ? "\n" : ""}</span>
        ))}
        {"\n"}
      </pre>
      {box}
    </div>
  );
}

