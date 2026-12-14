// The audit trail. Every change, reminder and job run writes one row here; rows are never edited or deleted.
import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";

type Db = Pick<typeof prisma, "log"> | Prisma.TransactionClient;

export type LogEntry = {
  action: string;
  by: string;
  companyId?: string | null;
  taskId?: string | null;
  mailId?: string | null;
  channel?: "APP" | "EMAIL" | "JOB";
  recipient?: string;
  messageText?: string;
  /** For an edit: { field: [old, new] }. Use `diff` to build it. */
  changes?: Record<string, unknown>;
};

/** Pass `db` = the transaction client to write inside a transaction. */
export const log = (e: LogEntry, db: Db = prisma) => db.log.create({ data: { ...e, changes: e.changes as Prisma.InputJsonValue | undefined } });

const plain = (v: unknown) => (v == null || v === "" ? null : JSON.parse(JSON.stringify(v)));

/** The fields of `next` whose value differs from `prev`, as { field: [old, new] }. Dates and Decimals compare as text. */
export function diff(prev: Record<string, unknown>, next: Record<string, unknown>) {
  const out: Record<string, [unknown, unknown]> = {};
  for (const k of Object.keys(next)) {
    const [a, b] = [plain(prev[k]), plain(next[k])];
    // "5000000" (a Decimal) and 5000000 (typed in) are the same figure.
    const same = JSON.stringify(a) === JSON.stringify(b) || (a != null && b != null && typeof b === "number" && Number(a) === b);
    if (!same) out[k] = [a, b];
  }
  return out;
}
