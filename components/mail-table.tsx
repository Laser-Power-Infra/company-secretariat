// The mail-matter list as it appears on the Mail matters page, the dashboard, a company's page and a task's page.
import Link from "next/link";
import { ActionForm } from "@/components/action-form";
import { Chip, EmptyState, Table, type Tone } from "@/components/ui";
import { setMailStatus } from "@/actions/mail";
import { daysBetween, fmt, fmtTime, today as dayOf } from "@/lib/dates";
import { lateOnArrival, mailOpen, mailOverdue } from "@/lib/mail-matters";
import { MAIL_PRIORITY, MAIL_STATUS } from "@/lib/constants";
import type { MailPriority, MailStatus } from "@/generated/prisma/enums";

export const MAIL_STATUS_TONE: Record<MailStatus, Tone> = { PENDING: "amber", IN_PROGRESS: "blue", DONE: "green", INFO_ONLY: "grey", NOT_RELEVANT: "grey", DUPLICATE: "grey" };
export const PRIORITY_TONE: Record<MailPriority, Tone> = { HIGH: "red", MEDIUM: "amber", LOW: "grey" };

export type MailRow = {
  id: string;
  receivedAt: Date;
  subject: string;
  actionRequired: string;
  dueDate: Date | null;
  priority: MailPriority;
  status: MailStatus;
  gmailLink: string;
  companyRaw: string;
  company: { id: string; name: string } | null;
};

/** What every mail list needs from the database. */
export const MAIL_ROW = { company: { select: { id: true, name: true } } } as const;
/** Most urgent first: by due date (so overdue leads), then the undated ones, oldest mail first. */
export const MAIL_URGENT = [{ dueDate: { sort: "asc", nulls: "last" } }, { receivedAt: "asc" }] as const;

/** The due-date cell: a deadline only while the item is open; on anything else it is just a date the mail mentions. */
export function MailDue({ mail: m, today }: { mail: Pick<MailRow, "dueDate" | "status" | "receivedAt">; today: Date }) {
  if (!mailOpen(m)) return m.dueDate ? <span className="text-slate-600">{fmt(m.dueDate)}{m.status === "INFO_ONLY" && <span className="block text-xs">Date mentioned</span>}</span> : null;
  if (!m.dueDate) return <span className={daysBetween(dayOf(m.receivedAt), today) > 7 ? "font-medium text-amber-700" : "text-slate-600"}>No date given</span>;
  return (
    <>
      <span className={mailOverdue(m, today) ? "font-medium text-red-700" : undefined}>{fmt(m.dueDate)}</span>
      {lateOnArrival(m) && <span className="mt-0.5 block"><Chip tone="red">Late on arrival</Chip></span>}
    </>
  );
}

export function MailTable({ mails, today, company = true, repeats, empty = "No mail matters here." }: { mails: MailRow[]; today: Date; company?: boolean; repeats?: Map<string, number>; empty?: string }) {
  if (!mails.length) return <EmptyState>{empty}</EmptyState>;
  return (
    <Table>
      <thead>
        <tr>
          <th>Received</th>
          {company && <th>Company</th>}
          <th>Mail and action needed</th>
          <th>Due</th>
          <th>Priority</th>
          <th>Status</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {mails.map((m) => {
          const late = mailOverdue(m, today);
          const n = repeats?.get(m.id) ?? 0;
          return (
            <tr key={m.id}>
              <td className="whitespace-nowrap text-slate-600">{fmtTime(m.receivedAt)}</td>
              {company && (
                <td>
                  {m.company ? <Link href={`/companies/${m.company.id}`} className="hover:underline">{m.company.name}</Link> : <>{m.companyRaw || "No company named"} <Chip tone="amber">Unmapped</Chip></>}
                </td>
              )}
              <td className="max-w-xl">
                <Link href={`/mail/${m.id}`} className="font-medium text-blue-700 underline">{m.subject}</Link>
                {m.actionRequired && <span className="mt-0.5 block text-slate-600">{m.actionRequired}</span>}
                {n > 0 && <span className="mt-0.5 block text-xs text-slate-600">{n} repeat{n > 1 ? "s" : ""} of this notice</span>}
              </td>
              <td className="whitespace-nowrap"><MailDue mail={m} today={today} /></td>
              <td><Chip tone={PRIORITY_TONE[m.priority]}>{MAIL_PRIORITY[m.priority]}</Chip></td>
              <td><Chip tone={late ? "red" : MAIL_STATUS_TONE[m.status]}>{late ? `Overdue · ${MAIL_STATUS[m.status]}` : MAIL_STATUS[m.status]}</Chip></td>
              <td>
                <div className="flex flex-wrap items-center gap-3">
                  {mailOpen(m) && (
                    <ActionForm action={setMailStatus} submit="Done" variant="secondary" className="[&>div]:mt-0">
                      <input type="hidden" name="id" value={m.id} />
                      <input type="hidden" name="status" value="DONE" />
                    </ActionForm>
                  )}
                  {m.gmailLink && <a href={m.gmailLink} target="_blank" rel="noreferrer" className="text-sm whitespace-nowrap text-blue-700 underline">Open in Gmail</a>}
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}
