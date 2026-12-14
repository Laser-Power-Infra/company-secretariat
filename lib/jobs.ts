// The scheduled jobs, run by POST /api/jobs/<name> (see app/api/jobs/[job]/route.ts).
// Each one is safe to run twice on the same day.
import { prisma } from "@/lib/prisma";
import { sendMail } from "@/lib/mail";
import { getSettings } from "@/lib/settings";
import { openYear } from "@/lib/open-year";
import { addDays, daysBetween, fmt, fyOf, iso, today } from "@/lib/dates";
import { isDueSoon, isOverdue } from "@/lib/status";
import { mailWhere } from "@/lib/mail-matters";
import { EVENT_TYPES } from "@/lib/constants";

const BY = "job";
const OPEN = { status: { notIn: ["FILED", "NOT_APPLICABLE"] as ("FILED" | "NOT_APPLICABLE")[] }, company: { status: "ACTIVE" as const } };

/** 1 April each year (and harmless on any other day): this financial year's tasks for every active company. */
export const yearOpener = () => openYear(fyOf(today()), BY);

/**
 * Every morning: tasks whose internal due date is 30, 15, 7 or 1 days away and whose documents are not complete.
 * One mail per person per company, listing exactly what is needed. Until Puja approves the wording
 * (setting clientMailApproved), every mail goes to Puja instead of the client.
 */
export async function dailyReminders() {
  const s = await getSettings();
  const now = today();
  const tasks = await prisma.task.findMany({
    where: {
      ...OPEN,
      docsStatus: { not: "COMPLETE" },
      internalDueDate: { in: s.reminderDays.map((d) => addDays(now, d)) },
      OR: [{ lastReminderOn: null }, { lastReminderOn: { lt: now } }],
    },
    include: { rule: true, person: true, company: { include: { people: true } } },
    orderBy: { dueDate: "asc" },
  });

  // Who is asked: the director the task is for, else the company's person in the rule's role, else the client contact.
  const groups = new Map<string, { to: string | null; name: string; tasks: typeof tasks }>();
  for (const t of tasks) {
    const role = t.rule.ownerRole;
    const p = (role === "DIRECTOR" && t.person?.email ? t.person : null) ?? (role ? t.company.people.find((x) => x.role === role && x.email && !x.ceasedOn) : null);
    const to = p?.email ?? t.company.clientContactEmail;
    const name = p?.name ?? t.company.clientContactName ?? "Sir / Madam";
    const key = `${t.companyId}|${to ?? ""}`;
    if (!groups.has(key)) groups.set(key, { to, name, tasks: [] });
    groups.get(key)!.tasks.push(t);
  }

  const sent: string[] = [];
  let notSent = 0;
  for (const g of groups.values()) {
    const company = g.tasks[0].company;
    const lines = g.tasks.map((t) => {
      const folder = t.docsFolderUrl ?? company.driveFolderUrl;
      return `- ${t.rule.form}, ${t.periodLabel}: due ${fmt(t.dueDate)}. Please send by ${fmt(t.internalDueDate)}: ${t.rule.inputsNeeded ?? "the documents for this filing"}.${folder ? ` Upload here: ${folder}` : ""}`;
    });
    const text = [`Dear ${g.name},`, "", `The following compliance filings of ${company.name} are coming up. Please send the documents listed against each.`, "", ...lines, "", "Regards,", s.senderName || "Compliance team"].join("\n");
    const toClient = s.clientMailApproved && !!g.to;
    const mail = toClient
      ? { to: [g.to!], cc: s.pujaEmail ? [s.pujaEmail] : [], subject: `${company.name}: documents needed for upcoming filings`, text }
      : { to: s.pujaEmail ? [s.pujaEmail] : [], subject: `[Not sent to client${g.to ? `: ${g.to}` : ": no contact email"}] ${company.name}: documents needed`, text };
    const r = await sendMail(mail);
    const reached = toClient && r.status === "SENT";
    await prisma.$transaction([
      // Only a mail that went out counts as today’s reminder: a failed one is tried again when the job is run again.
      ...(r.status === "SENT" ? [prisma.task.updateMany({ where: { id: { in: g.tasks.map((t) => t.id) } }, data: { lastReminderOn: now, updatedBy: BY } })] : []),
      // The first request that really reaches the client moves the task to Waiting on client.
      ...(reached ? g.tasks.filter((t) => t.status === "NOT_STARTED").map((t) => prisma.task.update({ where: { id: t.id }, data: { status: "WAITING_ON_CLIENT", waitingOn: t.rule.inputOwner } })) : []),
      prisma.log.createMany({
        data: g.tasks.map((t) => ({
          companyId: t.companyId,
          taskId: t.id,
          action: reached ? "reminder sent" : `reminder not sent to client (${r.status === "SENT" ? "client mail not approved yet, sent to Puja" : (r.error ?? r.status)})`,
          channel: "EMAIL",
          recipient: mail.to.join(", ") || null,
          messageText: text, // kept so Puja can paste it into WhatsApp
          by: BY,
        })),
      }),
    ]);
    if (r.status !== "SENT") notSent++;
    if (reached) sent.push(`${company.name} → ${g.to ?? "no contact email"}: ${g.tasks.map((t) => t.rule.form).join(", ")}`);
  }

  // One digest to Puja of everything that went out today, when mails went to clients directly.
  if (sent.length && s.clientMailApproved && s.pujaEmail) await sendMail({ to: [s.pujaEmail], subject: `Reminders sent today: ${sent.length}`, text: sent.join("\n") });
  return { tasks: tasks.length, mails: groups.size - notSent, notSent };
}

