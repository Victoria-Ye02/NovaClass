// Which line of the student's code to highlight when it is wrong (1-based, or 0 for none).
//
// Sources, most specific first:
//  1. the coach's verdict "where" ("Line 3: total = totl + i", "3번째 줄", "dòng 3", …);
//  2. the code quoted in "where", found in the code itself;
//  3. the run's own error (Python tracebacks say `line 3`).
// A mark belongs to the code that was judged: once the student edits it, it goes away.

const LINE_WORD = /(?:line|ln|줄|라인|행|dòng|လိုင်း|စာကြောင်း)\s*(?:no\.?\s*)?#?\s*(\d+)/i;
const NUMBER_FIRST = /(\d+)\s*(?:번째\s*줄|번\s*줄|번째\s*라인|행|줄|(?:st|nd|rd|th)\s+line)/i;

function inRange(n, count) {
  return Number.isInteger(n) && n >= 1 && n <= count ? n : 0;
}

function lineFromWords(text, count) {
  const m = text.match(LINE_WORD) || text.match(NUMBER_FIRST);
  return m ? inRange(Number(m[1]), count) : 0;
}

// "Line 3: total = totl + i" -> "total = totl + i"; also `code` in backticks.
function quotedCode(text) {
  const tick = text.match(/`([^`]+)`/);
  if (tick) return tick[1].trim();
  const colon = text.indexOf(":");
  return colon >= 0 ? text.slice(colon + 1).trim() : "";
}

function lineFromQuote(text, lines) {
  const quote = quotedCode(text).replace(/\s+/g, " ");
  if (quote.length < 3) return 0;
  const norm = lines.map(l => l.trim().replace(/\s+/g, " "));
  const exact = norm.findIndex(l => l && (l === quote || l.includes(quote)));
  if (exact >= 0) return exact + 1;
  const inside = norm.findIndex(l => l.length >= 3 && quote.includes(l));
  return inside >= 0 ? inside + 1 : 0;
}

function lineFromError(error, count) {
  const all = [...String(error || "").matchAll(/line (\d+)/gi)];
  return all.length ? inRange(Number(all[all.length - 1][1]), count) : 0;
}

export function wrongLineOf(cell) {
  if (!cell) return 0;
  const code = String(cell.code || "");
  const lines = code.split("\n");
  const count = lines.length;
  const { verdict, result } = cell;
  if (verdict && !verdict.isCorrect && verdict.where) {
    const where = String(verdict.where);
    const n = lineFromWords(where, count) || lineFromQuote(where, lines);
    if (n) return n;
  }
  // a run error only counts for the code that produced it
  if (result && !result.ok && !result.timedOut && (result.ranCode === undefined || result.ranCode === code)) {
    return lineFromError(result.error, count);
  }
  return 0;
}
