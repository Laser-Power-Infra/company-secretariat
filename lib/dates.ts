// Date-only helpers. Every date in this app is a calendar day, stored as UTC midnight (Postgres `date`).
// "Today" is the day in India (IST = UTC+05:30, no daylight saving).
const DAY = 86_400_000;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** A calendar day. Month is 1–12. A day past the month's end is clamped to its last day (31 Apr → 30 Apr). */
export function day(year: number, month: number, dayOfMonth: number): Date {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return new Date(Date.UTC(year, month - 1, Math.min(dayOfMonth, last)));
}

export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);
export const daysBetween = (from: Date, to: Date) => Math.round((to.getTime() - from.getTime()) / DAY);

/** Today's calendar day in India. */
export function today(now = new Date()): Date {
  const ist = new Date(now.getTime() + 5.5 * 3_600_000);
  return day(ist.getUTCFullYear(), ist.getUTCMonth() + 1, ist.getUTCDate());
}

/** `2026-11-24`, for <input type="date"> and for keys. */
export const iso = (d: Date | null | undefined) => (d ? d.toISOString().slice(0, 10) : "");

/** `24 Nov 2026` */
export const fmt = (d: Date | null | undefined) => (d ? `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` : "–");

/** Timestamp shown in IST: `24 Nov 2026 14:30` */
export function fmtTime(d: Date): string {
  const t = new Date(d.getTime() + 5.5 * 3_600_000);
  return `${fmt(t)} ${String(t.getUTCHours()).padStart(2, "0")}:${String(t.getUTCMinutes()).padStart(2, "0")}`;
}

// shortcut: the financial year is always 1 April – 31 March (Companies Act s.2(41)); add a per-company
// year end only if a client has tribunal approval for a different one.
/** Start year of the financial year a day falls in: 10 Dec 2026 → 2026, 10 Feb 2027 → 2026. */
export const fyOf = (d: Date) => (d.getUTCMonth() >= 3 ? d.getUTCFullYear() : d.getUTCFullYear() - 1);

/** `FY 2026-27` */
export const fyLabel = (fy: number) => `FY ${fy}-${String((fy + 1) % 100).padStart(2, "0")}`;

/** `Nov 2026`, `Apr-Sep 2026`, `Oct 2026-Mar 2027` */
export function rangeLabel(start: Date, end: Date): string {
  const [m1, y1, m2, y2] = [start.getUTCMonth(), start.getUTCFullYear(), end.getUTCMonth(), end.getUTCFullYear()];
  if (m1 === m2 && y1 === y2) return `${MONTHS[m1]} ${y1}`;
  return y1 === y2 ? `${MONTHS[m1]}-${MONTHS[m2]} ${y1}` : `${MONTHS[m1]} ${y1}-${MONTHS[m2]} ${y2}`;
}
