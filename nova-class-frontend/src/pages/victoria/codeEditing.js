// IDE-style typing help for the code card, as a pure function so it is easy to test:
//   • ( [ { " ' ` close themselves; with text selected they wrap it
//   • typing a closer that is already next to the cursor just steps over it
//   • Backspace inside an empty pair deletes both halves
//   • Enter keeps the indentation, adds a level after ":" or an opener, and between a pair like
//     {|} puts the closer on its own line
//   • Tab / Shift+Tab indent / outdent (every selected line when several are selected)
//   • Ctrl/Cmd + / comments or uncomments the selected lines (# for Python, -- for SQL, // otherwise)
// Returns { value, start, end } for the new text and selection, or null to let the browser type.

const INDENT = "    ";
const PAIRS = { "(": ")", "[": "]", "{": "}", '"': '"', "'": "'", "`": "`" };
const CLOSERS = new Set([")", "]", "}"]);
const QUOTES = new Set(['"', "'", "`"]);
const WORD = /[\wÀ-￿]/;

const commentMark = language => (language === "python" ? "#" : language === "sql" ? "--" : "//");

function lineBounds(value, start, end) {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  // a selection that ends right at the start of a line does not include that line
  const stop = end > start && value[end - 1] === "\n" ? end - 1 : end;
  const nl = value.indexOf("\n", stop);
  return { from, to: nl < 0 ? value.length : nl };
}

// Applies `change` to each selected line and keeps the selection over the same lines.
function eachLine(value, start, end, change) {
  const { from, to } = lineBounds(value, start, end);
  const lines = value.slice(from, to).split("\n");
  const changed = lines.map(change);
  const block = changed.join("\n");
  const firstShift = changed[0].length - lines[0].length;
  // a selection that starts at the beginning of a line keeps covering the whole line (prefix included)
  const newStart = start === from && start !== end ? from : Math.max(from, start + firstShift);
  return {
    value: value.slice(0, from) + block + value.slice(to),
    start: newStart,
    end: start === end ? newStart : end + (block.length - (to - from)),
  };
}

function outdent(line) {
  const lead = line.match(/^ {1,4}|^\t/);
  return lead ? line.slice(lead[0].length) : line;
}

function toggleComment(value, start, end, language) {
  const mark = commentMark(language);
  const { from, to } = lineBounds(value, start, end);
  const filled = value.slice(from, to).split("\n").filter(l => l.trim());
  if (!filled.length) return null;
  const allCommented = filled.every(l => l.trimStart().startsWith(mark));
  const indent = Math.min(...filled.map(l => l.match(/^\s*/)[0].length));
  return eachLine(value, start, end, line => {
    if (!line.trim()) return line;
    if (allCommented) {
      const at = line.indexOf(mark);
      return line.slice(0, at) + line.slice(at + mark.length).replace(/^ /, "");
    }
    return `${line.slice(0, indent)}${mark} ${line.slice(indent)}`;
  });
}

export function editKey(event, value, start, end, language = "python") {
  const { key, shiftKey, metaKey, ctrlKey, altKey } = event;
  const before = value[start - 1] || "";
  const after = value[end] || "";
  const selected = value.slice(start, end);

  if ((metaKey || ctrlKey) && key === "/") return toggleComment(value, start, end, language);
  if (metaKey || ctrlKey || altKey) return null;

  if (key === "Tab") {
    if (shiftKey) return eachLine(value, start, end, outdent);
    if (selected.includes("\n")) return eachLine(value, start, end, line => (line ? INDENT + line : line));
    return { value: value.slice(0, start) + INDENT + value.slice(end), start: start + INDENT.length, end: start + INDENT.length };
  }

  if (key === "Enter" && !shiftKey) {
    const lineStart = value.lastIndexOf("\n", start - 1) + 1;
    const head = value.slice(lineStart, start);
    const indent = head.match(/^\s*/)[0];
    const opens = /[:{([]\s*$/.test(head);
    if (start === end && CLOSERS.has(after) && PAIRS[before] === after) {
      // {|}  ->  {\n    |\n}
      const insert = `\n${indent}${INDENT}`;
      const at = start + insert.length;
      return { value: value.slice(0, start) + insert + `\n${indent}` + value.slice(end), start: at, end: at };
    }
    const insert = `\n${indent}${opens ? INDENT : ""}`;
    return { value: value.slice(0, start) + insert + value.slice(end), start: start + insert.length, end: start + insert.length };
  }

  if (key === "Backspace" && start === end && start > 0) {
    if (PAIRS[before] && PAIRS[before] === after) {
      return { value: value.slice(0, start - 1) + value.slice(start + 1), start: start - 1, end: start - 1 };
    }
    // Backspace in the indentation removes a whole level
    const head = value.slice(value.lastIndexOf("\n", start - 1) + 1, start);
    if (head.length >= INDENT.length && /^ +$/.test(head)) {
      const cut = head.length % INDENT.length || INDENT.length;
      return { value: value.slice(0, start - cut) + value.slice(start), start: start - cut, end: start - cut };
    }
    return null;
  }

  if (key.length !== 1) return null;

  // step over a closer (or closing quote) that is already right after the cursor
  if (start === end && (CLOSERS.has(key) || QUOTES.has(key)) && after === key) {
    return { value, start: start + 1, end: start + 1 };
  }

  if (PAIRS[key]) {
    const close = PAIRS[key];
    if (selected) {
      return { value: value.slice(0, start) + key + selected + close + value.slice(end), start: start + 1, end: end + 1 };
    }
    if (QUOTES.has(key) ? WORD.test(before) || WORD.test(after) : WORD.test(after)) return null; // don't, (word
    return { value: value.slice(0, start) + key + close + value.slice(end), start: start + 1, end: start + 1 };
  }
  return null;
}
