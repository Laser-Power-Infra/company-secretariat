// The audit trail: every change, reminder and job run, newest first. Filter by company for Puja's working papers.
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { mine, myCompanies } from "@/lib/access";
import { EmptyState, PageHeader, Pager, Table, btnClass, inputClass, pageArgs, pageOf } from "@/components/ui";
import { fmtTime } from "@/lib/dates";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const show = (v: unknown) => (v == null ? "blank" : Array.isArray(v) ? v.join(", ") || "none" : String(v));

export default async function LogPage({ searchParams }: PageProps<"/log">) {
  const user = await requireUser();
  const sp = await searchParams;
  const [company, q] = [one(sp.company), one(sp.q).trim()];
  const page = pageOf(sp.page);
  const where = { AND: mine(user), ...(company && { companyId: company }), ...(q && { action: { contains: q, mode: "insensitive" as const } }) };
  const [companies, total, rows] = await Promise.all([
    prisma.company.findMany({ where: myCompanies(user), orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.log.count({ where }),
    prisma.log.findMany({ where, orderBy: [{ at: "desc" }, { id: "desc" }], ...pageArgs(page), include: { company: { select: { name: true } }, task: { select: { id: true, code: true } } } }),
  ]);
  return (
    <>
      <PageHeader title="Audit trail" sub="Nothing here can be edited or deleted." />
      <form className="mb-4 flex flex-wrap items-end gap-3">
        <label className="text-sm font-medium text-slate-800">
          Company
          <select name="company" defaultValue={company} className={`mt-1 ${inputClass}`}>
            <option value="">All</option>
            {companies.map((c) => (
              <option key={c.id} value={c.id}>{c.name}</option>
            ))}
          </select>
        </label>
        <label className="text-sm font-medium text-slate-800">
          Action contains
          <input name="q" defaultValue={q} placeholder="filed, reminder, status…" className={`mt-1 ${inputClass}`} />
        </label>
        <button className={btnClass("secondary")}>Show</button>
      </form>
      {!rows.length ? (
        <EmptyState>No entries.</EmptyState>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <Table>
            <thead>
              <tr>
                <th>When (IST)</th>
                <th>Company</th>
                <th>Task</th>
                <th>What happened</th>
                <th>By</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((l) => (
                <tr key={l.id}>
                  <td className="whitespace-nowrap">{fmtTime(l.at)}</td>
                  <td>{l.company?.name}</td>
                  <td className="font-mono text-xs">{l.task && <Link href={`/tasks/${l.task.id}`} className="text-blue-700 underline">{l.task.code}</Link>}</td>
                  <td>
                    {l.action}
                    {l.recipient && <span className="text-slate-600"> → {l.recipient}</span>}
                    {l.changes && typeof l.changes === "object" && (
                      <ul className="mt-1 text-xs text-slate-600">
                        {Object.entries(l.changes).map(([k, v]) => (
                          <li key={k}>{Array.isArray(v) && v.length === 2 ? `${k}: ${show(v[0])} → ${show(v[1])}` : `${k}: ${show(v)}`}</li>
                        ))}
                      </ul>
                    )}
                    {l.messageText && (
                      <details className="mt-1">
                        <summary className="cursor-pointer text-xs text-blue-700 underline">Message text</summary>
                        <pre className="mt-2 max-w-2xl rounded-md bg-slate-100 p-3 font-sans text-xs whitespace-pre-wrap">{l.messageText}</pre>
                      </details>
                    )}
                  </td>
                  <td className="text-slate-600">{l.by}</td>
                </tr>
              ))}
            </tbody>
          </Table>
        </div>
      )}
      <Pager path="/log" params={{ company, q }} page={page} total={total} />
    </>
  );
}
