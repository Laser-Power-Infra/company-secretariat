// Papers: where each company secretary paper is kept. A list of places, not files. Filters live in the URL, like Mail matters.
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { mine, myCompanies } from "@/lib/access";
import { Chip, EmptyState, PageHeader, Pager, Table, btnClass, inputClass, pageArgs, pageOf } from "@/components/ui";
import { fmt } from "@/lib/dates";

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const NONE = "none";
const link = "whitespace-nowrap text-blue-700 underline";

export default async function PapersPage({ searchParams }: PageProps<"/papers">) {
  const user = await requireUser();
  const sp = await searchParams;
  const [company, kind, q] = [one(sp.company), one(sp.kind), one(sp.q).trim().slice(0, 200)];
  const page = pageOf(sp.page);
  // Every word must be somewhere in the file name or its place: "agm 2024" finds "AGM notice" in the folder "2024-25".
  const words = q.split(/\s+/).filter(Boolean).slice(0, 8);
  const has = (word: string) => ({ contains: word, mode: "insensitive" as const });
  const w = {
    ...(company && { companyId: company === NONE ? null : company }),
    ...(kind && { kind }),
    AND: [mine(user), ...words.map((word) => ({ OR: [{ fileName: has(word) }, { location: has(word) }] }))],
  };
  const [byCompany, kinds, companies, total, papers] = await Promise.all([
    prisma.paper.groupBy({ by: ["companyId"], where: mine(user), _count: { _all: true } }),
    prisma.paper.groupBy({ by: ["kind"], where: mine(user), orderBy: { kind: "asc" }, _count: { _all: true } }),
    prisma.company.findMany({ where: myCompanies(user), orderBy: { code: "asc" }, select: { id: true, name: true } }),
    prisma.paper.count({ where: w }),
    prisma.paper.findMany({ where: w, include: { company: { select: { id: true, name: true } } }, orderBy: [{ changedOn: { sort: "desc", nulls: "last" } }, { fileName: "asc" }, { id: "asc" }], ...pageArgs(page) }),
  ]);
  const count = (id: string | null) => byCompany.find((g) => g.companyId === id)?._count._all ?? 0;
  const n = (x: number) => x.toLocaleString("en-IN");
  const all = byCompany.reduce((sum, g) => sum + g._count._all, 0);
  const filters = { company, kind, q };

  return (
    <>
      <PageHeader title="Papers" sub="Where each company secretary paper is kept. Company and kind were read from file and folder names, so some can be wrong." />
      {!all ? (
        <EmptyState>No papers listed yet.</EmptyState>
      ) : (
        <>
          <form className="mb-4 flex flex-wrap items-end gap-3">
            <label className="text-sm font-medium text-slate-800">
              Company
              <select name="company" defaultValue={company} className={`mt-1 ${inputClass}`}>
                <option value="">All companies ({n(all)})</option>
                {companies.filter((c) => count(c.id)).map((c) => (
                  <option key={c.id} value={c.id}>{c.name} ({n(count(c.id))})</option>
                ))}
                {count(null) > 0 && <option value={NONE}>Company to confirm ({n(count(null))})</option>}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-800">
              Kind of paper
              <select name="kind" defaultValue={kind} className={`mt-1 ${inputClass}`}>
                <option value="">All kinds</option>
                {kinds.map((k) => (
                  <option key={k.kind} value={k.kind}>{k.kind} ({n(k._count._all)})</option>
                ))}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-800">
              Words in the name or folder
              <input name="q" defaultValue={q} placeholder="e.g. AGM 2024" className={`mt-1 ${inputClass}`} />
            </label>
            <button className={btnClass("secondary")}>Show</button>
            {Object.values(filters).some(Boolean) && <Link href="/papers" className="min-h-11 content-center text-sm text-blue-700 underline">Clear filters</Link>}
          </form>
          <p className="mb-2 text-sm text-slate-600">{n(total)} papers, newest first</p>
          {!papers.length ? (
            <EmptyState>No paper matches. Try fewer words, or clear the filters.</EmptyState>
          ) : (
            <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
              <Table>
                <thead>
                  <tr>
                    <th>Paper</th>
                    <th>Kind</th>
                    <th>Company</th>
                    <th>Date</th>
                    <th>Open</th>
                  </tr>
                </thead>
                <tbody>
                  {papers.map((p) => (
                    <tr key={p.id}>
                      <td className="max-w-xl min-w-64">
                        <span className="font-medium break-words">{p.fileName}</span>
                        <span className="mt-0.5 block text-xs wrap-anywhere text-slate-600">{p.source === "mail" ? `Mail: ${p.location}` : p.location}</span>
                      </td>
                      <td>{p.kind}</td>
                      <td>{p.company ? <Link href={`/companies/${p.company.id}`} className="hover:underline">{p.company.name}</Link> : <Chip tone="amber">{p.companyRaw}</Chip>}</td>
                      <td className="whitespace-nowrap">{fmt(p.changedOn)}</td>
                      <td>
                        {p.fileUrl || p.mailUrl ? (
                          <span className="flex gap-3">
                            {p.fileUrl && <a href={p.fileUrl} target="_blank" rel="noreferrer" className={link}>File</a>}
                            {p.mailUrl && <a href={p.mailUrl} target="_blank" rel="noreferrer" className={link}>Mail</a>}
                          </span>
                        ) : (
                          <span className="text-xs whitespace-nowrap text-slate-600">On office server</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </div>
          )}
          <Pager path="/papers" params={filters} page={page} total={total} />
        </>
      )}
    </>
  );
}
