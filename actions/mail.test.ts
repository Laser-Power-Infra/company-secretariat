import { beforeEach, expect, test, vi } from "vitest";

const db = vi.hoisted(() => {
  const self = {
    mails: [] as Record<string, unknown>[],
    aliases: [] as Record<string, unknown>[],
    logs: [] as Record<string, unknown>[],
    user: { email: "admin@x.in", name: "A", role: "ADMIN", companyIds: null as string[] | null },
    mailMatter: {
      findUniqueOrThrow: async ({ where }: { where: { id: string } }) => self.mails.find((m) => m.id === where.id)!,
      findMany: async ({ where }: { where: { id: { not: string } } }) => self.mails.filter((m) => m.companyId == null && m.id !== where.id.not),
      update: async ({ where, data }: { where: { id: string }; data: object }) => Object.assign(self.mails.find((m) => m.id === where.id)!, data),
      updateMany: async ({ where, data }: { where: { id: { in: string[] } }; data: object }) => self.mails.filter((m) => where.id.in.includes(m.id as string)).forEach((m) => Object.assign(m, data)),
    },
    task: { findFirst: async ({ where }: { where: { id: string; companyId: string } }) => (where.id === "t-aj" && where.companyId === "aj" ? { id: "t-aj" } : null) },
    companyAlias: {
      findUnique: async ({ where }: { where: { alias: string } }) => self.aliases.find((a) => a.alias === where.alias) ?? null,
      upsert: async ({ create }: { create: Record<string, unknown> }) => self.aliases.push(create),
    },
    log: { create: async ({ data }: { data: Record<string, unknown> }) => self.logs.push(data) },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(self),
  };
  return self;
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));
vi.mock("@/lib/auth", () => ({ requireUser: async () => db.user }));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));

import { saveMail, setMailStatus } from "./mail";

const row = (id: string, companyRaw: string, more: object = {}) => ({ id, companyRaw, companyId: null, status: "PENDING", priority: "HIGH", category: "CRIF", dueDate: null, actionRequired: "", taskId: null, note: null, doneAt: null, doneBy: null, duplicateOfId: null, ...more });
const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries({ status: "PENDING", priority: "HIGH", category: "CRIF", ...o })) fd.set(k, v);
  return fd;
};

beforeEach(() => {
  db.user = { email: "admin@x.in", name: "A", role: "ADMIN", companyIds: null as string[] | null };
  db.aliases.length = db.logs.length = 0;
  db.mails.splice(0, Infinity, row("1", "AJ Finance Pvt Limited"), row("2", "A.J. FINANCE PRIVATE LIMITED."), row("3", "UIC Wires"));
});

test("an admin remembers a company name: the alias is saved and every unmapped mail with that name follows", async () => {
  const r = await saveMail(null, form({ id: "1", companyId: "aj", remember: "on" }));
  expect(r).toEqual({ ok: true, message: "Saved. 1 other mail with the same company name mapped too." });
  expect(db.mails.map((m) => m.companyId)).toEqual(["aj", "aj", null]);
  expect(db.aliases).toEqual([{ alias: "AJFINANCEPRIVATELIMITED", companyId: "aj", createdBy: "admin@x.in" }]);
  expect(db.logs.map((l) => l.mailId)).toEqual(["1", "1"]);
});

test("staff can map one mail but cannot remember the name", async () => {
  db.user.role = "STAFF";
  expect((await saveMail(null, form({ id: "1", companyId: "aj", remember: "on" })))?.ok).toBe(false);
  expect(db.mails[0].companyId).toBeNull();
  expect((await saveMail(null, form({ id: "1", companyId: "aj" })))?.ok).toBe(true);
  expect(db.mails.map((m) => m.companyId)).toEqual(["aj", null, null]);
  expect(db.aliases).toHaveLength(0);
});

test("a linked task must belong to the mail's company", async () => {
  expect((await saveMail(null, form({ id: "1", companyId: "uic", taskId: "t-aj" })))?.ok).toBe(false);
  expect((await saveMail(null, form({ id: "1", companyId: "aj", taskId: "t-aj" })))?.ok).toBe(true);
  expect(db.mails[0].taskId).toBe("t-aj");
});

test("Done records who and when; reopening clears it; Repeat cannot be set by hand", async () => {
  await setMailStatus(null, form({ id: "3", status: "DONE" }));
  expect(db.mails[2]).toMatchObject({ status: "DONE", doneBy: "admin@x.in" });
  expect(db.mails[2].doneAt).toBeInstanceOf(Date);
  await setMailStatus(null, form({ id: "3", status: "PENDING" }));
  expect(db.mails[2]).toMatchObject({ status: "PENDING", doneAt: null, doneBy: null });
  expect((await setMailStatus(null, form({ id: "3", status: "DUPLICATE" })))?.ok).toBe(false);
  expect((await saveMail(null, form({ id: "3", status: "DUPLICATE" })))?.ok).toBe(false);
});

test("staff limited to one company cannot touch another company's mail, or move a mail out of their companies", async () => {
  db.user = { email: "s@x.in", name: "S", role: "STAFF", companyIds: ["aj"] };
  db.mails[0].companyId = "aj";
  db.mails[1].companyId = "uic";
  await expect(setMailStatus(null, form({ id: "2", status: "DONE" }))).rejects.toThrow("access");
  await expect(saveMail(null, form({ id: "3", companyId: "aj" }))).rejects.toThrow("access"); // unmapped
  expect((await saveMail(null, form({ id: "1", companyId: "uic" })))?.ok).toBe(false);
  expect((await saveMail(null, form({ id: "1" })))?.ok).toBe(false);
  expect((await setMailStatus(null, form({ id: "1", status: "DONE" })))?.ok).toBe(true);
  expect(db.mails.map((m) => m.status)).toEqual(["DONE", "PENDING", "PENDING"]);
});
