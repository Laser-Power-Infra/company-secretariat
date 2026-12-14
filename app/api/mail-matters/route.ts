// The mail feed. n8n's mail tracker posts each CS matter here; from then on it is worked only in this app.
//
//   POST /api/mail-matters   header  x-api-key: <MAIL_INGEST_KEY>   body: one mail as JSON (fields: lib/mail-matters.ts)
//
//   200 {"ok":true,"id":…,"result":"created" | "exists" | "repeat"}   posting the same Message ID again changes nothing
//   400 required field missing or unreadable (n8n does not retry)      401 wrong key
//   413 body over 64 KB      503 switched off in Settings, 500 database error (n8n retries both)
import { prisma } from "@/lib/prisma";
import { hasKey } from "@/lib/api-key";
import { log } from "@/lib/log";
import { getSettings } from "@/lib/settings";
import { today } from "@/lib/dates";
import { REPEAT_HOURS, companyKey, findRepeat, matchCompany, readMail, type MailIn } from "@/lib/mail-matters";

const no = (status: number, error: string, more?: object) => Response.json({ ok: false, error, ...more }, { status });
const found = (id: string) => Response.json({ ok: true, id, result: "exists" });
const byMessage = (messageId: string) => prisma.mailMatter.findUnique({ where: { messageId }, select: { id: true } });

export async function POST(req: Request) {
  if (!hasKey(req, process.env.MAIL_INGEST_KEY)) return no(401, "Unauthorized");
  const settings = await getSettings();
  if (!settings.mailIngestEnabled) return no(503, "The mail feed is switched off in Settings. Try again later.");
  const raw = await req.text();
  if (Buffer.byteLength(raw) > 64 * 1024) return no(413, "Body over 64 KB");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return no(400, "Body is not JSON");
  }
  const { mail, missing } = readMail(body);
  if (!mail) return no(400, `Missing or unreadable: ${missing.join(", ")}`, { fields: missing });

  try {
    const existing = await byMessage(mail.messageId);
    if (existing) return found(existing.id);
    const { id, repeat } = await save(mail, settings.mailImportFrom);
    return Response.json({ ok: true, id, result: repeat ? "repeat" : "created" });
  } catch (e) {
    // Two posts of the same mail at once: the second loses on the unique Message ID, which is still "exists".
    const twin = (e as { code?: string }).code === "P2002" ? await byMessage(mail.messageId).catch(() => null) : null;
    if (twin) return found(twin.id);
    console.error("[mail-matters]", e);
    return no(500, "Could not save the mail");
  }
}

async function save(m: MailIn, importFrom: Date | null) {
  const key = companyKey(m.companyRaw);
  const [alias, companies, earlier] = await Promise.all([
    key ? prisma.companyAlias.findUnique({ where: { alias: key } }) : null,
    prisma.company.findMany({ select: { id: true, name: true, shortName: true, cinOrLlpin: true } }),
    prisma.mailMatter.findMany({
      where: { mailbox: m.mailbox, status: { not: "DUPLICATE" }, receivedAt: { gte: new Date(m.receivedAt.getTime() - REPEAT_HOURS * 3_600_000), lte: m.receivedAt } },
      select: { id: true, mailbox: true, companyRaw: true, subject: true, receivedAt: true },
    }),
  ]);
  const repeat = findRepeat(m, earlier);
  const { actionable, check, ...fields } = m;
  // Old sheet rows from before the cut-off are history: nothing ever marked them done.
  const history = m.source === "import" && !!importFrom && today(m.receivedAt) < importFrom;
  const status = repeat ? "DUPLICATE" : !actionable ? "INFO_ONLY" : history ? "DONE" : "PENDING";
  const by = m.source;
  return prisma.$transaction(async (tx) => {
    const row = await tx.mailMatter.create({
      data: {
        ...fields,
        companyId: alias?.companyId ?? matchCompany(m.companyRaw, companies),
        status,
        duplicateOfId: repeat?.id,
        note: check.length ? `Check AI fields: ${check.join(", ")} could not be read.` : null,
        ...(status === "DONE" && { doneAt: new Date(), doneBy: by }),
        updatedBy: by,
      },
    });
    await log({ action: `mail received${repeat ? " (repeat notice)" : history ? " (old row, loaded as Done)" : ""}: ${m.subject.slice(0, 200)}`, channel: "JOB", companyId: row.companyId, mailId: row.id, by }, tx);
    return { id: row.id, repeat: !!repeat };
  });
}
