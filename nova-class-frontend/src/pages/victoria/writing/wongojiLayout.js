// 원고지 layout rules shared by the sheet and the clinics: TOPIK character counting and cell placement.
export const COLS = 20;
/** TOPIK counts every character, spaces included; line breaks are not characters (same as the API's countChars). */
export function countChars(text) {
    return [...text.replace(/\r?\n/g, "")].length;
}
export function lengthStatus(count, min, max) {
    return count === 0 ? "empty" : count < min ? "short" : count > max ? "long" : "ok";
}
const PUNCT_AT_LINE_START = /^[.,!?·:;'"’”)\]」』]$/;
/**
 * Lays text out on the sheet following the TOPIK 원고지 rules:
 * - each paragraph starts with one empty cell (들여쓰기);
 * - one character, space or punctuation mark per cell;
 * - digits and lowercase Latin letters go two to a cell (2019 → 20|19, 2.5 → 2.|5);
 * - a space that would open a line is dropped, and punctuation that would open a line joins the last cell of the line above.
 */
export function layoutCells(text, cols = COLS) {
    const rows = [];
    let offset = 0;
    for (const line of text.split("\n")) {
        const lineStart = offset;
        offset += line.length + 1;
        const lead = line.length - line.trimStart().length;
        const bodyStart = lineStart + lead;
        let row = [{ text: "", start: bodyStart, end: bodyStart, indent: true }];
        const push = (cell) => {
            if (row.length === 0) {
                if (cell.text === " ")
                    return;
                const prev = rows.at(-1);
                if (prev && PUNCT_AT_LINE_START.test(cell.text)) {
                    const last = prev[prev.length - 1];
                    last.text += cell.text;
                    last.end = cell.end;
                    return;
                }
            }
            row.push(cell);
            if (row.length === cols) {
                rows.push(row);
                row = [];
            }
        };
        for (const m of line.slice(lead).replace(/\r$/, "").matchAll(/\d+(?:[.,]\d+)*|[a-z]+|[\s\S]/gu)) {
            const token = m[0];
            const at = bodyStart + (m.index ?? 0);
            if (/^[\da-z]/.test(token) && token.length > 1) {
                for (let i = 0; i < token.length; i += 2)
                    push({ text: token.slice(i, i + 2), start: at + i, end: at + Math.min(i + 2, token.length) });
            }
            else {
                push({ text: /\s/.test(token) ? " " : token, start: at, end: at + token.length });
            }
        }
        if (row.length)
            rows.push(row);
    }
    // An empty answer has no paragraph yet; show nothing rather than a lone indent.
    return text.trim() || text.includes("\n") ? rows : [];
}
/** Where the caret at text position `pos` sits on the sheet: before the cell at (row, col). */
export function caretCell(rows, pos) {
    for (let r = 0; r < rows.length; r++) {
        for (let c = 0; c < rows[r].length; c++) {
            const cell = rows[r][c];
            if (!cell.indent && cell.end > pos)
                return { row: r, col: c };
        }
    }
    // After the last cell: next free cell, or the first cell (after the indent) of a fresh paragraph.
    const last = rows.at(-1);
    if (!last)
        return { row: 0, col: 1 };
    if (last.length === COLS)
        return { row: rows.length, col: 0 };
    return { row: rows.length - 1, col: last.length };
}
