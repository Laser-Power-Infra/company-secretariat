import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { mine, myCompanies } from "@/lib/access";
import { ActionForm } from "@/components/action-form";
import { Card, EmptyState, FORM_GRID, Input, PageHeader, Pager, Select, Table, Textarea, pageArgs, pageOf } from "@/components/ui";
import { reportEvent } from "@/actions/tasks";
import { EVENT_TYPES } from "@/lib/constants";
import { fmt, iso, today } from "@/lib/dates";

export default async function EventsPage({ searchParams }: PageProps<"/events">) {
  const user = await requireUser();
  const page = pageOf((await searchParams).page);
  const [companies, total, events] = await Promise.all([
    prisma.company.findMany({ where: { ...myCompanies(user), status: "ACTIVE" }, orderBy: { name: "asc" }, select: { id: true, name: true } }),
    prisma.event.count({ where: mine(user) }),
    prisma.event.findMany({ where: mine(user), orderBy: [{ eventDate: "desc" }, { id: "desc" }], ...pageArgs(page), include: { company: { select: { name: true } }, tasks: { select: { id: true, rule: { select: { form: true } } } } } }),
  ]);
  const now = iso(today());
  return (
    <>
      <PageHeader title="Events" sub="A director change, an allotment, a new charge: record it here and its filing is listed with the due date." />
      <div className="grid gap-5">
        <Card title="Report an event">
          {!companies.length ? (
            <EmptyState>Activate a company first.</EmptyState>
          ) : (
            <ActionForm action={reportEvent} submit="Save event and list its filings" reset>
              <div className={FORM_GRID}>
                <Select name="companyId" label="Company" required options={Object.fromEntries(companies.map((c) => [c.id, c.name]))} empty="Choose…" />
                <Select name="eventType" label="What happened" required options={EVENT_TYPES} empty="Choose…" />
                <Input name="eventDate" label="Date it happened" type="date" required defaultValue={now} max={now} hint="The due date is counted from this day." />
                <Textarea name="details" label="Details" placeholder="Who, what, resolution date…" />
              </div>
            </ActionForm>
          )}
        </Card>
        <Card title="Reported events">
          {!total ? (
            <EmptyState>No events reported yet.</EmptyState>
          ) : (
            <Table>
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Company</th>
                  <th>Event</th>
                  <th>Details</th>
                  <th>Filings</th>
                  <th>Reported by</th>
                </tr>
              </thead>
              <tbody>
                {events.map((e) => (
                  <tr key={e.id}>
                    <td className="whitespace-nowrap">{fmt(e.eventDate)}</td>
                    <td>{e.company.name}</td>
                    <td>{EVENT_TYPES[e.eventType as keyof typeof EVENT_TYPES] ?? e.eventType}</td>
                    <td>{e.details}</td>
                    <td>
                      {e.tasks.map((t) => (
                        <Link key={t.id} href={`/tasks/${t.id}`} className="mr-2 text-blue-700 underline">{t.rule.form}</Link>
                      ))}
                    </td>
                    <td className="text-slate-600">{e.reportedBy}</td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <Pager path="/events" page={page} total={total} />
        </Card>
      </div>
    </>
  );
}
