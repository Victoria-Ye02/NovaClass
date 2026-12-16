import { useEffect, useRef, useState } from "react";
import { useLang } from "../../LanguageContext";
import { ColoredCodeBox } from "./CoachParts";
import Icon from "../../components/Icon";
import { keepCaretInView } from "./coachShared";
import { wrongLineOf } from "./wrongLine";
import { editKey } from "./codeEditing";
import { LANGUAGE_NAMES, canRun } from "./codeRunner";

// The code card for the current problem: a toolbar, then ONE editor with a Run button and its
// output underneath. Long code scrolls inside the card, and the line being typed stays in view.
export default function CoachNotebook({ cell, focusRequest = 0, language, onCode, onRun, onClearOutput, onRestart, note, onHint, onVisualize, canCoach, solved, coachBusy, runningId, loadingPython, checkingId, children }) {
  const { t } = useLang();
  const busy = Boolean(runningId) || Boolean(checkingId);
  const cardRef = useRef(null);

  // After a run (or a new problem) the cursor goes back into the code, where it was.
  useEffect(() => {
    if (!focusRequest) return;
    const box = cardRef.current?.querySelector("textarea.coach-answer");
    if (box && !box.disabled) { box.focus({ preventScroll: true }); keepCaretInView(box); }
  }, [focusRequest, runningId]);

  function handleKey(event, cell) {
    if (event.nativeEvent.isComposing) return;       // Korean / Burmese input is still being composed
    if (event.key === "Enter" && event.shiftKey) {
      event.preventDefault();
      onRun(cell.id);
      return;
    }
    const el = event.target;
    const next = editKey(event, cell.code, el.selectionStart, el.selectionEnd, language);
    if (!next) return;
    event.preventDefault();
    applyEdit(el, cell, next);
  }

  // Puts an edit into the textarea. Only the changed part is replaced, through the browser's own
  // "insert text" so Cmd/Ctrl+Z still undoes it; where that is not available the value is set directly.
  function applyEdit(el, cell, next) {
    const old = cell.code;
    if (next.value !== old) {
      let head = 0;
      while (head < old.length && head < next.value.length && old[head] === next.value[head]) head++;
      let tail = 0;
      while (tail < old.length - head && tail < next.value.length - head && old[old.length - 1 - tail] === next.value[next.value.length - 1 - tail]) tail++;
      el.setSelectionRange(head, old.length - tail);
      const inserted = next.value.slice(head, next.value.length - tail);
      const native = (() => {
        try { return typeof document.execCommand === "function" && document.execCommand(inserted ? "insertText" : "delete", false, inserted); } catch { return false; }
      })();
      if (!native || el.value !== next.value) onCode(cell.id, next.value);
    }
    el.setSelectionRange(next.start, next.end);
    // React may re-render the value a moment later and move the cursor; put it back, but only if
    // nothing was typed since (fast typing must never be pulled back to an older spot)
    requestAnimationFrame(() => { if (el.value === next.value && el.selectionStart !== next.start) el.setSelectionRange(next.start, next.end); });
  }

  return (
    <div style={n.wrap}>
      <div style={n.toolbar}>
        <button type="button" style={n.toolBtn} onClick={onRestart} disabled={busy} title={t("coachRestart")}><Icon name="refresh" size={15} /> {t("coachRestart")}</button>
        {note && <span style={n.note} role="status">{note}</span>}
        <span
          style={{ ...n.langBadge, ...(canRun(language) ? {} : n.langBadgeOff) }}
          title={canRun(language) ? "" : t("coachRunUnsupported").replace("{lang}", LANGUAGE_NAMES[language] || language)}
        >{LANGUAGE_NAMES[language] || language}</span>
      </div>

      {children}

      {cell && (() => {
          const index = 0;
          const isRunning = runningId === cell.id;
          return (
            <div ref={cardRef} style={{ ...n.cell }}>
              <div style={n.cellRow}>
                <button
                  type="button"
                  style={{ ...n.runBtn, ...(isRunning ? n.runBtnOn : {}) }}
                  onClick={() => onRun(cell.id)}
                  disabled={busy}
                  aria-label={`${t("coachRun")} [${index + 1}]`}
                  title={`${t("coachRun")} (Shift+Enter)`}
                >{isRunning ? "…" : "▶"}</button>
                <div style={n.editor}>
                  <ColoredCodeBox
                    bare
                    lineNumbers
                    fill
                    markLine={wrongLineOf(cell)}
                    value={cell.code}
                    onChange={code => onCode(cell.id, code)}
                    onKeyDown={event => handleKey(event, cell)}
                    placeholder={t("coachCellPlaceholder")}
                    disabled={isRunning}
                  />
                </div>
                <CellMenu
                  index={index}
                  hintDisabled={busy || coachBusy || !canCoach || Boolean(cell.old) || Boolean(solved)}
                  vizDisabled={busy || coachBusy || !canCoach || !cell.code.trim()}
                  onHint={onHint}
                  onVisualize={() => onVisualize(cell)}
                />
              </div>
              {isRunning && loadingPython && <div style={n.status}>{t("coachLoadingPython")}</div>}
              {checkingId === cell.id && <div style={n.status}>{t("coachChecking")}</div>}
              {cell.result && (() => {
                const r = cell.result;
                const state = r.timedOut ? "warn" : r.ok ? "ok" : "bad";
                const label = r.timedOut ? t("coachOutputStopped") : r.ok ? t("coachOutputOk") : t("coachOutputError");
                const empty = !r.output && !r.error && !r.timedOut;
                return (
                  <div style={n.outBox}>
                    <div style={n.outHead}>
                      <span style={n.outTitle}>{t("coachOutputTitle")}</span>
                      <span style={{ ...n.outChip, ...n[`chip_${state}`] }}><i style={{ ...n.outDot, background: "currentColor" }} />{label}</span>
                      {onClearOutput && <button type="button" style={n.outClear} onClick={() => onClearOutput(cell.id)} disabled={busy}>{t("coachOutputClear")}</button>}
                    </div>
                    <pre style={n.output} aria-label="Output">
                      {r.output && <span>{r.output}</span>}
                      {(r.timedOut || r.error) && <span style={state === "warn" ? n.outWarnText : n.outErrText}>{r.timedOut ? t("coachTimeout") : r.error}</span>}
                      {empty && <span style={n.outEmpty}>{t("coachOutputEmpty")}</span>}
                    </pre>
                  </div>
                );
              })()}
              {cell.verdict && (
                <div style={{ ...n.verdict, ...(cell.verdict.isCorrect ? n.verdictOk : n.verdictBad) }} role="status">
                  <strong>{cell.verdict.isCorrect ? `${t("coachCorrect")}` : `${t("coachNotYet")}`}</strong>
                  {cell.verdict.feedback && <span>{cell.verdict.feedback}</span>}
                  {!cell.verdict.isCorrect && cell.verdict.where && <span><b>{t("coachWhere")}:</b> <code style={n.inline}>{cell.verdict.where}</code></span>}
                  {!cell.verdict.isCorrect && cell.verdict.why && <span><b>{t("coachWhy")}:</b> {cell.verdict.why}</span>}
                  {!cell.verdict.isCorrect && cell.verdict.nextHint && <span style={n.hintLine}><b>{t("coachHintBox")}{cell.verdict.hintLevel ? ` ${cell.verdict.hintLevel}/3` : ""}:</b> {cell.verdict.nextHint}</span>}
                </div>
              )}
            </div>
          );
        })()}
    </div>
  );
}

