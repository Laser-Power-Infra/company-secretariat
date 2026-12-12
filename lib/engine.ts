// The compliance engine: which rules apply to a company, and the tasks and due dates that follow.
// Pure functions, no database: lib/open-year.ts loads the rows, calls these and saves the result.
import { addDays, day, fmt, fyLabel, iso, rangeLabel } from "./dates";
import { CONDITION_FIELDS } from "./constants";

type Num = number | { toString(): string } | null;

export type EngineRule = {
  code: string;
  category: string;
  appliesToTypes: string[];
  requiresFlags: string[];
  excludesFlags: string[];
  condition: string | null;
  frequency: "ANNUAL" | "HALF_YEARLY" | "QUARTERLY" | "MONTHLY" | "EVERY_3_YEARS" | "EVENT" | "EXPIRY";
  dueBasis: "FY_END" | "AGM" | "PERIOD_END" | "FIXED" | "EVENT" | "EXPIRY";
  dueOffsetDays: number;
  fixedDates: string | null;
  internalLeadDays: number;
  perSubject: "NONE" | "DIRECTOR" | "GSTIN" | "LICENCE" | "DSC";
  anchorYear: number | null;
  eventType: string | null;
  active: boolean;
  activeFrom: Date | null;
  activeTo: Date | null;
};

export type EngineCompany = {
  code: string;
  type: string;
  flags: string[];
  paidUpCapital: Num;
  turnoverLastFy: Num;
  borrowings: Num;
  netWorth: Num;
  employeeCount: number | null;
  nextAgmDate: Date | null;
  gstins: string[];
  people: { id: string; role: string; din: string | null; ceasedOn: Date | null; dscHolder: boolean; dscExpiry: Date | null }[];
  licences: { id: string; active: boolean; expiryDate: Date | null; renewalLeadDays: number | null }[];
};

export type Planned = {
  code: string;
  ruleCode: string;
  periodLabel: string;
  periodStart: Date | null;
  periodEnd: Date | null;
  dueDate: Date;
  internalDueDate: Date;
  subjectKey: string;
  personId?: string;
  licenceId?: string;
};

// --- Does the rule apply? -------------------------------------------------------------------------

const TEST = /^(\w+)\s*(>=|<=|>|<|=)\s*(\d+(?:\.\d+)?)$/;
type Test = { field: (typeof CONDITION_FIELDS)[number]; op: string; value: number };

/** "paidUpCapital>=100000000|turnoverLastFy>=500000000" → the tests, or null when the text is not valid. */
export function parseCondition(text: string): Test[] | null {
  const tests: Test[] = [];
  for (const part of text.split("|")) {
    const m = TEST.exec(part.trim());
    if (!m || !(CONDITION_FIELDS as readonly string[]).includes(m[1])) return null;
    tests.push({ field: m[1] as Test["field"], op: m[2], value: Number(m[3]) });
  }
  return tests;
}

function conditionOk(text: string | null, c: EngineCompany): boolean {
  if (!text?.trim()) return true;
  const tests = parseCondition(text);
  if (!tests) return false;
  return tests.some((t) => {
    // A figure nobody has entered yet counts as passing: a task that turns out not to apply is marked
    // Not applicable in a click, a filing that was never listed is a penalty.
    if (c[t.field] == null) return true;
    const v = Number(c[t.field]);
    return t.op === ">=" ? v >= t.value : t.op === "<=" ? v <= t.value : t.op === ">" ? v > t.value : t.op === "<" ? v < t.value : v === t.value;
  });
}

/** `on` is the due date: a rule is used for the tasks that fall due inside its active dates. */
export function applies(rule: EngineRule, c: EngineCompany, on: Date, enabledCategories?: string[]): boolean {
  return (
    rule.active &&
    (!rule.activeFrom || rule.activeFrom <= on) &&
    (!rule.activeTo || rule.activeTo >= on) &&
    (!enabledCategories || enabledCategories.includes(rule.category)) &&
    (rule.appliesToTypes.length === 0 || rule.appliesToTypes.includes(c.type)) &&
    rule.requiresFlags.every((f) => c.flags.includes(f)) &&
    !rule.excludesFlags.some((f) => c.flags.includes(f)) &&
    conditionOk(rule.condition, c)
  );
}

