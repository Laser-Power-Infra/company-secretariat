// Mail matters: the rules for what n8n posts to /api/mail-matters. No database code here, so all of it is tested
// (mail-matters.test.ts): reading the body, company-name keys, the sheet's mixed dates, repeat notices.
import { z } from "zod";
import { today } from "./dates";
import type { MailPriority } from "../generated/prisma/enums";

const IST = 5.5 * 3_600_000;
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// --- Company names ---------------------------------------------------------------------------------
/** One key for every spelling: "A.J. Finance Pvt Limited" and "A J FINANCE PRIVATE LIMITED." → AJFINANCEPRIVATELIMITED. */
export const companyKey = (s: string) =>
  s.toUpperCase().replace(/&/g, " AND ").replace(/[.,]/g, "").replace(/\bPVT\b/g, "PRIVATE").replace(/\bLTD\b/g, "LIMITED").replace(/[^A-Z0-9]/g, "");

type Co = { id: string; name: string; shortName: string | null; cinOrLlpin: string | null };
/** The company the AI's text names: by full name, short name, or a CIN inside the text. Saved aliases are looked up before this. */
export function matchCompany(raw: string, companies: Co[]): string | null {
  const key = companyKey(raw);
  if (!key) return null;
  const hit =
    companies.find((c) => companyKey(c.name) === key || (!!c.shortName && companyKey(c.shortName) === key)) ??
    companies.find((c) => !!c.cinOrLlpin && raw.toUpperCase().includes(c.cinOrLlpin.toUpperCase()));
  return hit?.id ?? null;
}

// --- Dates -----------------------------------------------------------------------------------------
/** A date typed without a time zone, as milliseconds of that wall-clock time read as UTC. Null when it is not a real date. */
function wall(v: unknown): number | null {
  // Sheets date serial: days since 30 Dec 1899. The range (1954 to 2119) keeps stray numbers out.
  if (typeof v === "number") return v > 20_000 && v < 80_000 ? Date.UTC(1899, 11, 30) + Math.round(v * 86_400_000) : null;
  const s = String(v ?? "").trim();
  if (/^\d+(\.\d+)?$/.test(s)) return wall(Number(s));
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{1,2}):(\d{2}))?/.exec(s);
  const named = /^(\d{1,2})[-/ ]([A-Za-z]{3})[A-Za-z]*[-/ ](\d{4})(?:[ ,]+(\d{1,2}):(\d{2}))?/.exec(s);
  const [y, mo, d, h, mi] = iso
    ? [+iso[1], +iso[2], +iso[3], +(iso[4] ?? 0), +(iso[5] ?? 0)]
    : named
      ? [+named[3], MONTHS.indexOf(named[2].toLowerCase()) + 1, +named[1], +(named[4] ?? 0), +(named[5] ?? 0)]
      : [0, 0, 0, 0, 0];
  const t = new Date(Date.UTC(y, mo - 1, d, h, mi));
  // 31 Feb would roll into March: refuse it, never guess.
  return mo >= 1 && t.getUTCFullYear() === y && t.getUTCMonth() === mo - 1 && t.getUTCDate() === d && h < 24 && mi < 60 ? t.getTime() : null;
}

const zoned = (v: unknown) => (typeof v === "string" && /T.*(Z|[+-]\d{2}:?\d{2})$/.test(v.trim()) && !Number.isNaN(Date.parse(v)) ? new Date(v) : null);

/** When the mail arrived. n8n sends a full ISO time; old sheet rows hold IST wall-clock text or a date serial. */
export function parseReceived(v: unknown): Date | null {
  const w = zoned(v) ?? wall(v);
  return w == null ? null : w instanceof Date ? w : new Date(w - IST);
}

/** A due date is a calendar day. `bad` = something was there but could not be read: it is stored empty and flagged. */
export function parseDue(v: unknown): { date: Date | null; bad: boolean } {
  if (v == null || String(v).trim() === "") return { date: null, bad: false };
  const z = zoned(v);
  if (z) return { date: today(z), bad: false };
  const w = wall(v);
  return w == null ? { date: null, bad: true } : { date: new Date(w - (w % 86_400_000)), bad: false };
}

// --- The posted body -------------------------------------------------------------------------------
// Long text is cut, never refused: a mail must not be lost because the AI wrote a long summary.
const text = (max: number) => z.preprocess((v) => (v == null ? "" : String(v).trim().slice(0, max)), z.string());
const need = (max: number) => text(max).pipe(z.string().min(1));
const bodySchema = z.object({
  messageId: need(200),
  mailbox: need(200),
  subject: need(1000),
  receivedAt: z.unknown().optional(),
  from: text(500),
  company: text(300),
  category: text(100),
  priority: text(20),
  isActionable: z.unknown().optional(),
  status: text(50), // old sheet rows: "Pending" or "Info only"
  actionRequired: text(2000),
  dueDate: z.unknown().optional(),
  summary: text(5000),
  gmailLink: text(1000),
  source: text(20),
});