// Colab-style "⋮" menu in the corner of a cell: next hint, visualize, delete.
function CellMenu({ index, hintDisabled, vizDisabled, onHint, onVisualize }) {
  const { t } = useLang();
  const [open, setOpen] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    const close = event => { if (box.current && !box.current.contains(event.target)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function onKey(event) {
    if (event.key === "Escape") { setOpen(false); box.current?.querySelector("button")?.focus(); return; }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...box.current.querySelectorAll('[role^="menuitem"]:not(:disabled)')];
    if (!items.length) return;
    const at = items.indexOf(document.activeElement);
    const next = event.key === "ArrowDown" ? (at + 1) % items.length : (at - 1 + items.length) % items.length;
    items[next].focus();
  }

  const pick = (fn) => () => { setOpen(false); fn(); };
  const items = [
    { key: "hint", label: t("coachGiveHint"), disabled: hintDisabled, run: onHint },
    { key: "viz", label: t("coachVisualize"), disabled: vizDisabled, run: onVisualize },
  ];

  return (
    <div ref={box} style={n.menuWrap} onKeyDown={onKey}>
      <button
        type="button"
        style={n.menuBtn}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`${t("coachCellMenu")} [${index + 1}]`}
        title={t("coachCellMenu")}
        onClick={() => setOpen(v => !v)}
      >⋮</button>
      {open && (
        <div role="menu" style={n.menu}>
          {items.map(item => (
            <button
              key={item.key}
              type="button"
              role="menuitem"
              style={{ ...n.menuItem, ...(item.disabled ? n.menuOff : {}) }}
              disabled={item.disabled}
              onClick={pick(item.run)}
            >{item.label}</button>
          ))}
        </div>
      )}
    </div>
  );
}

