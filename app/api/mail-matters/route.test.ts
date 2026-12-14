import { beforeEach, expect, test, vi } from "vitest";

// A tiny stand-in for the two tables the endpoint touches.
const db = vi.hoisted(() => {
  const rows: Record<string, unknown>[] = [];
  const logs: Record<string, unknown>[] = [];
  const self = {
    rows,
    logs,
    settings: [] as { key: string; value: string }[],
    setting: { findMany: async () => self.settings },
    companyAlias: { findUnique: async () => null },
    company: { findMany: async () => [{ id: "aj", name: "A.J. Finance Private Limited", shortName: null, cinOrLlpin: null }] },
    mailMatter: {
      findUnique: async ({ where }: { where: { messageId: string } }) => rows.find((r) => r.messageId === where.messageId) ?? null,
      findMany: async () => rows.filter((r) => r.status !== "DUPLICATE"),
      create: async ({ data }: { data: Record<string, unknown> }) => {
        const row = { id: `m${rows.length + 1}`, ...data };
        rows.push(row);
        return row;
      },
    },
    log: { create: async ({ data }: { data: Record<string, unknown> }) => logs.push(data) },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(self),
  };
  return self;
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { POST } from "./route";

const mail = {
  messageId: "19b9d22796a5d0a9",
  mailbox: "dafinance311@gmail.com",
  receivedAt: "2026-01-08T10:22:00.000Z",
  subject: "CRIF HIGHMARK FORM C - NOTICE FOR SUBMISSION",
  company: "AJ Finance Pvt Limited",
  category: "CRIF",
  priority: "High",
  isActionable: true,
  dueDate: "2026-01-07",
};
const post = (body: unknown, key = "secret") => POST(new Request("http://x/api/mail-matters", { method: "POST", headers: { "x-api-key": key }, body: typeof body === "string" ? body : JSON.stringify(body) }));

beforeEach(() => {
  process.env.MAIL_INGEST_KEY = "secret";
  db.rows.length = db.logs.length = db.settings.length = 0;
});

test("the same mail posted twice is created once, mapped to its company and logged", async () => {
  const first = await post(mail);
  expect(await first.json()).toEqual({ ok: true, id: "m1", result: "created" });
  expect(db.rows[0]).toMatchObject({ companyId: "aj", status: "PENDING", priority: "HIGH", updatedBy: "n8n" });
  expect(db.rows[0]).not.toHaveProperty("actionable");
  expect(await (await post(mail)).json()).toEqual({ ok: true, id: "m1", result: "exists" });
  expect(db.rows).toHaveLength(1);
  expect(db.logs).toHaveLength(1);
});

test("the same notice a minute later is kept as a repeat of the first", async () => {
  await post(mail);
  const again = await post({ ...mail, messageId: "other-id", receivedAt: "2026-01-08T10:23:00.000Z" });
  expect(await again.json()).toMatchObject({ result: "repeat" });
  expect(db.rows[1]).toMatchObject({ status: "DUPLICATE", duplicateOfId: "m1" });
});

test("a wrong or missing key saves nothing, also when no key is configured", async () => {
  expect((await post(mail, "wrong")).status).toBe(401);
  delete process.env.MAIL_INGEST_KEY;
  expect((await post(mail, "")).status).toBe(401);
  expect(db.rows).toHaveLength(0);
});

test("bad bodies: missing fields are named, junk and oversize are refused", async () => {
  const r = await post({ ...mail, messageId: "" });
  expect(r.status).toBe(400);
  expect(await r.json()).toMatchObject({ ok: false, fields: ["messageId"] });
  expect((await post("{not json")).status).toBe(400);
  expect((await post({ ...mail, summary: "x".repeat(70_000) })).status).toBe(413);
  expect(db.rows).toHaveLength(0);
});

test("switched off in Settings answers 503 so n8n retries", async () => {
  db.settings.push({ key: "mailIngestEnabled", value: "false" });
  expect((await post(mail)).status).toBe(503);
});

test("old sheet rows: before the cut-off come in Done, info-only stays Info only, live mails are never touched by the cut-off", async () => {
  db.settings.push({ key: "mailImportFrom", value: "2026-11-01" });
  await post({ ...mail, source: "import" });
  await post({ ...mail, messageId: "b", subject: "DAKSH maintenance", isActionable: false, source: "import" });
  await post({ ...mail, messageId: "c", subject: "Another notice" });
  expect(db.rows.map((r) => [r.status, r.doneBy])).toEqual([["DONE", "import"], ["INFO_ONLY", undefined], ["PENDING", undefined]]);
});
