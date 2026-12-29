import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { myCompanies } from "@/lib/access";
import { Chip, EmptyState, LinkButton, PageHeader, Pager, Table, pageArgs, pageOf, type Tone } from "@/components/ui";
import { COMPANY_TYPES, FLAGS } from "@/lib/constants";
import { today } from "@/lib/dates";
import { where } from "@/lib/status";

const STATUS_TONE: Record<string, Tone> = { DRAFT: "amber", ACTIVE: "green", INACTIVE: "grey" };

export default async function CompaniesPage({ searchParams }: PageProps<"/companies">) {
  const user = await requireUser();
  const now = today();
  const page = pageOf((await searchParams).page);
  const [total, companies] = await Promise.all([prisma.company.count({ where: myCompanies(user) }), prisma.company.findMany({ where: myCompanies(user), orderBy: { code: "asc" }, ...pageArgs(page) })]);
  // Task counts for this page of companies only, counted by the database.
  const onPage = { companyId: { in: companies.map((c) => c.id) } };
  const [openBy, overdueBy] = await Promise.all([
    prisma.task.groupBy({ by: ["companyId"], where: { ...onPage, ...where.open }, _count: { _all: true } }),
    prisma.task.groupBy({ by: ["companyId"], where: { ...onPage, ...where.overdue(now) }, _count: { _all: true } }),
  ]);
  const n = (rows: typeof openBy, id: string) => rows.find((r) => r.companyId === id)?._count._all ?? 0;
  return (
    <>
      <PageHeader title="Companies" sub="Onboard a company once. Its type and what applies to it decide every filing the engine lists.">
        {!user.companyIds && <LinkButton href="/companies/new">New company</LinkButton>}
      </PageHeader>
      {!total ? (
        <EmptyState>{user.companyIds ? "No company has been given to you yet. Ask an admin to choose your companies in Settings." : "No companies yet. Add the first one with “New company”."}</EmptyState>
      ) : (
        <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
          <Table>
            <thead>
              <tr>
                <th>ID</th>
                <th>Company</th>
                <th>Type</th>
                <th>Applies</th>
                <th>Status</th>
                <th className="text-right">Open tasks</th>
                <th className="text-right">Overdue</th>
              </tr>
            </thead>
            <tbody>
              {companies.map((c) => {
                const overdue = n(overdueBy, c.id);
                return (
                  <tr key={c.id}>
                    <td className="font-mono text-xs">{c.code}</td>
                    <td className="font-medium">
                      <Link href={`/companies/${c.id}`} className="text-blue-700 underline">{c.name}</Link>
                    </td>
                    <td className="whitespace-nowrap">{COMPANY_TYPES[c.type]}</td>
                    <td className="text-slate-600">{c.flags.map((f) => FLAGS[f as keyof typeof FLAGS] ?? f).join(", ")}</td>
                    <td>
                      <Chip tone={STATUS_TONE[c.status]}>{c.status[0] + c.status.slice(1).toLowerCase()}</Chip>
                    </td>
                    <td className="text-right tabular-nums">{n(openBy, c.id)}</td>
                    <td className={`text-right tabular-nums ${overdue ? "font-medium text-red-700" : ""}`}>{overdue}</td>
                  </tr>
                );
              })}
            </tbody>
          </Table>
        </div>
      )}
      <Pager path="/companies" page={page} total={total} />
    </>
  );
}
