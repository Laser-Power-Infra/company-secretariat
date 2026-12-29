import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { canSee } from "@/lib/access";
import { ActionForm } from "@/components/action-form";
import { Banner, Card, Chip, LinkButton, PageHeader, Table, inputClass } from "@/components/ui";
import { CompanyForm, LicenceForm, PersonForm } from "@/components/company-forms";
import { TASK_ROW, TaskTable } from "@/components/task-table";
import { MAIL_ROW, MAIL_URGENT, MailTable } from "@/components/mail-table";
import { mailWhere } from "@/lib/mail-matters";
import { runEngine, setCompanyStatus } from "@/actions/companies";
import { COMPANY_TYPES, PERSON_ROLES } from "@/lib/constants";
import { fmt, fyLabel, fyOf, today } from "@/lib/dates";
import { where } from "@/lib/status";

const summary = "cursor-pointer text-sm font-medium text-blue-700 underline";

export default async function CompanyPage({ params }: PageProps<"/companies/[id]">) {
  const user = await requireUser();
  const { id } = await params;
  const c = await prisma.company.findUnique({
    where: { id },
    include: { people: { orderBy: [{ role: "asc" }, { name: "asc" }] }, licences: { orderBy: { type: "asc" } } },
  });
  if (!c || !canSee(user, c.id)) notFound();
  const now = today();
  const fy = fyOf(now);
  // The next 15 open tasks only: the full, paged list is on the Tasks page.
  const mine = { companyId: c.id, ...where.open };
  const myMail = { companyId: c.id, ...mailWhere.open };
  const [openCount, open, mailCount, mails] = await Promise.all([
    prisma.task.count({ where: mine }),
    prisma.task.findMany({ where: mine, include: TASK_ROW, orderBy: [{ dueDate: "asc" }, { code: "asc" }], take: 15 }),
    prisma.mailMatter.count({ where: myMail }),
    prisma.mailMatter.findMany({ where: myMail, include: MAIL_ROW, orderBy: [...MAIL_URGENT], take: 15 }),
  ]);
  const hidden = <input type="hidden" name="id" value={c.id} />;

  return (
    <>
      <PageHeader title={c.name} sub={`${c.code} · ${COMPANY_TYPES[c.type]}${c.cinOrLlpin ? ` · ${c.cinOrLlpin}` : ""}`}>
        <Chip tone={c.status === "ACTIVE" ? "green" : c.status === "DRAFT" ? "amber" : "grey"}>{c.status[0] + c.status.slice(1).toLowerCase()}</Chip>
        {c.driveFolderUrl && (
          <a href={c.driveFolderUrl} target="_blank" rel="noreferrer" className="text-sm text-blue-700 underline">Drive folder</a>
        )}
      </PageHeader>

      {c.status === "DRAFT" && <Banner>Draft: check the profile, people and licences below, then activate. Only an Active company gets tasks and reminders.</Banner>}

      <div className="grid gap-5">
        <Card title="Engine" sub="Lists the filings this company owes for a financial year. Run it again after changing the profile, a director or a licence: it never makes a task twice.">
          <div className="flex flex-wrap items-start gap-x-8 gap-y-3">
            {c.status !== "ACTIVE" ? (
              <ActionForm action={setCompanyStatus} submit="Activate and list this year's filings">
                {hidden}
                <input type="hidden" name="status" value="ACTIVE" />
              </ActionForm>
            ) : (
              <>
                <ActionForm action={runEngine} submit="Re-run engine" className="flex flex-wrap items-end gap-3 [&>div]:mt-0">
                  {hidden}
                  <label className="text-sm font-medium text-slate-800">
                    Financial year
                    <select name="fy" defaultValue={fy} className={`mt-1 ${inputClass}`}>
                      {[fy - 1, fy, fy + 1].map((y) => (
                        <option key={y} value={y}>{fyLabel(y)}</option>
                      ))}
                    </select>
                  </label>
                </ActionForm>
                <ActionForm action={setCompanyStatus} submit="Make inactive" variant="secondary" confirm={`Stop listing new filings for ${c.name}? Its existing tasks stay.`} className="[&>div]:mt-0">
                  {hidden}
                  <input type="hidden" name="status" value="INACTIVE" />
                </ActionForm>
              </>
            )}
          </div>
        </Card>

        <Card title={`Open tasks (${openCount})`} sub={openCount > 15 ? "The 15 that fall due first." : undefined}>
          <TaskTable tasks={open} today={now} company={false} empty={c.status === "ACTIVE" ? "No open tasks." : "Tasks appear once the company is activated."} />
          {c.status !== "DRAFT" && (
            <LinkButton href={`/tasks?company=${c.id}&view=open`} variant="secondary" className="mt-3">All tasks of this company</LinkButton>
          )}
        </Card>

        <Card title={`Mail matters needing action (${mailCount})`} sub={mailCount > 15 ? "The 15 most urgent." : "Regulator mails about this company."}>
          <MailTable mails={mails} today={now} company={false} empty="No mail matter needs action." />
          <LinkButton href={`/mail?company=${c.id}&view=all`} variant="secondary" className="mt-3">All mail matters of this company</LinkButton>
        </Card>

        <Card title="Profile">
          <CompanyForm company={c} />
        </Card>

        <Card title="People" sub="Directors, KMP, auditors, accountant and the rest. A director with a “ceased on” date gets no new tasks.">
          {c.people.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <th>Role</th>
                  <th>Name</th>
                  <th>Email</th>
                  <th>DIN</th>
                  <th>DSC expiry</th>
                  <th>Ceased</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {c.people.map((p) => (
                  <tr key={p.id} className={p.ceasedOn ? "text-slate-500" : undefined}>
                    <td className="whitespace-nowrap">{PERSON_ROLES[p.role]}</td>
                    <td className="font-medium">{p.name}{p.firm ? `, ${p.firm}` : ""}</td>
                    <td>{p.email}</td>
                    <td className="font-mono text-xs">{p.din}</td>
                    <td className="whitespace-nowrap">{p.dscHolder ? fmt(p.dscExpiry) : ""}</td>
                    <td className="whitespace-nowrap">{p.ceasedOn ? fmt(p.ceasedOn) : ""}</td>
                    <td className="min-w-24">
                      <details>
                        <summary className={summary}>Edit</summary>
                        <div className="mt-3 w-[min(48rem,80vw)]">
                          <PersonForm companyId={c.id} person={p} />
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <details className="mt-3" open={!c.people.length}>
            <summary className={summary}>Add a person</summary>
            <div className="mt-3">
              <PersonForm companyId={c.id} />
            </div>
          </details>
        </Card>

        <Card title="Licences" sub="Every licence with an expiry date gets a renewal task before it lapses.">
          {c.licences.length > 0 && (
            <Table>
              <thead>
                <tr>
                  <th>Type</th>
                  <th>Number</th>
                  <th>State</th>
                  <th>Expiry</th>
                  <th>In use</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {c.licences.map((l) => (
                  <tr key={l.id} className={l.active ? undefined : "text-slate-500"}>
                    <td className="font-medium">{l.type}</td>
                    <td className="font-mono text-xs">{l.number}</td>
                    <td>{l.state}</td>
                    <td className="whitespace-nowrap">{fmt(l.expiryDate)}</td>
                    <td>{l.active ? "Yes" : "No"}</td>
                    <td className="min-w-24">
                      <details>
                        <summary className={summary}>Edit</summary>
                        <div className="mt-3 w-[min(48rem,80vw)]">
                          <LicenceForm companyId={c.id} licence={l} />
                        </div>
                      </details>
                    </td>
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <details className="mt-3">
            <summary className={summary}>Add a licence</summary>
            <div className="mt-3">
              <LicenceForm companyId={c.id} />
            </div>
          </details>
        </Card>
      </div>
    </>
  );
}
