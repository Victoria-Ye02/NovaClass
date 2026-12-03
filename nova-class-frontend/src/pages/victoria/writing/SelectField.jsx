// The 쓰기 클리닉 dropdowns (회차, 문제).
import { ChevronDown } from "lucide-react";
/** A native select (keyboard and phone pickers for free) styled with a down arrow. */
export function SelectField({ label, value, onChange, disabled, children, }) {
    return (<label className="wc-select">
      {label}
      <span>
        <select value={value} onChange={(e) => onChange(e.target.value)} disabled={disabled}>
          {children}
        </select>
        <ChevronDown size={16} aria-hidden/>
      </span>
    </label>);
}