const n = {
  wrap: { flex: 1, display: "flex", flexDirection: "column", gap: "14px", minHeight: 0 },
  // same height and divider as the chat panel's "Chat & history" bar, so both panels line up
  toolbar: { display: "flex", alignItems: "center", gap: "8px", minHeight: "40px", flexShrink: 0, paddingBottom: "10px", borderBottom: "1px solid var(--c-line)" },
  toolBtn: { height: "40px", boxSizing: "border-box", padding: "0 14px", display: "inline-flex", alignItems: "center", gap: "6px", borderRadius: "8px", border: "1px solid var(--c-line)", background: "var(--c-s2)", color: "var(--c-ink)", fontSize: "12px", fontWeight: 700, cursor: "pointer", whiteSpace: "nowrap" },
  note: { flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: "var(--c-mute)", fontSize: "12.5px" },
  langBadge: { marginLeft: "auto", flexShrink: 0, padding: "5px 10px", borderRadius: "999px", border: "1px solid var(--c-acc-line)", color: "var(--c-acc-text)", fontSize: "11px", fontWeight: 800, letterSpacing: ".4px", cursor: "default" },
  langBadgeOff: { borderColor: "var(--c-warn-line)", color: "var(--c-warn)" },
  // the code card takes the rest of the panel; long code scrolls inside it
  cell: { flex: 1, minHeight: "260px", display: "flex", flexDirection: "column", borderRadius: "12px", border: "1px solid var(--c-line)", background: "var(--c-code)", overflow: "hidden" },
  cellRow: { flex: 1, minHeight: "160px", display: "flex", alignItems: "flex-start", gap: "8px", padding: "10px" },
  editor: { flex: 1, minWidth: 0, alignSelf: "stretch" },
  runBtn: { width: "34px", height: "34px", marginTop: "2px", borderRadius: "50%", border: "none", background: "var(--c-acc)", color: "var(--c-acc-ink)", fontSize: "13px", fontWeight: 800, cursor: "pointer", flexShrink: 0 },
  runBtnOn: { background: "var(--c-line)", color: "var(--c-acc-text)" },
  menuWrap: { position: "relative", flexShrink: 0 },
  menuBtn: { width: "28px", height: "28px", border: "none", borderRadius: "7px", background: "transparent", color: "var(--c-mute)", fontSize: "18px", fontWeight: 800, lineHeight: 1, cursor: "pointer" },
  menu: { position: "absolute", top: "30px", right: 0, zIndex: 20, minWidth: "190px", display: "flex", flexDirection: "column", padding: "6px", borderRadius: "10px", border: "1px solid var(--c-line)", background: "var(--c-s1)", boxShadow: "0 10px 28px rgba(0,0,0,.45)" },
  menuItem: { padding: "9px 12px", border: "none", borderRadius: "7px", background: "transparent", color: "var(--c-ink)", fontSize: "13px", textAlign: "left", cursor: "pointer", whiteSpace: "nowrap" },
  menuOff: { opacity: 0.4, cursor: "not-allowed" },
  status: { padding: "0 14px 10px 52px", color: "var(--c-acc-text)", fontSize: "12px" },
  // output: its own section at the bottom of the card, with a title and a status chip
  outBox: { flexShrink: 0, display: "flex", flexDirection: "column", maxHeight: "38%", minHeight: "92px", borderTop: "1px solid var(--c-line)", background: "var(--c-s1)" },
  outHead: { display: "flex", alignItems: "center", gap: "10px", padding: "9px 14px", borderBottom: "1px solid var(--c-line)", flexShrink: 0 },
  outTitle: { fontSize: "11px", fontWeight: 800, letterSpacing: ".08em", textTransform: "uppercase", color: "var(--c-mute)" },
  outChip: { display: "inline-flex", alignItems: "center", gap: "6px", padding: "3px 10px", borderRadius: "999px", fontSize: "11.5px", fontWeight: 700 },
  outDot: { width: "6px", height: "6px", borderRadius: "50%", display: "inline-block" },
  chip_ok: { background: "var(--c-ok-soft)", color: "var(--c-ok)" },
  chip_bad: { background: "var(--c-bad-soft)", color: "var(--c-bad)" },
  chip_warn: { background: "var(--c-warn-soft)", color: "var(--c-warn)" },
  outClear: { marginLeft: "auto", padding: "4px 10px", border: "1px solid var(--c-line)", borderRadius: "7px", background: "transparent", color: "var(--c-mute)", fontSize: "12px", fontWeight: 600, cursor: "pointer" },
  output: { flex: 1, minHeight: 0, overflow: "auto", margin: 0, padding: "12px 16px", background: "var(--c-code)", color: "var(--c-ink)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "13px", lineHeight: 1.65, whiteSpace: "pre-wrap", display: "flex", flexDirection: "column", gap: "6px" },
  outErrText: { color: "var(--c-bad)" },
  outWarnText: { color: "var(--c-warn)" },
  outEmpty: { color: "var(--c-faint)", fontFamily: "inherit", fontStyle: "italic" },
  verdict: { flexShrink: 0, display: "flex", flexDirection: "column", gap: "5px", margin: 0, padding: "12px 16px", borderTop: "1px solid var(--c-line)", fontSize: "13px", lineHeight: 1.6 },
  verdictOk: { background: "var(--c-ok-soft)", color: "var(--c-ok)" },
  verdictBad: { background: "var(--c-bad-soft)", color: "var(--c-bad)" },
  inline: { padding: "1px 6px", borderRadius: "5px", background: "rgba(0,0,0,.35)", fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace", fontSize: "12px", color: "var(--c-ink)" },
  hintLine: { marginTop: "4px", padding: "8px 10px", borderRadius: "8px", background: "var(--c-acc-soft)", color: "var(--c-acc-text)" },
};