export type MailIn = {
  messageId: string;
  mailbox: string;
  receivedAt: Date;
  fromText: string;
  subject: string;
  category: string;
  priority: MailPriority;
  actionRequired: string;
  dueDate: Date | null;
  summary: string;
  gmailLink: string;
  companyRaw: string;
  source: "n8n" | "import";
  /** False = information only. */
  actionable: boolean;
  /** AI fields that could not be read and were defaulted: shown on the item as "Check AI fields". */
  check: string[];
};

/** Read one posted mail. `missing` lists the required fields that are absent or unreadable (the caller answers 400). */
export function readMail(body: unknown): { mail: MailIn; missing?: undefined } | { mail?: undefined; missing: string[] } {
  if (typeof body !== "object" || body === null) return { missing: ["body"] };
  const r = bodySchema.safeParse(body);
  const receivedAt = parseReceived((body as { receivedAt?: unknown }).receivedAt);
  if (!r.success || !receivedAt) return { missing: [...new Set([...(r.error?.issues.map((i) => String(i.path[0] ?? "body")) ?? []), ...(receivedAt ? [] : ["receivedAt"])])] };
  const b = r.data;
  const due = parseDue(b.dueDate);
  const priority = (["HIGH", "MEDIUM", "LOW"] as const).find((p) => p === b.priority.toUpperCase());
  return {
    mail: {
      messageId: b.messageId,
      mailbox: b.mailbox.toLowerCase(),
      receivedAt,
      fromText: b.from,
      subject: b.subject,
      category: b.category,
      priority: priority ?? "MEDIUM",
      actionRequired: b.actionRequired,
      dueDate: due.date,
      summary: b.summary,
      // Shown as a link, so nothing but a real https address is kept.
      gmailLink: b.gmailLink.startsWith("https://") ? b.gmailLink : "",
      companyRaw: b.company,
      source: b.source === "import" ? "import" : "n8n",
      // Only a clear "no" makes it information only: a misread flag must never hide a notice that needs action.
      actionable: b.isActionable == null || b.isActionable === "" ? !/info/i.test(b.status) : !/^(false|0|no)$/i.test(String(b.isActionable).trim()),
      check: [...(due.bad ? ["due date"] : []), ...(priority ? [] : ["priority"])],
    },
  };
}

// --- Repeat notices --------------------------------------------------------------------------------
/** Subject without "RE:", "FW:", case and extra spaces. */
export const subjectKey = (s: string) => s.toLowerCase().replace(/^(\s*(re|fw|fwd)\s*:)+/, "").replace(/\s+/g, " ").trim();

export const REPEAT_HOURS = 72;
type Seen = { id: string; mailbox: string; companyRaw: string; subject: string; receivedAt: Date };
/**
 * The earlier copy of the same notice: same mailbox, company and subject, received in the 72 hours before.
 * Compared on the AI's company text, not the mapped company, so it works before any name is mapped.
 * A monthly reminder with the same subject falls outside the window and stays its own item.
 */
export function findRepeat(m: Omit<Seen, "id">, earlier: Seen[]): Seen | undefined {
  return earlier
    .filter((e) => {
      const gap = m.receivedAt.getTime() - e.receivedAt.getTime();
      return gap >= 0 && gap <= REPEAT_HOURS * 3_600_000 && e.mailbox === m.mailbox && companyKey(e.companyRaw) === companyKey(m.companyRaw) && subjectKey(e.subject) === subjectKey(m.subject);
    })
    .sort((a, b) => a.receivedAt.getTime() - b.receivedAt.getTime())[0];
}

// --- Status ----------------------------------------------------------------------------------------
type M = { status: string; dueDate: Date | null; receivedAt: Date };
const OPEN: ("PENDING" | "IN_PROGRESS")[] = ["PENDING", "IN_PROGRESS"];
/** Only Pending and In progress have a deadline. On an Info only item the date is just a date the mail mentions. */
export const mailOpen = (m: M) => m.status === "PENDING" || m.status === "IN_PROGRESS";
export const mailOverdue = (m: M, now: Date) => mailOpen(m) && !!m.dueDate && m.dueDate < now;
/** The deadline had already passed on the day the mail came in. */
export const lateOnArrival = (m: M) => !!m.dueDate && m.dueDate < today(m.receivedAt);
/** The same as database filters. Keep in step with the two above. */
export const mailWhere = {
  open: { status: { in: OPEN } },
  overdue: (now: Date) => ({ status: { in: OPEN }, dueDate: { lt: now } }),
};
