// Mail matters: the CS mails n8n's mail tracker found, worked here. Filters and the view live in the URL, like Tasks.
import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { mine, myCompanies } from "@/lib/access";
import { Banner, EmptyState, PageHeader, Pager, SEG, btnClass, inputClass, pageArgs, pageOf, segItem } from "@/components/ui";
import { MAIL_ROW, MAIL_URGENT, MailTable } from "@/components/mail-table";
import { MAIL_PRIORITY } from "@/lib/constants";
import { daysBetween, fmtTime, today } from "@/lib/dates";
import { mailWhere } from "@/lib/mail-matters";
import type { MailPriority } from "@/generated/prisma/enums";

const VIEWS = { action: "Needs action", overdue: "Overdue", info: "Info only", done: "Done", unmapped: "Unmapped", all: "All" } as const;
type View = keyof typeof VIEWS;
const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function MailPage({ searchParams }: PageProps<"/mail">) {
  const user = await requireUser();
  const sp = await searchParams;
  const [company, mailbox, category, q] = [one(sp.company), one(sp.mailbox), one(sp.category), one(sp.q).trim()];
  const priority = one(sp.priority) in MAIL_PRIORITY ? (one(sp.priority) as MailPriority) : "";
  const view: View = one(sp.view) in VIEWS ? (one(sp.view) as View) : "action";
  const now = today();
  const page = pageOf(sp.page);
  const urgent = view === "action" || view === "overdue";

  const VIEW_WHERE = {
    action: mailWhere.open,
    overdue: mailWhere.overdue(now),
    info: { status: "INFO_ONLY" as const },
    done: { status: "DONE" as const },
    // Still to be matched to a company. A repeat follows its original, so it is not listed twice.
    unmapped: { companyId: null, status: { notIn: ["DUPLICATE" as const, "NOT_RELEVANT" as const] } },
    all: {},
  };
  const w = {
    AND: mine(user),
    ...(company && { companyId: company }),
    ...(mailbox && { mailbox }),
    ...(category && { category }),
    ...(priority && { priority }),
    ...(q && { subject: { contains: q, mode: "insensitive" as const } }),
    ...VIEW_WHERE[view],
  };
  const [companies, mailboxes, categories, newest, total, mails] = await Promise.all([
    prisma.company.findMany({ where: { ...myCompanies(user), status: { not: "DRAFT" } }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.mailMatter.groupBy({ by: ["mailbox"], where: mine(user), orderBy: { mailbox: "asc" } }),
    prisma.mailMatter.groupBy({ by: ["category"], where: mine(user), orderBy: { category: "asc" } }),
    prisma.mailMatter.aggregate({ _max: { receivedAt: true } }),
    prisma.mailMatter.count({ where: w }),
    prisma.mailMatter.findMany({ where: w, include: MAIL_ROW, orderBy: urgent ? [...MAIL_URGENT] : { receivedAt: "desc" }, ...pageArgs(page) }),
  ]);
  const repeats = new Map(
    (await prisma.mailMatter.groupBy({ by: ["duplicateOfId"], where: { status: "DUPLICATE", AND: mine(user), duplicateOfId: { in: mails.map((m) => m.id) } }, _count: { _all: true } })).map((g) => [g.duplicateOfId!, g._count._all]),
  );

  const filters = { company, mailbox, category, priority, q };
  const href = (v: View) => `/mail?${new URLSearchParams(Object.entries({ ...filters, view: v }).filter(([, x]) => x))}`;
  const last = newest._max.receivedAt;
  const quiet = last ? daysBetween(today(last), now) : 0;
  const select = (name: string, label: string, value: string, all: string, options: [string, string][]) => (
    <label className="text-sm font-medium text-slate-800">
      {label}
      <select name={name} defaultValue={value} className={`mt-1 ${inputClass}`}>
        <option value="">{all}</option>
        {options.map(([v, text]) => (
          <option key={v} value={v}>{text}</option>
        ))}
      </select>
    </label>
  );

  return (
    <>
      <PageHeader title="Mail matters" sub={last ? `Regulator mails that need the company secretary. Newest mail received ${fmtTime(last)} IST.` : "Regulator mails that need the company secretary."} />
      {quiet >= 3 && <Banner>No mail has arrived for {quiet} days. Check that the n8n mail tracker is still running.</Banner>}
      {!last ? (
        <EmptyState>No mail has come in yet. Mails appear here once the n8n mail tracker posts them to this app.</EmptyState>
      ) : (
        <>
          <form className="mb-4 flex flex-wrap items-end gap-3">
            <input type="hidden" name="view" value={view} />
            {select("company", "Company", company, "All companies", companies.map((c) => [c.id, c.name]))}
            {select("mailbox", "Mailbox", mailbox, "All mailboxes", mailboxes.map((m) => [m.mailbox, m.mailbox]))}
            {select("category", "Category", category, "All categories", categories.filter((c) => c.category).map((c) => [c.category, c.category]))}
            {select("priority", "Priority", priority, "Any priority", Object.entries(MAIL_PRIORITY))}
            <label className="text-sm font-medium text-slate-800">
              Subject contains
              <input name="q" defaultValue={q} className={`mt-1 ${inputClass}`} />
            </label>
            <button className={btnClass("secondary")}>Show</button>
            {Object.values(filters).some(Boolean) && <Link href={`/mail?view=${view}`} className="min-h-11 content-center text-sm text-blue-700 underline">Clear filters</Link>}
          </form>
          <nav aria-label="View" className={`${SEG} mb-3`}>
            {(Object.keys(VIEWS) as View[]).map((v) => (
              <Link key={v} href={href(v)} aria-current={v === view ? "page" : undefined} className={segItem(v === view)}>{VIEWS[v]}</Link>
            ))}
          </nav>
          <p className="mb-2 text-sm text-slate-600">
            {total} in this view{view === "unmapped" && total > 0 ? ". Open a mail and pick its company; an admin can tick “Remember this name” to map the rest with the same name." : ""}
          </p>
          <div className="rounded-lg border border-slate-200 bg-white shadow-sm">
            <MailTable mails={mails} today={now} repeats={repeats} empty="Nothing in this view." />
          </div>
          <Pager path="/mail" params={{ ...filters, view }} page={page} total={total} />
        </>
      )}
    </>
  );
}