// --- Periods and due dates ------------------------------------------------------------------------

type Period = { key: string; label: string; start: Date; end: Date };
const MONTHS_IN = { HALF_YEARLY: 6, QUARTERLY: 3, MONTHLY: 1 } as const;

/** How many periods a frequency has in a year (0 for event and expiry rules). */
export const periodCount = (f: EngineRule["frequency"]) => (f === "ANNUAL" || f === "EVERY_3_YEARS" ? 1 : f in MONTHS_IN ? 12 / MONTHS_IN[f as keyof typeof MONTHS_IN] : 0);

/**
 * The periods of financial year `fy` (start year). Half-years, quarters and months are those inside the year.
 * An annual task is the one that falls due inside the year, so it reports on the year before:
 * opening FY 2026-27 makes the AOC-4 for FY 2025-26.
 */
function periods(f: EngineRule["frequency"], fy: number): Period[] {
  if (f === "ANNUAL" || f === "EVERY_3_YEARS") return [{ key: String(fy), label: fyLabel(fy - 1), start: day(fy - 1, 4, 1), end: day(fy, 3, 31) }];
  if (!(f in MONTHS_IN)) return [];
  const len = MONTHS_IN[f as keyof typeof MONTHS_IN];
  return Array.from({ length: 12 / len }, (_, i) => {
    const start = new Date(Date.UTC(fy, 3 + i * len, 1));
    const end = new Date(Date.UTC(fy, 3 + (i + 1) * len, 0));
    const key = len === 1 ? iso(start).slice(0, 7) : `${fy}${len === 6 ? "H" : "Q"}${i + 1}`;
    return { key, label: rangeLabel(start, end), start, end };
  });
}

/** One entry of Rule.fixedDates. "11" = the 11th of the month after the period. "07-31" = the first 31 July on or after `from`. */
function fixedDate(spec: string, p: Period, from: Date): Date | null {
  const [a, b] = spec.trim().split("-").map(Number);
  if (!Number.isInteger(a) || (b !== undefined && !Number.isInteger(b))) return null;
  if (b === undefined) return day(p.end.getUTCFullYear(), p.end.getUTCMonth() + 2, a);
  const d = day(from.getUTCFullYear(), a, b);
  return d >= from ? d : day(from.getUTCFullYear() + 1, a, b);
}

// shortcut: a due date on a Sunday or holiday is not moved to the next working day; add a holiday list if Puja wants that.
function dueDate(rule: EngineRule, c: EngineCompany, fy: number, p: Period, index: number): Date | null {
  const fyStart = day(fy, 4, 1);
  switch (rule.dueBasis) {
    case "FY_END":
      return addDays(day(fy, 3, 31), rule.dueOffsetDays);
    case "AGM": {
      // Until the real AGM date is entered, the last date the law allows: 30 September.
      const agm = c.nextAgmDate && c.nextAgmDate >= fyStart && c.nextAgmDate <= day(fy + 1, 3, 31) ? c.nextAgmDate : day(fy, 9, 30);
      return addDays(agm, rule.dueOffsetDays);
    }
    case "PERIOD_END":
      return addDays(p.end, rule.dueOffsetDays);
    case "FIXED": {
      const specs = (rule.fixedDates ?? "").split(",").filter((s) => s.trim());
      const spec = specs.length === 1 ? specs[0] : specs[index];
      const annual = rule.frequency === "ANNUAL" || rule.frequency === "EVERY_3_YEARS";
      return spec ? fixedDate(spec, p, annual ? fyStart : p.start) : null;
    }
    default:
      return null;
  }
}

// --- Subjects: the director, licence or GSTIN a task is for ---------------------------------------

