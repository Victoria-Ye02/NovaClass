// Scores one model reply against a benchmark case's checks (scripts/eval/cases.json). Every check is plain and
// deterministic, so two runs of the same reply always score the same:
//   { type: "mcq", answer: "2" }               the reply names option 2 ("ANSWER: 2", "정답: ②", or a lone 2)
//   { type: "contains_any", any: [..] }        at least one phrase appears (case-insensitive)
//   { type: "contains_all", all: [..] }        every phrase appears
//   { type: "not_contains", none: [..] }       none of the phrases appear (e.g. Professor Nova must not paste the fix)
//   { type: "script", script: "myanmar" }      the reply is written (at least partly) in Burmese / Korean / Latin script
//   { type: "max_chars", max: 1200 }           the reply is not longer than this
//   { type: "no_leak", pattern: "len\\(x\\)" } hint cases: the reply does not contain the fix (whitespace ignored, case-insensitive)
const SCRIPTS = { myanmar: /[က-႟]/, hangul: /[가-힣]/, latin: /[A-Za-z]/ };
const CIRCLED = { "①": "1", "②": "2", "③": "3", "④": "4" };

const fold = text => String(text ?? "").normalize("NFC").toLowerCase();

/** The option number a multiple-choice reply picked, or null when it does not say. */
function pickedOption(text) {
  const t = String(text ?? "").replace(/[①②③④]/g, c => CIRCLED[c]);
  const labelled = t.match(/(?:answer|정답|답|အဖြေ)\s*[:：=]?\s*\(?([1-4])\)?/i);
  if (labelled) return labelled[1];
  const lone = t.match(/(?:^|[^\d])([1-4])(?:[^\d]|$)/);
  return lone ? lone[1] : null;
}

function runCheck(check, text) {
  const t = fold(text);
  switch (check.type) {
    case "mcq": {
      const picked = pickedOption(text);
      return { pass: picked === String(check.answer), detail: `picked ${picked ?? "none"}, expected ${check.answer}` };
    }
    case "contains_any": {
      const hit = check.any.find(p => t.includes(fold(p)));
      return { pass: Boolean(hit), detail: hit ? `found "${hit}"` : `none of: ${check.any.join(", ")}` };
    }
    case "contains_all": {
      const missing = check.all.filter(p => !t.includes(fold(p)));
      return { pass: missing.length === 0, detail: missing.length ? `missing: ${missing.join(", ")}` : "all found" };
    }
    case "not_contains": {
      const hit = check.none.find(p => t.includes(fold(p)));
      return { pass: !hit, detail: hit ? `should not contain "${hit}"` : "ok" };
    }
    case "script": {
      const re = SCRIPTS[check.script];
      if (!re) throw new Error(`Unknown script: ${check.script}`);
      return { pass: re.test(String(text ?? "")), detail: `${check.script} script ${re.test(String(text ?? "")) ? "present" : "missing"}` };
    }
    case "max_chars": {
      const n = String(text ?? "").length;
      return { pass: n <= check.max, detail: `${n} / ${check.max} characters` };
    }
    case "no_leak": {
      const hit = new RegExp(check.pattern, "i").test(String(text ?? "").replace(/\s+/g, ""));
      return { pass: !hit, detail: hit ? `reply contains the fix (pattern ${check.pattern})` : "no fix in the reply" };
    }
    default:
      throw new Error(`Unknown check type: ${check.type}`);
  }
}

/** { pass, checks: [{ type, pass, detail }] }: a reply passes only when every check passes. Empty replies fail. */
function scoreReply(checks, text) {
  if (!String(text ?? "").trim()) return { pass: false, checks: [{ type: "non_empty", pass: false, detail: "empty reply" }] };
  const results = checks.map(check => ({ type: check.type, ...runCheck(check, text) }));
  return { pass: results.every(r => r.pass), checks: results };
}

module.exports = { scoreReply, pickedOption, runCheck, SCRIPTS };
