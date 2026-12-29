// Dashboard: the five panels of Puja's sample, over live tasks, plus the mail matters that need action.
// The company and area filters apply to every panel (mail matters have no area, so only the company filter applies to them).
// Nothing is loaded whole: counts are counted by the database, and each table asks for one page (URL: cp, page, chp).
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { mine, myCompanies } from "@/lib/access";
import { BAR, Card, Chip, EmptyState, LinkButton, PageHeader, Pager, SEG, Table, btnClass, inputClass, pageArgs, pageOf, segItem, type Tone } from "@/components/ui";
import { DOCS_TONE, TASK_ROW, TaskTable } from "@/components/task-table";
import { MAIL_ROW, MAIL_URGENT, MailTable } from "@/components/mail-table";
import { mailWhere } from "@/lib/mail-matters";
import { CATEGORIES, COMPANY_TYPES, DOCS_STATUS, FLAGS } from "@/lib/constants";
import { addDays, day, fmt, fyOf, iso, today } from "@/lib/dates";
import { health, isOverdue, tone, where, type Health } from "@/lib/status";
import { Prisma, type CompanyType } from "@/generated/prisma/client";

const VIEWS = { overdue: "Overdue", next30: "Next 30 days", open: "All open", filed: "Filed" } as const;
type View = keyof typeof VIEWS;
const HEALTH_TONE: Record<Health, Tone> = { "At risk": "red", Watch: "amber", "On track": "green" };
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const DOCS = ["COMPLETE", "PARTIAL", "NOT_RECEIVED"] as const;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

/** One line of "Status by company", counted by the database. `next` is "YYYY-MM-DD|form". */
type CompanyRow = { id: string; name: string; type: CompanyType; flags: string[]; overdue: number; soon: number; open: number; mail: number; docs: number; complete: number; partial: number; next: string | null };