/** Every Monday: what is overdue and what falls due in the next 7 days, by company, with the late-fee exposure. Then the same for mail matters. */
export async function weeklyDigest() {
  const s = await getSettings();
  const now = today();
  const tasks = (await prisma.task.findMany({ where: { ...OPEN, dueDate: { lte: addDays(now, 7) } }, include: { rule: true, company: true }, orderBy: [{ company: { name: "asc" } }, { dueDate: "asc" }] })).filter(
    (t) => isOverdue(t, now) || isDueSoon(t, now, 7),
  );
  const overdue = tasks.filter((t) => isOverdue(t, now)).length;
  const byCompany = Map.groupBy(tasks, (t) => t.company.name);
  const text = [...byCompany].flatMap(([name, list]) => [
    name,
    ...list.map((t) => {
      const late = daysBetween(t.dueDate, now);
      return `  ${late > 0 ? `OVERDUE ${late} days` : `due ${fmt(t.dueDate)}`}: ${t.rule.form}, ${t.periodLabel}. Documents: ${t.docsStatus.toLowerCase().replace("_", " ")}.${t.waitingOn ? ` Waiting on ${t.waitingOn}.` : ""}${late > 0 && t.rule.penaltyText ? ` Late fee: ${t.rule.penaltyText}.` : ""}`;
    }),
    "",
  ]);
  // Mail matters: open ones that are overdue or due within 7 days. An unmapped one is listed under the name the AI read.
  const mails = await prisma.mailMatter.findMany({ where: { ...mailWhere.open, dueDate: { lte: addDays(now, 7) } }, include: { company: { select: { name: true } } }, orderBy: { dueDate: "asc" } });
  if (mails.length) text.push("MAIL MATTERS", "");
  for (const [name, list] of Map.groupBy(mails, (m) => m.company?.name ?? `${m.companyRaw || "No company named"} (unmapped)`))
    text.push(name, ...list.map((m) => `  ${m.dueDate! < now ? `OVERDUE ${daysBetween(m.dueDate!, now)} days` : `due ${fmt(m.dueDate)}`}: ${m.subject}.${m.actionRequired ? ` Action: ${m.actionRequired}` : ""}`), "");
  const any = tasks.length + mails.length > 0;
  const subject = `Compliance this week: ${overdue} overdue, ${tasks.length - overdue} due in 7 days${mails.length ? `, ${mails.length} mail matters` : ""}`;
  const r = any && s.pujaEmail ? await sendMail({ to: [s.pujaEmail], subject, text: text.join("\n") }) : { status: "SKIPPED", error: any ? "No digest email in settings" : "Nothing due" };
  await prisma.log.create({ data: { action: `weekly digest ${r.status.toLowerCase()}${r.error ? `: ${r.error}` : ""}`, channel: "EMAIL", recipient: s.pujaEmail || null, messageText: text.join("\n") || null, by: BY } });
  return { overdue, dueIn7Days: tasks.length - overdue, mailMatters: mails.length, mail: r.status };
}

/** Early each month: ask every client whether any event happened last month (director change, allotment, charge, …). */
export async function eventAsk() {
  const s = await getSettings();
  const month = iso(today()).slice(0, 7);
  const companies = await prisma.company.findMany({ where: { status: "ACTIVE" }, orderBy: { name: "asc" } });
  let mails = 0;
  for (const c of companies) {
    const action = `event confirmation asked for ${month}`;
    if (await prisma.log.findFirst({ where: { companyId: c.id, action: { startsWith: `${action}: sent` } } })) continue; // already asked this month; a failed mail is tried again
    const text = [
      `Dear ${c.clientContactName ?? "Sir / Madam"},`,
      "",
      `Please confirm whether any of the following happened in ${c.name} last month. Each one needs a filing within 15 to 30 days, so a short reply ("nothing to report" is fine) keeps the company clear of late fees.`,
      "",
      ...Object.values(EVENT_TYPES).map((e) => `- ${e}`),
      "",
      "Regards,",
      s.senderName || "Compliance team",
    ].join("\n");
    const toClient = s.clientMailApproved && !!c.clientContactEmail;
    const to = toClient ? [c.clientContactEmail!] : s.pujaEmail ? [s.pujaEmail] : [];
    const r = await sendMail({ to, cc: toClient && s.pujaEmail ? [s.pujaEmail] : [], subject: `${toClient ? "" : "[Not sent to client] "}${c.name}: any changes last month?`, text });
    await prisma.log.create({ data: { companyId: c.id, action: `${action}: ${r.status !== "SENT" ? `not sent (${r.error ?? r.status})` : toClient ? "sent" : "sent to the digest email only (client mail not approved yet)"}`, channel: "EMAIL", recipient: to.join(", ") || null, messageText: text, by: BY } });
    if (r.status === "SENT") mails++;
  }
  return { companies: companies.length, mails };
}
