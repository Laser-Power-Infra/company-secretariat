// The task list as it appears on the dashboard, the Tasks page and a company's page.
import Link from "next/link";
import { Chip, EmptyState, Table, type Tone } from "@/components/ui";
import { daysBetween, fmt } from "@/lib/dates";
import { isOverdue } from "@/lib/status";
import { DOCS_STATUS, TASK_STATUS } from "@/lib/constants";
import type { DocsStatus, TaskStatus } from "@/generated/prisma/enums";

export const STATUS_TONE: Record<TaskStatus, Tone> = { NOT_STARTED: "grey", IN_PROGRESS: "blue", WAITING_ON_CLIENT: "amber", READY_TO_FILE: "blue", FILED: "green", NOT_APPLICABLE: "grey" };
export const DOCS_TONE: Record<DocsStatus, Tone> = { NOT_RECEIVED: "red", PARTIAL: "amber", COMPLETE: "green" };

export type TaskRow = {
  id: string;
  dueDate: Date;
  status: TaskStatus;
  docsStatus: DocsStatus;
  periodLabel: string;
  subjectKey: string;
  waitingOn: string | null;
  rule: { form: string; title: string };
  company: { id: string; name: string };
};

export function TaskTable({ tasks, today, company = true, empty = "No tasks here." }: { tasks: TaskRow[]; today: Date; company?: boolean; empty?: string }) {
  if (!tasks.length) return <EmptyState>{empty}</EmptyState>;
  return (
    <Table>
      <thead>
        <tr>
          <th>Due</th>
          <th className="text-right">Days</th>
          {company && <th>Company</th>}
          <th>Form</th>
          <th>Compliance</th>
          <th>Period</th>
          <th>Status</th>
          <th>Documents</th>
          <th>Waiting on</th>
        </tr>
      </thead>
      <tbody>
        {tasks.map((t) => {
          const late = isOverdue(t, today);
          const days = daysBetween(today, t.dueDate);
          return (
            <tr key={t.id}>
              <td className={`whitespace-nowrap ${late ? "font-medium text-red-700" : ""}`}>{fmt(t.dueDate)}</td>
              <td className={`text-right tabular-nums ${late ? "font-medium text-red-700" : "text-slate-600"}`}>{t.status === "FILED" || t.status === "NOT_APPLICABLE" ? "" : days}</td>
              {company && (
                <td>
                  <Link href={`/companies/${t.company.id}`} className="hover:underline">{t.company.name}</Link>
                </td>
              )}
              <td className="font-medium whitespace-nowrap">
                <Link href={`/tasks/${t.id}`} className="text-blue-700 underline">{t.rule.form}</Link>
              </td>
              <td>
                {t.rule.title}
                {t.subjectKey && <span className="text-slate-600"> · {t.subjectKey}</span>}
              </td>
              <td className="whitespace-nowrap">{t.periodLabel}</td>
              <td>
                <Chip tone={late ? "red" : STATUS_TONE[t.status]}>{late ? `Overdue · ${TASK_STATUS[t.status]}` : TASK_STATUS[t.status]}</Chip>
              </td>
              <td>{t.status !== "NOT_APPLICABLE" && <Chip tone={DOCS_TONE[t.docsStatus]}>{DOCS_STATUS[t.docsStatus]}</Chip>}</td>
              <td>{t.waitingOn}</td>
            </tr>
          );
        })}
      </tbody>
    </Table>
  );
}

/** What every task list needs from the database. */
export const TASK_ROW = { rule: { select: { form: true, title: true, category: true, inputsNeeded: true, inputOwner: true } }, company: { select: { id: true, name: true, type: true, flags: true } } } as const;
