// 원고지 빌더 for 53번: the learner writes straight onto a 20-cell TOPIK answer sheet.
// A hidden textarea takes the keyboard (so Korean IME, paste and undo work as usual) and the sheet draws its text cell by
// cell with a caret; tapping a cell moves the caret there. A plain text mode is kept for small phones.
import { Grid3x3, Type } from "lucide-react";
import { useId, useRef, useState } from "react";
import { cn } from "./cn";
import { COLS, caretCell, countChars, layoutCells, lengthStatus } from "./wongojiLayout";
export function Wongoji({ value, onChange, minChars, maxChars, t, disabled, maxLength = 1500, }) {
    const [mode, setMode] = useState("sheet");
    const [focused, setFocused] = useState(false);
    const [selection, setSelection] = useState({ start: 0, end: 0 });
    const inputRef = useRef(null);
    const inputId = useId();
    const count = countChars(value);
    const status = lengthStatus(count, minChars, maxChars);
    const rows = layoutCells(value);
    const sheetRows = Math.max(rows.length + (focused ? 1 : 0), Math.ceil(maxChars / COLS));
    const scale = maxChars * 1.2; // the bar runs a little past the maximum so "too long" is visible
    const caret = caretCell(rows, selection.start);
    const hasRange = selection.end > selection.start;
    const syncSelection = () => {
        const el = inputRef.current;
        if (el)
            setSelection({ start: el.selectionStart, end: el.selectionEnd });
    };
    /** Put the caret at text position `pos` and keep typing there. */
    const moveTo = (pos) => {
        const el = inputRef.current;
        if (!el || disabled)
            return;
        el.focus({ preventScroll: true });
        el.setSelectionRange(pos, pos);
        setSelection({ start: pos, end: pos });
    };
    const clickCell = (r, c) => {
        const cell = rows[r]?.[c];
        if (cell)
            return moveTo(cell.start);
        // An empty cell: the end of that row's text, or the end of the answer.
        const rowCells = rows[r];
        moveTo(rowCells ? rowCells[rowCells.length - 1].end : value.length);
    };
    // Up/down move by sheet rows (the hidden textarea's own lines do not match the sheet).
    const onKeyDown = (e) => {
        if (mode !== "sheet" || (e.key !== "ArrowUp" && e.key !== "ArrowDown") || e.shiftKey || e.nativeEvent.isComposing)
            return;
        const target = caret.row + (e.key === "ArrowUp" ? -1 : 1);
        if (target < 0)
            return;
        e.preventDefault();
        const row = rows[target];
        if (!row)
            return moveTo(value.length);
        const cell = row[Math.min(caret.col, row.length - 1)];
        moveTo(caret.col >= row.length ? row[row.length - 1].end : cell.start);
    };
    return (<div>
      {/* Live counter: 현재 글자 수 / 200~300자 */}
      <div className="wc-counter" aria-live="polite">
        <div className="wc-row">
          <p className="wc-count">
            {t.count} <b data-status={status}>{count}</b> / {minChars}~{maxChars}자
          </p>
          <span className={cn("wc-chip", status)}>{t.status[status]}</span>
        </div>
        <div className="wc-meter" aria-hidden>
          <i data-status={status} style={{ transform: `scaleX(${Math.min(1, count / scale)})` }}/>
          <span style={{ left: `${(minChars / scale) * 100}%` }}/>
          <span style={{ left: `${(maxChars / scale) * 100}%` }}/>
        </div>
      </div>

      {/* Write on the sheet (default) or in a plain text box */}
      <div className="wc-seg wide" role="group" aria-label={t.label}>
        {[
            ["sheet", t.sheet, Grid3x3],
            ["text", t.write, Type],
        ].map(([key, text, Icon]) => (<button key={key} type="button" aria-pressed={mode === key} onClick={() => {
                setMode(key);
                requestAnimationFrame(() => inputRef.current?.focus({ preventScroll: true }));
            }}>
            <Icon size={15} aria-hidden/>
            {text}
          </button>))}
      </div>

      <div className="wc-sheet-wrap">
        <label htmlFor={inputId} className={mode === "sheet" ? "wc-sr" : "wc-label"} style={mode === "sheet" ? undefined : { marginBottom: 6 }}>
          {t.label}
        </label>
        {/* In sheet mode this textarea is invisible and sits under the sheet; it still holds focus, IME and the caret. */}
        <textarea ref={inputRef} id={inputId} value={value} onChange={(e) => {
            onChange(e.target.value);
            setSelection({ start: e.target.selectionStart, end: e.target.selectionEnd });
        }} onSelect={syncSelection} onKeyUp={syncSelection} onKeyDown={onKeyDown} onFocus={() => {
            setFocused(true);
            syncSelection();
        }} onBlur={() => setFocused(false)} disabled={disabled} maxLength={maxLength} rows={8} placeholder={t.placeholder} spellCheck={false} className={cn("wc-textarea wc-sheet-input", mode === "sheet" && "hidden")}/>

        {/* The sheet: tap a cell to write there */}
        <div aria-hidden={mode === "sheet" ? undefined : true} onMouseDown={(e) => mode === "sheet" && e.preventDefault()} // keep focus in the textarea
     className={cn("wc-sheet", mode === "sheet" ? "writing" : "preview", focused && mode === "sheet" && "focused")}>
          {mode === "sheet" && !value && !focused && (<p className="wc-sheet-tip">{t.tap}</p>)}
          {Array.from({ length: sheetRows }, (_, r) => {
            const marker = ((r + 1) * COLS) % 100 === 0 ? (r + 1) * COLS : null;
            return (<div key={r} className="wc-sheet-row">
                <div className="wc-cells">
                  {Array.from({ length: COLS }, (_, i) => {
                    const cell = rows[r]?.[i];
                    const text = cell && cell.text !== " " ? cell.text : "";
                    const isCaret = focused && mode === "sheet" && !hasRange && caret.row === r && caret.col === i;
                    const selected = hasRange && cell && !cell.indent && cell.start >= selection.start && cell.end <= selection.end;
                    return (<span key={i} onClick={() => mode === "sheet" && clickCell(r, i)} className={cn("wc-cell", /^\d/.test(text) && "num", cell?.indent && "indent", isCaret && "caret", selected && "selected")}>
                        {text}
                        {isCaret && <span className="wc-caret" aria-hidden/>}
                      </span>);
                })}
                </div>
                {marker && <span className="wc-marker">{marker}</span>}
              </div>);
        })}
        </div>
      </div>

      <details className="wc-rules">
        <summary>{t.rulesTitle}</summary>
        <ul className="wc-bullets">
          {t.rules.map((rule) => (<li key={rule}>{rule}</li>))}
        </ul>
      </details>
    </div>);
}
