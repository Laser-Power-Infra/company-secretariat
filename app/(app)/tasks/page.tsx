import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { mine, myCompanies } from "@/lib/access";
import { PageHeader, Pager, SEG, btnClass, inputClass, pageArgs, pageOf, segItem } from "@/components/ui";
import { TASK_ROW, TaskTable } from "@/components/task-table";
import { CATEGORIES } from "@/lib/constants";
import { fmt, today } from "@/lib/dates";
import { where } from "@/lib/status";

const VIEWS = { overdue: "Overdue", next30: "Next 30 days", open: "All open", filed: "Filed", na: "Not applicable" } as const;
type View = keyof typeof VIEWS;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function TasksPage({ searchParams }: PageProps<"/tasks">) {
  const user = await requireUser();
  const sp = await searchParams;
  const [company, area, due] = [one(sp.company), one(sp.area), one(sp.due)];
  const view: View = one(sp.view) in VIEWS ? (one(sp.view) as View) : "open";
  const now = today();
  const dueDate = /^\d{4}-\d{2}-\d{2}$/.test(due) ? new Date(due) : null;

  const page = pageOf(sp.page);
  const closed = !dueDate && (view === "filed" || view === "na");
  const w = {
    AND: mine(user),
    ...(company && { companyId: company }),
    ...(area && { rule: { category: area } }),
    ...(dueDate ? { dueDate } : view === "overdue" ? where.overdue(now) : view === "next30" ? where.dueSoon(now) : view === "open" ? where.open : { status: view === "filed" ? ("FILED" as const) : ("NOT_APPLICABLE" as const) }),
  };
  const [companies, total, tasks] = await Promise.all([
    prisma.company.findMany({ where: { ...myCompanies(user), status: { not: "DRAFT" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.task.count({ where: w }),
    // Closed tasks newest first; everything else in the order it falls due.
    prisma.task.findMany({ where: w, include: TASK_ROW, orderBy: [{ dueDate: closed ? "desc" : "asc" }, { code: "asc" }], ...pageArgs(page) }),
  ]);
  const href = (v: View) => `/tasks?${new URLSearchParams({ ...(company && { company }), ...(area && { area }), view: v })}`;

  return (
    <>
      <PageHeader title="Tasks" sub={dueDate ? `Everything due on ${fmt(dueDate)}` : "One row per filing, per company, per period."} />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <input type="hidden" name="view" value={view} />
        <label className="text-sm font-medium text-slate-800">
          Company
          <select name="company" defaultValue={company} className={`mt-1 ${inputClass}`}>
            <option value="">All companies</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-800">
          Area
          <select name="area" defaultValue={area} className={`mt-1 ${inputClass}`}>
            <option value="">All areas</option>
            {Object.entries(CATEGORIES).map(([k, v]) => (
              <option key={k} value={k}>{v}</option>
            ))}
          </select>
        </label>
        <button className={btnClass("secondary")}>Show</button>
      </form>
      {dueDate ? (
        <Link href={href(view)} className="mb-3 inline-block text-sm text-blue-700 underline">Clear the date and show the full list</Link>
      ) : (
        <nav aria-label="View" className={`${SEG} mb-3`}>
          {(Object.keys(VIEWS) as View[]).map((v) => (
            <Link key={v} href={href(v)} aria-current={v === view ? "page" : undefined} className={segItem(v === view)}>{VIEWS[v]}</Link>
          ))}
        </nav>
      )}
      <p className="mb-2 text-sm text-slate-600">{total} in this view</p>
      <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
        <TaskTable tasks={tasks} today={now} empty="Nothing in this view." />
      </div>
      <Pager path="/tasks" params={{ company, area, view: dueDate ? "" : view, due: dueDate ? due : "" }} page={page} total={total} />
    </>
  );
}
