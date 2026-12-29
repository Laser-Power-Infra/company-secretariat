import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { ActionForm } from "@/components/action-form";
import { Banner, Card, CheckGroup, Checkbox, FORM_GRID, Input, PageHeader, Select, Table } from "@/components/ui";
import { saveSettings, saveUser } from "@/actions/settings";
import { getSettings } from "@/lib/settings";
import { CATEGORIES } from "@/lib/constants";
import type { User } from "@/generated/prisma/client";

const ROLES = { ADMIN: "Admin (rules, settings, users)", STAFF: "Staff" };

function UserForm({ user: u, companies }: { user?: User; companies: Record<string, string> }) {
  return (
    <ActionForm action={saveUser} submit={u ? "Save" : "Add user"} reset={!u}>
      <div className={FORM_GRID}>
        {u ? <input type="hidden" name="email" value={u.email} /> : <Input name="email" label="Email" type="email" required />}
        <Input name="name" label="Name" required defaultValue={u?.name} />
        <Select name="role" label="Role" options={ROLES} defaultValue={u?.role ?? "STAFF"} />
        <Input name="password" label={u ? "New password" : "Password"} type="password" autoComplete="new-password" minLength={8} maxLength={200} hint={u ? "Leave blank to keep the current one." : "8 or more characters. Leave blank if they will sign in with Google only."} />
        <Checkbox name="active" label="Can sign in" defaultChecked={u?.active ?? true} />
        <Checkbox name="allCompanies" label="Sees every company" defaultChecked={u ? u.role === "ADMIN" || u.allCompanies : false} />
        <CheckGroup name="companyIds" legend="Or only these companies" hint="Used when “Sees every company” is not ticked. An admin always sees every company." options={companies} selected={u?.companyIds ?? []} />
      </div>
    </ActionForm>
  );
}

export default async function SettingsPage() {
  await requireAdmin();
  const [s, users, companyRows] = await Promise.all([getSettings(), prisma.user.findMany({ orderBy: { email: "asc" } }), prisma.company.findMany({ orderBy: { code: "asc" }, select: { id: true, name: true } })]);
  const companies = Object.fromEntries(companyRows.map((c) => [c.id, c.name]));
  const seen = (u: User) => (u.role === "ADMIN" || u.allCompanies ? "Every company" : companyRows.filter((c) => u.companyIds.includes(c.id)).map((c) => c.name).join(", ") || "None yet");
  const mailReady = Boolean(process.env.N8N_MAIL_URL && process.env.N8N_MAIL_KEY);
  return (
    <>
      <PageHeader title="Settings" />
      {!process.env.MAIL_INGEST_KEY && <Banner>The mail feed is not connected yet (MAIL_INGEST_KEY). n8n cannot post mail matters until it is set.</Banner>}
      {!mailReady && <Banner>Mail is not connected yet (N8N_MAIL_URL, N8N_MAIL_KEY). Reminders are written to the audit trail but not sent.</Banner>}
      <div className="grid gap-5">
        <Card title="Reminders, rule groups and the mail feed">
          <ActionForm action={saveSettings} submit="Save settings">
            <div className={FORM_GRID}>
              <Input name="reminderDays" label="Remind this many days before the internal due date" required defaultValue={s.raw.reminderDays} hint="Comma separated: 30,15,7,1" />
              <Input name="pujaEmail" label="Digest email" type="email" defaultValue={s.pujaEmail} hint="Weekly digest, and every reminder until client mail is approved." />
              <Input name="senderName" label="Sign mails as" defaultValue={s.senderName} />
              <div className="sm:col-span-2 lg:col-span-3">
                <Checkbox name="clientMailApproved" label="The reminder wording is approved: send reminders to clients" defaultChecked={s.clientMailApproved} />
                <p className="text-xs text-slate-600">While this is off, no mail reaches a client: each reminder goes to the digest email, marked with who it was meant for.</p>
              </div>
              <CheckGroup name="enabledCategories" legend="Rule groups that create tasks" hint="Switch GST, income tax or labour off if those returns are not handled here." options={CATEGORIES} selected={s.enabledCategories} />
              <div className="sm:col-span-2 lg:col-span-3">
                <Checkbox name="mailIngestEnabled" label="Accept mail matters from n8n" defaultChecked={s.mailIngestEnabled} />
                <p className="text-xs text-slate-600">While this is off, n8n is told to try again later. Nothing is lost: every mail is still in the sheet.</p>
              </div>
              <Input name="mailImportFrom" label="Old sheet rows: Done if received before" type="date" defaultValue={s.raw.mailImportFrom} hint="Only for the one-off load of old rows. Blank = every old row comes in as Pending." />
            </div>
          </ActionForm>
        </Card>

        <Card title="Users" sub="Only people with “Can sign in: Yes” can sign in. Someone who created their own account is listed with “No”: check with that person that the request is theirs before you switch it on, because the email is not verified.">
          <Table>
            <thead>
              <tr>
                <th>Email</th>
                <th>Name</th>
                <th>Role</th>
                <th>Can sign in</th>
                <th>Sees</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id} className={u.active ? undefined : "text-slate-500"}>
                  <td>{u.email}</td>
                  <td>{u.name}</td>
                  <td>{u.role === "ADMIN" ? "Admin" : "Staff"}</td>
                  <td>{u.active ? "Yes" : "No"}</td>
                  <td>{seen(u)}</td>
                  <td className="min-w-24">
                    <details>
                      <summary className="cursor-pointer text-sm font-medium text-blue-700 underline">Edit</summary>
                      <div className="mt-3 w-[min(48rem,80vw)]">
                        <UserForm user={u} companies={companies} />
                      </div>
                    </details>
                  </td>
                </tr>
              ))}
            </tbody>
          </Table>
          <details className="mt-3" open={!users.length}>
            <summary className="cursor-pointer text-sm font-medium text-blue-700 underline">Add a user</summary>
            <div className="mt-3">
              <UserForm companies={companies} />
            </div>
          </details>
        </Card>
      </div>
    </>
  );
}
