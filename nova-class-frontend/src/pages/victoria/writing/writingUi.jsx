import { Check } from "lucide-react";
import { cn } from "./cn";
import { LANGUAGES } from "./writingLanguage";
/** The 53/54 coach's four steps in one strip: done, next (highlighted) or later, each with its own button. */
export function StageStrip({ stages, icons, t, c, nextStage, onRun, disabled, titleFor }) {
    return (<ol className="wc-stage-list">
      {stages.map((stage, i) => {
            const s = t.stages[stage];
            const done = !!c[stage];
            return (<li key={stage} className="wc-stage" data-state={done ? "done" : nextStage === stage ? "next" : "todo"}>
            <p className="wc-stage-title">
              <span className="wc-step-n">{done ? <Check size={12} aria-label={t.done}/> : i + 1}</span>
              <span>{s.title}</span>
            </p>
            <p>{s.desc}</p>
            <button type="button" onClick={() => onRun(stage)} disabled={disabled(stage)} title={titleFor?.(stage)} className={cn("wc-btn small", nextStage === stage ? "primary" : "line")}>
              {icons[stage]}
              {done ? s.again : s.run}
            </button>
          </li>);
        })}
    </ol>);
}
export function LanguagePicker({ lang, label, onPick }) {
    return (<div className="wc-seg" role="group" aria-label={label}>
      {LANGUAGES.map((l) => (<button key={l.code} type="button" aria-pressed={lang === l.code} onClick={() => onPick(l.code)}>
          {l.name}
        </button>))}
    </div>);
}
export function Card({ id, icon, title, children }) {
    return (<section id={id} className="wc-card tight">
      <h3 className="wc-h2">
        {icon}
        {title}
      </h3>
      <div className="wc-body">{children}</div>
    </section>);
}
export function Loading({ text }) {
    return (<div className="wc-loading" role="status">
      <i aria-hidden/>
      {text}
    </div>);
}
export function ErrorBox({ message, retry, onRetry }) {
    return (<div role="alert" className="wc-alert">
      <p>{message}</p>
      <button type="button" onClick={onRetry} className="wc-btn line small">
        {retry}
      </button>
    </div>);
}
