// Small helpers: HTML escaping, plurals and dates.

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ENTITIES[c]);

/** Escaped text with `backticked` parts shown as code. */
export const rich = (value) => esc(value).replace(/`([^`]+)`/g, "<code>$1</code>");

export const plural = (n, word) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** Minutes as "25 min" or "3 h 10 min". */
export const duration = (minutes) => minutes < 60 ? `${minutes} min`
  : `${Math.floor(minutes / 60)} h${minutes % 60 ? ` ${minutes % 60} min` : ""}`;

const dayOf = (iso) => new Date(`${iso}T00:00:00`);

/** Whole days from today to an ISO date; negative once it has passed. */
export function daysUntil(iso) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((dayOf(iso) - today) / 864e5);   // round: DST days are 23 or 25 h
}

export const shortDate = (iso) => dayOf(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
export const longDate = (iso) => dayOf(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export function relativeDue(iso) {
  const days = daysUntil(iso);
  if (days < 0) return `${plural(-days, "day")} overdue`;
  if (days === 0) return "Due today";
  if (days === 1) return "Due tomorrow";
  return `${days} days left`;
}