type Subject = { key: string; personId?: string; licenceId?: string; expiry?: Date | null; leadDays?: number | null };

function subjects(rule: EngineRule, c: EngineCompany): Subject[] {
  const serving = c.people.filter((p) => !p.ceasedOn);
  switch (rule.perSubject) {
    case "DIRECTOR":
      return serving.filter((p) => p.role === "DIRECTOR").map((p) => ({ key: p.din || p.id.slice(-6), personId: p.id }));
    case "DSC":
      return serving.filter((p) => p.dscHolder).map((p) => ({ key: p.din || p.id.slice(-6), personId: p.id, expiry: p.dscExpiry }));
    case "LICENCE":
      return c.licences.filter((l) => l.active).map((l) => ({ key: `L${l.id.slice(-6)}`, licenceId: l.id, expiry: l.expiryDate, leadDays: l.renewalLeadDays }));
    case "GSTIN":
      return c.gstins.length ? c.gstins.map((g) => ({ key: g })) : [{ key: "" }];
    default:
      return [{ key: "" }];
  }
}

const withKey = (base: string, s: Subject) => (s.key ? `${base}-${s.key}` : base);
const task = (rule: EngineRule, code: string, label: string, due: Date, s: Subject, p?: Period): Planned => ({
  code,
  ruleCode: rule.code,
  periodLabel: label,
  periodStart: p?.start ?? null,
  periodEnd: p?.end ?? null,
  dueDate: due,
  internalDueDate: addDays(due, -rule.internalLeadDays),
  subjectKey: s.key,
  personId: s.personId,
  licenceId: s.licenceId,
});

// --- The plan -------------------------------------------------------------------------------------

/** Every task a company should have for financial year `fy` (start year). Event rules are not included. */
export function plan(c: EngineCompany, rules: EngineRule[], fy: number, enabledCategories?: string[]): Planned[] {
  const out: Planned[] = [];
  const fyEnd = day(fy + 1, 3, 31);
  for (const rule of rules) {
    if (rule.frequency === "EVENT") continue;
    if (rule.frequency === "EVERY_3_YEARS" && (rule.anchorYear == null || (fy - rule.anchorYear) % 3 !== 0)) continue;
    for (const s of subjects(rule, c)) {
      if (rule.frequency === "EXPIRY") {
        if (!s.expiry) continue;
        const due = addDays(s.expiry, s.leadDays != null ? -s.leadDays : rule.dueOffsetDays);
        // The expiry date is in the key: a renewed licence gets a new task, an unrenewed one keeps its overdue task.
        if (due <= fyEnd && applies(rule, c, due, enabledCategories))
          out.push(task(rule, `${withKey(`T-${c.code}-${rule.code}`, s)}-${iso(s.expiry)}`, `Expires ${fmt(s.expiry)}`, due, s));
        continue;
      }
      periods(rule.frequency, fy).forEach((p, i) => {
        const due = dueDate(rule, c, fy, p, i);
        if (due && applies(rule, c, due, enabledCategories)) out.push(task(rule, withKey(`T-${c.code}-${rule.code}-${p.key}`, s), p.label, due, s, p));
      });
    }
  }
  return out;
}

/** The tasks one reported event creates: a director change → DIR-12 due 30 days later. */
export function planEvent(c: EngineCompany, rules: EngineRule[], event: { id: string; eventType: string; eventDate: Date }, enabledCategories?: string[]): Planned[] {
  const none: Subject = { key: "" };
  return rules
    .filter((r) => r.frequency === "EVENT" && r.eventType === event.eventType)
    .map((r) => ({ r, due: addDays(event.eventDate, r.dueOffsetDays) }))
    .filter(({ r, due }) => applies(r, c, due, enabledCategories))
    .map(({ r, due }) => task(r, `T-${c.code}-${r.code}-${iso(event.eventDate)}-${event.id.slice(-4)}`, `Event ${fmt(event.eventDate)}`, due, none));
}
