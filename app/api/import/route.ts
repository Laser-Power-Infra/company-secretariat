// One-off load of the client master: companies, their licences and where their papers are kept, posted from a list kept outside the app.
//
//   POST /api/import   header  x-api-key: <IMPORT_KEY>   body {"dryRun": true, "companies": […], "licences": […], "papers": […]}
//
// Unset IMPORT_KEY (the normal state) refuses everyone: set it for the load, remove it afterwards.
// It only ever adds. A company already here (same name, short name or CIN) and a licence already here (same company,
// type and number, or for a paper the same place and file name) are left exactly as they are, so posting the same list again changes nothing.
// New companies come in as Draft: a person checks and activates each one on its page.
// "dryRun": true answers what would happen and saves nothing.
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { hasKey } from "@/lib/api-key";
import { log } from "@/lib/log";
import { f } from "@/lib/form";
import { companyKey, matchCompany } from "@/lib/mail-matters";
import { COMPANY_TYPES, FLAGS } from "@/lib/constants";

export const maxDuration = 60;

const BY = "import";
const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const schema = z.object({
  dryRun: z.boolean().default(false),
  companies: z
    .array(z.object({ name: f.text, shortName: f.optText, cinOrLlpin: f.optText, type: z.enum(keys(COMPANY_TYPES)), flags: z.array(z.enum(keys(FLAGS))).default([]), notes: f.optText }).strict())
    .max(100)
    .default([]),
  licences: z
    .array(z.object({ company: f.text, type: f.text, number: f.optText, authority: f.optText, state: f.optText, issuedOn: f.optDate, expiryDate: f.optDate, fileUrl: f.url }).strict())
    .max(1000)
    .default([]),
  // In parts of up to 2,000, to stay under the host's body limit.
  papers: z
    .array(
      z
        .object({ company: f.text, kind: f.text, fileName: f.text, location: f.text, source: z.enum(["server", "mail"]), fileUrl: f.url, mailUrl: f.url, changedOn: f.optDate })
        .strict(),
    )
    .max(2000)
    .default([]),
});

const licenceKey = (l: { companyId: string; type: string; number: string | null }) => [l.companyId, companyKey(l.type), companyKey(l.number ?? "")].join("|");

export async function POST(req: Request) {
  if (!hasKey(req, process.env.IMPORT_KEY)) return Response.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: false, error: "Bad list", issues: parsed.error.issues.slice(0, 20).map((i) => `${i.path.join(".")}: ${i.message}`) }, { status: 400 });
  const { dryRun, companies, licences, papers } = parsed.data;

  try {
    // One transaction: the whole list goes in, or none of it.
    const result = await prisma.$transaction(
      async (tx) => {
        const known = await tx.company.findMany({ select: { id: true, code: true, name: true, shortName: true, cinOrLlpin: true, status: true } });
        const before = known.map((c) => `${c.code} ${c.name} (${c.status})`);
        const find = (name: string, cin?: string | null) =>
          matchCompany(name, known) ?? (cin ? known.find((c) => c.cinOrLlpin?.toUpperCase() === cin.toUpperCase())?.id : undefined);

        // C001, C002, …: on from the highest number in use, as on the New company form.
        let n = Math.max(0, ...known.map((c) => Number(/^C(\d+)$/.exec(c.code)?.[1] ?? 0)));
        const added: string[] = [];
        for (const c of companies) {
          if (find(c.name, c.cinOrLlpin)) continue;
          const code = `C${String(++n).padStart(3, "0")}`;
          const id = dryRun ? `new-${code}` : (await tx.company.create({ data: { ...c, code, updatedBy: BY } })).id;
          if (!dryRun) await log({ companyId: id, action: "company created (loaded from a list)", channel: "JOB", by: BY }, tx);
          known.push({ id, code, name: c.name, shortName: c.shortName, cinOrLlpin: c.cinOrLlpin, status: "DRAFT" });
          added.push(`${code} ${c.name}`);
        }

        const have = new Set((await tx.licence.findMany({ select: { companyId: true, type: true, number: true } })).map(licenceKey));
        const unknownCompanies = new Set<string>();
        const perCompany: Record<string, number> = {};
        const rows = [];
        for (const { company, ...l } of licences) {
          const companyId = find(company);
          if (!companyId) {
            unknownCompanies.add(company);
            continue;
          }
          const row = { ...l, companyId, updatedBy: BY };
          if (have.has(licenceKey(row))) continue;
          have.add(licenceKey(row));
          rows.push(row);
          perCompany[companyId] = (perCompany[companyId] ?? 0) + 1;
        }
        if (!dryRun) {
          await tx.licence.createMany({ data: rows });
          for (const [companyId, count] of Object.entries(perCompany)) await log({ companyId, action: `${count} licences loaded from a list`, channel: "JOB", by: BY }, tx);
        }

        // A paper whose company is not in the app (or is "more than one") is kept, without a company.
        const paperRows = papers.map(({ company, ...p }) => ({ ...p, companyRaw: company, companyId: find(company) ?? null }));
        const papersAdded = dryRun || !papers.length ? null : (await tx.paper.createMany({ data: paperRows, skipDuplicates: true })).count;
        if (papersAdded) await log({ action: `${papersAdded} papers loaded from a list`, channel: "JOB", by: BY }, tx);

        // Mails that came in before their company was here. Each keeps the AI's text; only an exact name or CIN match is mapped.
        const waiting = await tx.mailMatter.findMany({ where: { companyId: null }, select: { id: true, companyRaw: true } });
        const mapped = waiting.flatMap((m) => {
          const companyId = matchCompany(m.companyRaw, known);
          return companyId ? [{ id: m.id, companyId }] : [];
        });
        if (!dryRun)
          for (const [companyId, list] of Map.groupBy(mapped, (m) => m.companyId)) {
            await tx.mailMatter.updateMany({ where: { id: { in: list.map((m) => m.id) }, companyId: null }, data: { companyId, updatedBy: BY } });
            await log({ companyId, action: `${list.length} waiting mails mapped to this company`, channel: "JOB", by: BY }, tx);
          }

        return {
          alreadyHere: before,
          companiesAdded: added,
          licencesAdded: rows.length,
          licencesSkipped: licences.length - rows.length,
          papersAdded, // null in a dry run
          papersWithoutCompany: paperRows.filter((p) => !p.companyId).length,
          unknownCompanies: [...unknownCompanies],
          mailsMapped: mapped.length,
          mailsStillUnmapped: waiting.length - mapped.length,
        };
      },
      { maxWait: 15_000, timeout: 40_000 } /* the first call after a quiet time waits for the database to wake */,
    );
    return Response.json({ ok: true, dryRun, ...result });
  } catch (e) {
    console.error("[import]", e);
    return Response.json({ ok: false, error: "Could not save the list. Nothing was saved." }, { status: 500 });
  }
}
