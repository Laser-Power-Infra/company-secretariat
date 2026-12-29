import Link from "next/link";
import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { canSee } from "@/lib/access";
import { ActionForm } from "@/components/action-form";
import { Card, Chip, FORM_GRID, Input, PageHeader, Select, Table, Textarea, inr, inputClass } from "@/components/ui";
import { DOCS_TONE, STATUS_TONE } from "@/components/task-table";
import { MAIL_ROW, MailTable } from "@/components/mail-table";
import { addDocument, recordFiling, updateTask, verifyDocument } from "@/actions/tasks";
import { DOCS_STATUS, TASK_STATUS } from "@/lib/constants";
import { daysBetween, fmt, fmtTime, iso, today } from "@/lib/dates";
import { isOverdue } from "@/lib/status";

// Filed is set only by recording the filing, so it is not offered here.
const EDITABLE_STATUS = Object.fromEntries(Object.entries(TASK_STATUS).filter(([k]) => k !== "FILED"));

export default async function TaskPage({ params }: PageProps<"/tasks/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const t = await prisma.task.findUnique({
    where: { id },
    include: { rule: true, company: true, person: true, licence: true, event: true, filing: true, documents: { orderBy: { receivedOn: "asc" } }, logs: { orderBy: { at: "desc" }, take: 50 }, mails: { include: MAIL_ROW, orderBy: { receivedAt: "desc" } } },
  });
  if (!t || !canSee(user, t.companyId)) notFound();
  const now = today();
  const late = isOverdue(t, now);
  const filed = t.status === "FILED";
  const folder = t.docsFolderUrl ?? t.company.driveFolderUrl;
  const facts: [string, React.ReactNode][] = [
    ["Company", <Link key="c" href={`/companies/${t.companyId}`} className="text-blue-700 underline">{t.company.name}</Link>],
    ["Period", t.periodLabel],
    ["For", t.person?.name ?? (t.licence ? `${t.licence.type} ${t.licence.number ?? ""}` : t.subjectKey) ?? ""],
    ["Due date", `${fmt(t.dueDate)}${filed ? "" : late ? ` · ${daysBetween(t.dueDate, now)} days late` : ` · in ${daysBetween(now, t.dueDate)} days`}`],
    ["Documents needed by", fmt(t.internalDueDate)],
    ["Documents needed", t.rule.inputsNeeded],
    ["Provided by", t.rule.inputOwner],
    ["Signed by", t.rule.signer],
    ["Late fee", t.rule.penaltyText],
    ["Law", t.rule.lawReference],
    ["Rule note", t.rule.notes],
    ["Event", t.event?.details],
    ["Last reminder", t.lastReminderOn ? fmt(t.lastReminderOn) : null],
  ];

  return (
    <>
      <PageHeader title={`${t.rule.form} · ${t.company.shortName ?? t.company.name}`} sub={<>{t.rule.title} · <span className="font-mono text-xs">{t.code}</span></>}>
        <Chip tone={late ? "red" : STATUS_TONE[t.status]}>{late ? `Overdue · ${TASK_STATUS[t.status]}` : TASK_STATUS[t.status]}</Chip>
        <Chip tone={DOCS_TONE[t.docsStatus]}>Documents: {DOCS_STATUS[t.docsStatus]}</Chip>
      </PageHeader>

      <div className="grid gap-5">
        <Card>
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[12rem_1fr]">
            {facts.filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-slate-600">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
            {folder && (
              <div className="contents">
                <dt className="text-slate-600">Folder</dt>
                <dd><a href={folder} target="_blank" rel="noreferrer" className="text-blue-700 underline">Open the Drive folder</a></dd>
              </div>
            )}
          </dl>
        </Card>

        {!filed && (
          <Card title="Progress">
            <ActionForm action={updateTask} submit="Save">
              <input type="hidden" name="id" value={t.id} />
              <div className={FORM_GRID}>
                <Select name="status" label="Status" options={EDITABLE_STATUS} defaultValue={t.status} />
                <Select name="docsStatus" label="Documents" options={DOCS_STATUS} defaultValue={t.docsStatus} hint="Complete = everything is in and verified. The task then becomes Ready to file." />
                <Input name="waitingOn" label="Waiting on" defaultValue={t.waitingOn ?? ""} hint="Directors, auditor, client accountant, …" />
                <Input name="owner" label="Handled by" defaultValue={t.owner ?? ""} />
                <Input name="docsFolderUrl" label="Folder link for this task" type="url" defaultValue={t.docsFolderUrl ?? ""} hint="Blank = the company's folder." />
                <Textarea name="notes" label="Notes" defaultValue={t.notes ?? ""} />
              </div>
            </ActionForm>
          </Card>
        )}

        <Card title={`Documents (${t.documents.length})`} sub="Record each file as it arrives, then verify it against the list above.">
          {t.documents.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <th>File</th>
                  <th>Received</th>
                  <th>From</th>
                  <th>Check</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {t.documents.map((d) => (
                  <tr key={d.id}>
                    <td className="font-medium">
                      {d.driveUrl ? <a href={d.driveUrl} target="_blank" rel="noreferrer" className="text-blue-700 underline">{d.fileName}</a> : d.fileName}
                    </td>
                    <td className="whitespace-nowrap">{fmt(d.receivedOn)}</td>
                    <td>{d.receivedFrom}</td>
                    <td>
                      {d.verifiedOn ? <Chip tone="green">Verified {fmt(d.verifiedOn)}</Chip> : d.rejectedNote ? <Chip tone="red">Sent back: {d.rejectedNote}</Chip> : <Chip tone="amber">Not checked</Chip>}
                    </td>
                    <td>
                      {!d.verifiedOn && !filed && (
                        <div className="flex flex-wrap items-start gap-3">
                          <ActionForm action={verifyDocument} submit="Verify" variant="secondary" className="[&>div]:mt-0">
                            <input type="hidden" name="id" value={d.id} />
                          </ActionForm>
                          <ActionForm action={verifyDocument} submit="Send back" variant="secondary" className="flex flex-wrap items-center gap-2 [&>div]:mt-0">
                            <input type="hidden" name="id" value={d.id} />
                            <input type="hidden" name="verdict" value="reject" />
                            <input name="note" aria-label={`What is wrong with ${d.fileName}`} placeholder="What is wrong" className={`${inputClass} w-48`} />
                          </ActionForm>
                        </div>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          {!filed && (
            <ActionForm action={addDocument} submit="Record document" reset className="mt-4">
              <input type="hidden" name="taskId" value={t.id} />
              <div className={FORM_GRID}>
                <Input name="fileName" label="File name" required />
                <Input name="driveUrl" label="Drive link" type="url" />
                <Input name="receivedOn" label="Received on" type="date" defaultValue={iso(now)} />
                <Input name="receivedFrom" label="Received from" />
              </div>
            </ActionForm>
          )}
        </Card>

        <Card title={filed ? "Filing" : "Record the filing"} sub={filed ? `Filed on ${fmt(t.filing?.filedOn)} by ${t.filing?.filedBy}. Fees ${inr(t.filing?.feesPaid)}, late fee ${inr(t.filing?.lateFee)}.` : "After filing on the portal, enter the SRN or acknowledgement number. This closes the task."}>
          <ActionForm action={recordFiling} submit={filed ? "Correct the filing record" : "Mark as filed"} confirm={filed ? undefined : `Mark ${t.rule.form} for ${t.company.name} as filed?`}>
            <input type="hidden" name="taskId" value={t.id} />
            <div className={FORM_GRID}>
              <Input name="srnOrAck" label="SRN or acknowledgement no." required defaultValue={t.filing?.srnOrAck} />
              <Input name="filedOn" label="Filed on" type="date" required defaultValue={iso(t.filing?.filedOn ?? now)} max={iso(now)} />
              <Input name="feesPaid" label="Fees paid (₹)" inputMode="decimal" defaultValue={t.filing?.feesPaid?.toString()} />
              <Input name="lateFee" label="Late fee (₹)" inputMode="decimal" defaultValue={t.filing?.lateFee?.toString()} />
              <Input name="challanUrl" label="Challan link" type="url" defaultValue={t.filing?.challanUrl ?? ""} />
              <Input name="ackUrl" label="Acknowledgement link" type="url" defaultValue={t.filing?.ackUrl ?? ""} />
            </div>
          </ActionForm>
        </Card>

        {t.mails.length > 0 && (
          <Card title={`Related mails (${t.mails.length})`} sub="Mail matters linked to this task.">
            <MailTable mails={t.mails} today={now} company={false} />
          </Card>
        )}

        <Card title="History">
          <ul className="space-y-3 text-sm">
            {t.logs.map((l) => (
              <li key={l.id}>
                <span className="text-slate-600">{fmtTime(l.at)} · {l.by}</span> · {l.action}
                {l.messageText && (
                  <details className="mt-1">
                    <summary className="cursor-pointer text-blue-700 underline">Message text{l.recipient ? ` (to ${l.recipient})` : ""}: copy for WhatsApp</summary>
                    <pre className="mt-2 rounded-md bg-slate-100 p-3 font-sans whitespace-pre-wrap">{l.messageText}</pre>
                  </details>
                )}
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </>
  );
}
