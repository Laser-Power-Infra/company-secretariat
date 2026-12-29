import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { canSee, mine, myCompanies } from "@/lib/access";
import { ActionForm } from "@/components/action-form";
import { Banner, Card, Checkbox, Chip, FORM_GRID, Input, PageHeader, Select, Textarea } from "@/components/ui";
import { MAIL_STATUS_TONE, MailDue, PRIORITY_TONE } from "@/components/mail-table";
import { saveMail, setMailStatus } from "@/actions/mail";
import { MAIL_PRIORITY, MAIL_STATUS } from "@/lib/constants";
import { fmt, fmtTime, iso, today } from "@/lib/dates";
import { mailOverdue } from "@/lib/mail-matters";
import { where } from "@/lib/status";

const link = "text-blue-700 underline";

export default async function MailMatterPage({ params }: PageProps<"/mail/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const m = await prisma.mailMatter.findUnique({ where: { id }, include: { company: true, task: { include: { rule: true } }, logs: { orderBy: { at: "desc" }, take: 50 } } });
  if (!m || !canSee(user, m.companyId)) notFound();
  const now = today();
  const [companies, tasks, repeats, original] = await Promise.all([
    prisma.company.findMany({ where: myCompanies(user), orderBy: { name: "asc" }, select: { id: true, name: true } }),
    // The company's open tasks, plus the linked one even if it has since been filed.
    m.companyId ? prisma.task.findMany({ where: { companyId: m.companyId, OR: [where.open, { id: m.taskId ?? "" }] }, include: { rule: { select: { form: true } } }, orderBy: { dueDate: "asc" }, take: 200 }) : [],
    prisma.mailMatter.findMany({ where: { AND: mine(user), duplicateOfId: m.id, status: "DUPLICATE" }, orderBy: { receivedAt: "asc" }, select: { id: true, receivedAt: true, subject: true } }),
    m.duplicateOfId ? prisma.mailMatter.findFirst({ where: { AND: mine(user), id: m.duplicateOfId }, select: { id: true, subject: true, receivedAt: true } }) : null,
  ]);
  const late = mailOverdue(m, now);
  const repeat = m.status === "DUPLICATE";
  // Repeat is set by the mail feed, so it is offered only on an item that already is one.
  const statuses = Object.fromEntries(Object.entries(MAIL_STATUS).filter(([k]) => k !== "DUPLICATE" || repeat));
  const facts: [string, React.ReactNode][] = [
    ["Company", m.company ? <Link key="c" href={`/companies/${m.companyId}`} className={link}>{m.company.name}</Link> : <Chip key="u" tone="amber">Unmapped</Chip>],
    ["Company as the AI read it", m.companyRaw],
    ["From", m.fromText],
    ["Mailbox", m.mailbox],
    ["Received", `${fmtTime(m.receivedAt)} IST`],
    [m.status === "INFO_ONLY" ? "Date mentioned" : "Due date", <MailDue key="d" mail={m} today={now} />],
    ["Action needed", m.actionRequired],
    ["Summary", m.summary],
    ["Linked task", m.task && <Link key="t" href={`/tasks/${m.task.id}`} className={link}>{m.task.rule.form} · {m.task.periodLabel}</Link>],
    ["Done", m.doneAt && `${fmtTime(m.doneAt)} IST by ${m.doneBy}`],
    ["Came in through", m.source === "import" ? "The one-off load of old sheet rows" : "n8n mail tracker"],
    ["Mail", m.gmailLink && <a key="g" href={m.gmailLink} target="_blank" rel="noreferrer" className={link}>Open in Gmail</a>],
  ];

  return (
    <>
      <PageHeader title={m.subject} sub={[m.category, m.company?.shortName ?? m.company?.name ?? m.companyRaw].filter(Boolean).join(" · ")}>
        <Chip tone={late ? "red" : MAIL_STATUS_TONE[m.status]}>{late ? `Overdue · ${MAIL_STATUS[m.status]}` : MAIL_STATUS[m.status]}</Chip>
        <Chip tone={PRIORITY_TONE[m.priority]}>Priority: {MAIL_PRIORITY[m.priority]}</Chip>
      </PageHeader>

      {repeat && (
        <Banner tone="grey">
          <div className="flex flex-wrap items-center gap-3">
            <span>
              This is a repeat of {original ? <Link href={`/mail/${original.id}`} className={link}>the notice received {fmtTime(original.receivedAt)}</Link> : "an earlier notice"}. Work the first one.
            </span>
            <ActionForm action={setMailStatus} submit="Not a repeat" variant="secondary" className="[&>div]:mt-0">
              <input type="hidden" name="id" value={m.id} />
              <input type="hidden" name="status" value="PENDING" />
            </ActionForm>
          </div>
        </Banner>
      )}

      {m.note?.startsWith("Check AI fields") && <Banner>{m.note} Check them against the mail and correct them below.</Banner>}

      <div className="grid gap-5">
        <Card>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
            {facts.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-slate-600">{k}</dt>
                <dd className="whitespace-pre-wrap">{v}</dd>
              </div>
            ))}
          </dl>
        </Card>

        <Card title="Work this mail" sub="Company, category, priority, due date and action were read from the mail by AI: correct them here if they are wrong.">
          <ActionForm action={saveMail} submit="Save">
            <input type="hidden" name="id" value={m.id} />
            <div className={FORM_GRID}>
              <Select name="status" label="Status" options={statuses} defaultValue={m.status} />
              <Select name="priority" label="Priority" options={MAIL_PRIORITY} defaultValue={m.priority} />
              <Input name="dueDate" label="Due date" type="date" defaultValue={iso(m.dueDate)} />
              <Select name="companyId" label="Company" options={Object.fromEntries(companies.map((c) => [c.id, c.name]))} empty="Not mapped" defaultValue={m.companyId ?? ""} hint={companies.length ? undefined : "No company exists yet. Add it on the Companies page first."} />
              <Input name="category" label="Category" defaultValue={m.category} />
              <Select
                name="taskId"
                label="Linked compliance task"
                options={Object.fromEntries(tasks.map((t) => [t.id, `${t.rule.form} · ${t.periodLabel} · due ${fmt(t.dueDate)}`]))}
                empty="None"
                defaultValue={m.taskId ?? ""}
                hint={m.companyId ? "When the mail is about a filing already on the task list." : "Pick the company and save first."}
              />
              {user.role === "ADMIN" && m.companyRaw && (
                <div className="sm:col-span-2 lg:col-span-3">
                  <Checkbox name="remember" label={`Remember this name: every mail for “${m.companyRaw}” goes to the company picked above`} />
                </div>
              )}
              <Textarea name="actionRequired" label="Action needed" defaultValue={m.actionRequired} />
              <Textarea name="note" label="Note" defaultValue={m.note ?? ""} />
            </div>
          </ActionForm>
        </Card>

        {repeats.length > 0 && (
          <Card title={`Repeats of this notice (${repeats.length})`} sub="The same notice sent again within 72 hours. They are kept, not deleted.">
            <ul className="space-y-2 text-sm">
              {repeats.map((r) => (
                <li key={r.id}>
                  <span className="text-slate-600">{fmtTime(r.receivedAt)}</span> · <Link href={`/mail/${r.id}`} className={link}>{r.subject}</Link>
                </li>
              ))}
            </ul>
          </Card>
        )}

        <Card title="History">
          <ul className="space-y-3 text-sm">
            {m.logs.map((l) => (
              <li key={l.id}>
                <span className="text-slate-600">{fmtTime(l.at)} · {l.by}</span> · {l.action}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
