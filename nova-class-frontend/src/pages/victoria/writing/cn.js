/** Joins the class names that are set (false, null and "" are dropped). */
export function cn(...names) {
  return names.filter(Boolean).join(" ");
}