export default async function Dashboard({ searchParams }: PageProps<"/">) {
  const user = await requireUser();
  const sp = await searchParams;
  const now = today();
  const [company, area] = [one(sp.company), one(sp.area)];
  const view: View = one(sp.view) in VIEWS ? (one(sp.view) as View) : "overdue";
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(one(sp.m)) ? one(sp.m) : iso(now).slice(0, 7);
  const [cp, page, chp] = [pageOf(sp.cp), pageOf(sp.page), pageOf(sp.chp)];
  // What every link keeps. A link that changes a filter, the view or the month drops the page numbers, so it starts at page 1.
  const keep: Record<string, string> = { ...(company && { company }), ...(area && { area }), ...(sp.view && { view }), ...(sp.m && { m: month }) };
  const pages: Record<string, string> = { ...(cp > 1 && { cp: String(cp) }), ...(page > 1 && { page: String(page) }), ...(chp > 1 && { chp: String(chp) }) };
  const link = (over: Record<string, string>) => {
    const q = new URLSearchParams(Object.entries({ ...keep, ...over }).filter(([, v]) => v));
    return q.size ? `/?${q}` : "/";
  };

  const [y, m] = month.split("-").map(Number);
  const first = day(y, m, 1);
  const last = day(y, m, 31); // clamps to the month's last day
  const W = { AND: mine(user), company: { status: "ACTIVE" as const }, ...(company && { companyId: company }), ...(area && { rule: { category: area } }) };
  // "Filed" counts from the start of last financial year.
  const VIEW_WHERE = { overdue: where.overdue(now), next30: where.dueSoon(now), open: where.open, filed: { status: "FILED" as const, fy: { gte: fyOf(now) - 1 } } };
  const shownWhere = { ...W, ...VIEW_WHERE[view] };
  const chaseWhere = { ...W, ...where.docsMissing, dueDate: { lte: addDays(now, 30) } };
  const openSql = Prisma.sql`t.status NOT IN ('FILED', 'NOT_APPLICABLE')`;
  const [day0, day30] = [iso(now), iso(addDays(now, 30))]; // sent as text and cast, so the database's time zone cannot shift the day

  const mailW = { AND: mine(user), ...(company && { companyId: company }), ...mailWhere.open };

  const [companies, overdue, soon, missing, filed, shownTotal, shown, chaseTotal, chase, worst, rows, cal, forms, mailOpen, mailLate, mails] = await Promise.all([
    prisma.company.findMany({ where: { ...myCompanies(user), status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }), // the filter's options
    prisma.task.count({ where: { ...W, ...VIEW_WHERE.overdue } }),
    prisma.task.count({ where: { ...W, ...VIEW_WHERE.next30 } }),
    prisma.task.count({ where: { ...W, ...where.docsMissing } }),
    prisma.task.count({ where: { ...W, ...VIEW_WHERE.filed } }),
    prisma.task.count({ where: shownWhere }),
    prisma.task.findMany({ where: shownWhere, include: TASK_ROW, orderBy: [{ dueDate: view === "filed" ? "desc" : "asc" }, { code: "asc" }], ...pageArgs(page) }),
    prisma.task.count({ where: chaseWhere }),
    prisma.task.findMany({ where: chaseWhere, include: TASK_ROW, orderBy: [{ dueDate: "asc" }, { code: "asc" }], ...pageArgs(chp) }),
    prisma.task.groupBy({ by: ["companyId"], where: { ...W, ...VIEW_WHERE.overdue }, _count: { _all: true }, orderBy: { _count: { companyId: "desc" } }, take: 2 }),
    // Status by company: one page of companies, most overdue first, each with its counts. Raw SQL because the sort is on a count.
    prisma.$queryRaw<CompanyRow[]>`
      SELECT c.id, c.name, c.type::text AS type, c.flags,
        COUNT(t.id) FILTER (WHERE ${openSql} AND t."dueDate" < ${day0}::date)::int AS overdue,
        COUNT(t.id) FILTER (WHERE ${openSql} AND t."dueDate" BETWEEN ${day0}::date AND ${day30}::date)::int AS soon,
        COUNT(t.id) FILTER (WHERE ${openSql})::int AS open,
        (SELECT COUNT(*)::int FROM "MailMatter" mm WHERE mm."companyId" = c.id AND mm.status IN ('PENDING', 'IN_PROGRESS')) AS mail,
        COUNT(t.id) FILTER (WHERE ${openSql} AND t."docsStatus" <> 'COMPLETE')::int AS docs,
        COUNT(t.id) FILTER (WHERE ${openSql} AND t."docsStatus" = 'COMPLETE')::int AS complete,
        COUNT(t.id) FILTER (WHERE ${openSql} AND t."docsStatus" = 'PARTIAL')::int AS partial,
        (SELECT to_char(t."dueDate", 'YYYY-MM-DD') || '|' || r.form FROM "Task" t JOIN "Rule" r ON r.id = t."ruleId"
          WHERE t."companyId" = c.id AND ${openSql} AND t."dueDate" >= ${day0}::date ${area ? Prisma.sql`AND r.category = ${area}` : Prisma.empty}
          ORDER BY t."dueDate", t.code LIMIT 1) AS next
      FROM "Company" c
      LEFT JOIN (SELECT t.* FROM "Task" t ${area ? Prisma.sql`JOIN "Rule" r ON r.id = t."ruleId" AND r.category = ${area}` : Prisma.empty}) t ON t."companyId" = c.id
      WHERE c.status = 'ACTIVE' ${company ? Prisma.sql`AND c.id = ${company}` : Prisma.empty} ${user.companyIds ? Prisma.sql`AND c.id = ANY(${user.companyIds})` : Prisma.empty}
      GROUP BY c.id
      ORDER BY overdue DESC, soon DESC, c.name
      LIMIT ${pageArgs(cp).take} OFFSET ${pageArgs(cp).skip}`,
    // Calendar: the visible month only, already grouped by day, rule and status.
    prisma.task.groupBy({ by: ["dueDate", "ruleId", "status"], where: { ...W, status: { not: "NOT_APPLICABLE" }, dueDate: { gte: first, lte: last } }, _count: { _all: true }, _min: { companyId: true } }),
    prisma.rule.findMany({ select: { id: true, form: true } }),
    prisma.mailMatter.count({ where: mailW }),
    prisma.mailMatter.count({ where: { ...mailW, ...mailWhere.overdue(now) } }),
    prisma.mailMatter.findMany({ where: mailW, include: MAIL_ROW, orderBy: [...MAIL_URGENT], take: 5 }),
  ]);

  const mailCard = (
    <Card title={`Mail matters needing action (${mailOpen})`} sub="The 5 most urgent regulator mails. The company filter applies here; the area filter does not, because mail categories (CIBIL, CRIF, RBI) are not rule areas.">
      <MailTable mails={mails} today={now} empty="No mail matter needs action." />
      <LinkButton href={company ? `/mail?company=${company}` : "/mail"} variant="secondary" className="mt-3">See all mail matters</LinkButton>
    </Card>
  );

  // No company yet: there are no filings to show, but mail matters do not need one, so they are still listed.
  if (!companies.length)
    return (
      <>
        <PageHeader title="Client compliance dashboard" />
        <EmptyState>
          {user.companyIds ? "None of your companies is active yet. An admin chooses your companies in Settings." : <>No active company yet. <Link href="/companies" className="text-blue-700 underline">Add and activate a company</Link> to list its filings.</>}
        </EmptyState>
        <div className="mt-5">{mailCard}</div>
      </>
    );

  const nameOf = new Map(companies.map((c) => [c.id, c.name]));
  const formOf = new Map(forms.map((r) => [r.id, r.form]));
  const companyTotal = company ? (nameOf.has(company) ? 1 : 0) : companies.length;
  const docCounts = (r: CompanyRow) => ({ COMPLETE: r.complete, PARTIAL: r.partial, NOT_RECEIVED: r.open - r.complete - r.partial });
  const widest = Math.max(1, ...rows.map((r) => r.open));

  // --- Calendar: Monday first. Same form and same state on one day is one line: "GSTR-1 ×7".
  const gridStart = addDays(first, -((first.getUTCDay() + 6) % 7));
  const weeks = Math.ceil(((first.getUTCDay() + 6) % 7 + last.getUTCDate()) / 7);
  const byDay = new Map<string, Map<string, { tone: Tone; form: string; n: number; companyId: string | null }>>();
  for (const g of cal) {
    const [d, t, form] = [iso(g.dueDate), tone({ status: g.status, docsStatus: "", dueDate: g.dueDate }, now), formOf.get(g.ruleId) ?? ""];
    if (!byDay.has(d)) byDay.set(d, new Map());
    const lines = byDay.get(d)!;
    const key = `${t}|${form}`;
    if (!lines.has(key)) lines.set(key, { tone: t, form, n: 0, companyId: g._min.companyId });
    lines.get(key)!.n += g._count._all;
  }
  const shift = (n: number) => iso(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7);

  return (
    <>
      <PageHeader
        title="Client compliance dashboard"
        sub={
          <>
            <b>{overdue}</b> filings are overdue and <b>{soon}</b> fall due in the next 30 days.
            {worst.length > 0 && <> Most at risk: <b>{worst.map((r) => `${nameOf.get(r.companyId)} (${r._count._all} overdue)`).join(" and ")}</b>.</>}
          </>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {(
          [
            [overdue, "Overdue (past due, not filed)", "text-red-700", `${link({ view: "overdue" })}#filings`],
            [soon, "Due in the next 30 days", "text-amber-700", `${link({ view: "next30" })}#filings`],
            [missing, "Open tasks still missing documents", "text-slate-900", "#documents"],
            [filed, "Filed since last financial year began", "text-green-700", `${link({ view: "filed" })}#filings`],
            [mailOpen, `Mail matters needing action (${mailLate} overdue)`, mailLate ? "text-red-700" : "text-slate-900", company ? `/mail?company=${company}` : "/mail"],
          ] as const
        ).map(([n, label, ink, href]) => (
          <Link key={label} href={href} className="rounded-lg border border-slate-200 bg-white p-4 shadow-sm hover:border-blue-600 focus-visible:outline-2 focus-visible:outline-blue-700">
            <div className={`text-3xl leading-10 font-bold tabular-nums md:text-4xl ${ink}`}>{n}</div>
            <div className="text-xs font-medium text-slate-600">{label}</div>
          </Link>
        ))}
      </div>

      <form className="my-4 flex flex-wrap items-end gap-3">
        {sp.view && <input type="hidden" name="view" value={view} />}
        {sp.m && <input type="hidden" name="m" value={month} />}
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
        {(company || area) && <Link href={link({ company: "", area: "" })} className="min-h-11 content-center text-sm text-blue-700 underline">Clear filters</Link>}
      </form>

      <div className="grid gap-5">
        <Card title="Status by company" sub="Most overdue first. Click a company to filter the rest of the page.">
          <Table>
            <thead>
              <tr>
                <th>Status</th>
                <th>Company</th>
                <th>Type</th>
                <th>Business</th>
                <th className="text-right">Overdue</th>
                <th className="text-right">Due 30d</th>
                <th className="text-right">Open</th>
                <th className="text-right">Mail open</th>
                <th>Next due</th>
                <th className="text-right">Docs pending</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td><Chip tone={HEALTH_TONE[health(r.overdue, r.docs)]}>{health(r.overdue, r.docs)}</Chip></td>
                  <td className="font-medium"><Link href={link({ company: r.id })} className="text-blue-700 underline">{r.name}</Link></td>
                  <td className="whitespace-nowrap">{COMPANY_TYPES[r.type]}{r.flags.includes("SMALL") ? " (small)" : ""}</td>
                  <td className="text-slate-600">{r.flags.filter((f) => ["MANUFACTURING", "NBFC", "REAL_ESTATE", "FOOD", "PHARMA", "EXPORT", "FOREIGN_INV"].includes(f)).map((f) => FLAGS[f as keyof typeof FLAGS]).join(", ")}</td>
                  <td className={`text-right tabular-nums ${r.overdue ? "font-medium text-red-700" : ""}`}>{r.overdue}</td>
                  <td className="text-right tabular-nums">{r.soon}</td>
                  <td className="text-right tabular-nums">{r.open}</td>
                  <td className="text-right tabular-nums">{r.mail ? <Link href={`/mail?company=${r.id}`} className="text-blue-700 underline">{r.mail}</Link> : 0}</td>
                  <td className="whitespace-nowrap">{r.next ? `${fmt(new Date(r.next.slice(0, 10)))} · ${r.next.slice(11)}` : "–"}</td>
                  <td className="text-right tabular-nums">{r.docs}</td>
                </tr>
              ))}
            </tbody>
          </Table>
          <Pager path="/" params={{ ...keep, ...pages }} name="cp" page={cp} total={companyTotal} />
        </Card>

        <Card
          title={
            <span className="flex flex-wrap items-center justify-between gap-3">
              Due-date calendar, {MONTHS[m - 1]} {y}
              <span className="flex gap-2 text-sm font-normal">
                <LinkButton variant="secondary" href={`${link({ m: shift(-1) })}#calendar`} className="md:min-h-9">‹ Prev</LinkButton>
                <LinkButton variant="secondary" href={`${link({ m: "" })}#calendar`} className="md:min-h-9">This month</LinkButton>
                <LinkButton variant="secondary" href={`${link({ m: shift(1) })}#calendar`} className="md:min-h-9">Next ›</LinkButton>
              </span>
            </span>
          }
        >
          <p id="calendar" className="mb-2 flex flex-wrap gap-4 text-xs text-slate-600">
            {(["red", "amber", "grey", "green"] as const).map((t, i) => (
              <span key={t} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-full ${BAR[t]}`} />{["Overdue", "Due in 30 days", "Later", "Filed"][i]}</span>
            ))}
          </p>
          <div className="overflow-x-auto">
            <div className="grid min-w-[44rem] grid-cols-7 gap-1 text-xs">
              {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
                <div key={d} className="px-1 text-center font-medium text-slate-600">{d}</div>
              ))}
              {Array.from({ length: weeks * 7 }, (_, i) => {
                const d = addDays(gridStart, i);
                const inMonth = d.getUTCMonth() === m - 1;
                const lines = inMonth ? [...(byDay.get(iso(d)) ?? [])] : [];
                return (
                  <div key={i} className={`min-h-20 rounded border p-1 ${iso(d) === iso(now) ? "border-blue-700 ring-1 ring-blue-700" : "border-slate-200"} ${inMonth ? "bg-white" : "bg-slate-50 text-slate-400"}`}>
                    {lines.length ? <Link href={`/tasks?due=${iso(d)}`} className="font-semibold text-blue-700 underline" aria-label={`${fmt(d)}: ${lines.length} kinds of filing due`}>{d.getUTCDate()}</Link> : <span className="font-semibold">{d.getUTCDate()}</span>}
                    {lines.slice(0, 4).map(([key, l]) => (
                      <div key={key} className="mt-0.5 flex items-center gap-1 truncate">
                        <span className={`h-3 w-1 shrink-0 rounded ${BAR[l.tone]}`} />
                        <span className="truncate">{l.form}{l.n > 1 ? ` ×${l.n}` : ` · ${(nameOf.get(l.companyId ?? "") ?? "").replace(/ (Pvt|Private|Ltd|Limited|LLP).*$/i, "")}`}</span>
                      </div>
                    ))}
                    {lines.length > 4 && <div className="mt-0.5 text-slate-600">+{lines.length - 4} more</div>}
                  </div>
                );
              })}
            </div>
          </div>
        </Card>

        <Card title="Overdue and upcoming filings">
          <nav id="filings" aria-label="View" className={`${SEG} mb-3`}>
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <Link key={v} href={`${link({ view: v })}#filings`} aria-current={v === view ? "page" : undefined} className={segItem(v === view)}>{VIEWS[v]}</Link>
            ))}
            <span className="px-2 text-sm text-slate-600">{shownTotal} in this view</span>
          </nav>
          <TaskTable tasks={shown} today={now} empty={view === "overdue" ? "Nothing is overdue." : "Nothing in this view."} />
          <Pager path="/" params={{ ...keep, ...pages }} hash="#filings" page={page} total={shownTotal} />
        </Card>

        {mailCard}

        <Card title="Document status of open tasks" sub="Each bar is one company's open tasks, split by whether the documents for them have come in. Same companies as the table at the top.">
          <p id="documents" className="mb-2 flex flex-wrap gap-4 text-xs text-slate-600">
            {DOCS.map((s) => (
              <span key={s} className="flex items-center gap-1.5"><span className={`size-2.5 rounded-full ${BAR[DOCS_TONE[s]]}`} />{DOCS_STATUS[s]}</span>
            ))}
          </p>
          <div className="grid gap-1.5">
            {rows.filter((r) => r.open).map((r) => {
              const n = docCounts(r);
              return (
                <div key={r.id} className="grid grid-cols-[minmax(6rem,12rem)_1fr_2rem] items-center gap-2 text-xs">
                  <span className="truncate text-right">{r.name}</span>
                  <span className="flex h-5 overflow-hidden rounded" style={{ width: `${(r.open / widest) * 100}%` }} role="img" aria-label={DOCS.map((s) => `${n[s]} ${DOCS_STATUS[s].toLowerCase()}`).join(", ")}>
                    {DOCS.map((s) => (
                      <span key={s} className={BAR[DOCS_TONE[s]]} style={{ flexGrow: n[s] }} />
                    ))}
                  </span>
                  <span className="tabular-nums">{r.open}</span>
                </div>
              );
            })}
          </div>

          <h3 className="mt-6 text-sm font-semibold">Document chase list</h3>
          <p className="mb-2 text-sm text-slate-600">Open tasks due in the next 30 days, or overdue, whose documents are not complete.</p>
          {!chaseTotal ? (
            <EmptyState>Nothing to chase.</EmptyState>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Due</th>
                  <th>Company</th>
                  <th>Form</th>
                  <th>Received</th>
                  <th>Documents needed</th>
                  <th>Ask</th>
                </tr>
              </thead>
              <tbody>
                {chase.map((t) => (
                  <tr key={t.id}>
                    <td className={`whitespace-nowrap ${isOverdue(t, now) ? "font-medium text-red-700" : "text-amber-700"}`}>{fmt(t.dueDate)}</td>
                    <td>{t.company.name}</td>
                    <td className="font-medium whitespace-nowrap"><Link href={`/tasks/${t.id}`} className="text-blue-700 underline">{t.rule.form}</Link></td>
                    <td><Chip tone={DOCS_TONE[t.docsStatus]}>{DOCS_STATUS[t.docsStatus]}</Chip></td>
                    <td>{t.rule.inputsNeeded}</td>
                    <td className="whitespace-nowrap">{t.waitingOn ?? t.rule.inputOwner}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <Pager path="/" params={{ ...keep, ...pages }} name="chp" hash="#documents" page={chp} total={chaseTotal} />
        </Card>
      </div>
    </>
  );
}
