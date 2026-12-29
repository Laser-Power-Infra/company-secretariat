import { beforeEach, expect, test, vi } from "vitest";

// A tiny stand-in for the tables the import touches.
const db = vi.hoisted(() => {
  type Row = Record<string, unknown>;
  const t = { companies: [] as Row[], licences: [] as Row[], mails: [] as Row[], papers: [] as Row[], logs: [] as Row[] };
  const self = {
    t,
    company: {
      findMany: async () => t.companies.map((c) => ({ ...c })),
      create: async ({ data }: { data: Row }) => {
        const row = { id: `c${t.companies.length + 1}`, status: "DRAFT", ...data };
        t.companies.push(row);
        return row;
      },
    },
    licence: { findMany: async () => t.licences, createMany: async ({ data }: { data: Row[] }) => t.licences.push(...data) },
    paper: {
      createMany: async ({ data }: { data: Row[] }) => {
        const fresh = data.filter((d) => !t.papers.some((p) => p.location === d.location && p.fileName === d.fileName));
        t.papers.push(...fresh);
        return { count: fresh.length };
      },
    },
    mailMatter: {
      findMany: async () => t.mails.filter((m) => m.companyId === null),
      updateMany: async ({ where, data }: { where: { id: { in: string[] } }; data: Row }) => t.mails.filter((m) => where.id.in.includes(m.id as string)).forEach((m) => Object.assign(m, data)),
    },
    log: { create: async ({ data }: { data: Row }) => t.logs.push(data) },
    $transaction: async (fn: (tx: unknown) => unknown) => fn(self),
  };
  return self;
});
vi.mock("@/lib/prisma", () => ({ prisma: db }));

import { POST } from "./route";

const list = {
  companies: [
    { name: "Acme Finance Private Limited", type: "PRIVATE", cinOrLlpin: "U00000WB2000PTC000001" },
    { name: "Beta Wires Limited", type: "PUBLIC_UNLISTED" },
  ],
  licences: [
    { company: "Acme Finance Pvt. Ltd.", type: "Factory (Unit 1)", number: "F-1", expiryDate: "2027-01-31" },
    { company: "Beta Wires Limited", type: "Trade licence" },
  ],
};
const post = (body: unknown, key = "secret") => POST(new Request("http://x/api/import", { method: "POST", headers: { "x-api-key": key }, body: JSON.stringify(body) }));

beforeEach(() => {
  process.env.IMPORT_KEY = "secret";
  for (const rows of Object.values(db.t)) rows.length = 0;
});

test("no key set, or a wrong key, saves nothing", async () => {
  expect((await post(list, "wrong")).status).toBe(401);
  delete process.env.IMPORT_KEY;
  expect((await post(list, "")).status).toBe(401);
  expect(db.t.companies).toHaveLength(0);
});

test("a dry run reports the result and saves nothing", async () => {
  const r = await (await post({ ...list, dryRun: true })).json();
  expect(r).toMatchObject({ companiesAdded: ["C001 Acme Finance Private Limited", "C002 Beta Wires Limited"], licencesAdded: 2 });
  expect([db.t.companies, db.t.licences, db.t.logs].map((x) => x.length)).toEqual([0, 0, 0]);
});

test("the list goes in once, waiting mails are mapped, and a second post changes nothing", async () => {
  db.t.mails.push({ id: "m1", companyId: null, companyRaw: "ACME FINANCE PVT LTD" }, { id: "m2", companyId: null, companyRaw: "Someone Else" });
  const r = await (await post(list)).json();
  expect(r).toMatchObject({ licencesAdded: 2, mailsMapped: 1, mailsStillUnmapped: 1 });
  expect(db.t.companies.map((c) => c.status)).toEqual(["DRAFT", "DRAFT"]);
  expect(db.t.licences[0]).toMatchObject({ companyId: "c1", number: "F-1", expiryDate: new Date("2027-01-31") });
  expect(db.t.mails.map((m) => m.companyId)).toEqual(["c1", null]);
  const logs = db.t.logs.length;
  expect(await (await post(list)).json()).toMatchObject({ companiesAdded: [], licencesAdded: 0, licencesSkipped: 2 });
  expect([db.t.companies.length, db.t.licences.length, db.t.logs.length]).toEqual([2, 2, logs]);
});

test("a company already here is kept as it is, and new codes go on from the highest one", async () => {
  db.t.companies.push({ id: "old", code: "C007", name: "ACME", shortName: null, cinOrLlpin: "U00000WB2000PTC000001", status: "ACTIVE" });
  const r = await (await post(list)).json();
  expect(r.companiesAdded).toEqual(["C008 Beta Wires Limited"]);
  expect(db.t.companies[0]).toMatchObject({ name: "ACME", status: "ACTIVE" });
  // Named by its full name, which this short entry does not carry: the caller is told, nothing is guessed.
  expect(r.unknownCompanies).toEqual(["Acme Finance Pvt. Ltd."]);
});

test("a bad row refuses the whole list", async () => {
  const r = await post({ companies: [{ name: "X", type: "SHOP" }], licences: list.licences });
  expect(r.status).toBe(400);
  expect(db.t.companies).toHaveLength(0);
});

test("papers go in once; one whose company is not known keeps the list's words and no company", async () => {
  const paper = { kind: "Board resolutions", fileName: "BR.pdf", location: "server folder", source: "server" };
  const papers = [{ ...paper, company: "Beta Wires Ltd" }, { ...paper, fileName: "Minutes.pdf", company: "More than one company" }];
  expect(await (await post({ ...list, papers, dryRun: true })).json()).toMatchObject({ papersAdded: null, papersWithoutCompany: 1 });
  expect(db.t.papers).toHaveLength(0);
  expect(await (await post({ ...list, papers })).json()).toMatchObject({ papersAdded: 2, papersWithoutCompany: 1 });
  expect(db.t.papers.map((p) => [p.companyId, p.companyRaw])).toEqual([["c2", "Beta Wires Ltd"], [null, "More than one company"]]);
  expect(await (await post({ papers })).json()).toMatchObject({ papersAdded: 0 });
});
