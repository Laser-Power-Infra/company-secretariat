// The onboarding / profile form, and the small forms for a company's people and licences.
import { ActionForm } from "@/components/action-form";
import { CheckGroup, Checkbox, FORM_GRID, Input, Select, Textarea } from "@/components/ui";
import { saveCompany, saveLicence, savePerson } from "@/actions/companies";
import { COMPANY_TYPES, FLAGS, PERSON_ROLES } from "@/lib/constants";
import { iso } from "@/lib/dates";
import type { Company, Licence, Person } from "@/generated/prisma/client";

const amount = (v: { toString(): string } | null | undefined) => v?.toString() ?? "";

export function CompanyForm({ company: c }: { company?: Company }) {
  return (
    <ActionForm action={saveCompany} submit={c ? "Save" : "Create company"}>
      {c && <input type="hidden" name="id" value={c.id} />}
      <div className={FORM_GRID}>
        <Input name="name" label="Company name" required defaultValue={c?.name} />
        <Input name="shortName" label="Short name" defaultValue={c?.shortName ?? ""} />
        <Input name="cinOrLlpin" label="CIN or LLPIN" defaultValue={c?.cinOrLlpin ?? ""} />
        <Select name="type" label="Company type" required options={COMPANY_TYPES} empty="Choose…" defaultValue={c?.type} />
        <Input name="incorporationDate" label="Incorporation date" type="date" defaultValue={iso(c?.incorporationDate)} />
        <Input name="roc" label="ROC" defaultValue={c?.roc ?? ""} />
        <Input name="nicCode" label="NIC code" defaultValue={c?.nicCode ?? ""} />
        <Input name="states" label="States of operation" defaultValue={c?.states ?? ""} />
        <Input name="registeredOffice" label="Registered office" defaultValue={c?.registeredOffice ?? ""} />

        <CheckGroup name="flags" legend="What applies to this company" hint="These decide which filings the engine lists. Small company, CSR, demat, cost audit and secretarial audit are re-checked every year after the AGM." options={FLAGS} selected={c?.flags ?? []} />

        <Input name="paidUpCapital" label="Paid-up capital (₹)" required inputMode="numeric" defaultValue={amount(c?.paidUpCapital)} />
        <Input name="turnoverLastFy" label="Turnover, last financial year (₹)" required inputMode="numeric" defaultValue={amount(c?.turnoverLastFy)} />
        <Input name="borrowings" label="Borrowings (₹)" inputMode="numeric" defaultValue={amount(c?.borrowings)} hint="Leave blank if not known: DPT-3 is then listed to be safe." />
        <Input name="netWorth" label="Net worth (₹)" inputMode="numeric" defaultValue={amount(c?.netWorth)} />
        <Input name="employeeCount" label="Employees" inputMode="numeric" defaultValue={c?.employeeCount ?? ""} />
        <Input name="gstins" label="GSTINs" defaultValue={c?.gstins.join(", ") ?? ""} hint="Separate with commas. GST returns are listed once for each." />

        <Input name="lastAgmDate" label="Last AGM date" type="date" defaultValue={iso(c?.lastAgmDate)} />
        <Input name="nextAgmDate" label="Next AGM date" type="date" defaultValue={iso(c?.nextAgmDate)} hint="Until entered, AOC-4 and MGT-7 are counted from 30 September." />
        <Input name="driveFolderUrl" label="Drive folder link" type="url" defaultValue={c?.driveFolderUrl ?? ""} />

        <Input name="clientContactName" label="Client contact name" defaultValue={c?.clientContactName ?? ""} />
        <Input name="clientContactEmail" label="Client contact email" type="email" defaultValue={c?.clientContactEmail ?? ""} />
        <Input name="loginsHeldBy" label="Who holds the portal logins" defaultValue={c?.loginsHeldBy ?? ""} hint="Names only. Never type a password here." />
        <Textarea name="notes" label="Notes" defaultValue={c?.notes ?? ""} />
      </div>
    </ActionForm>
  );
}

export function PersonForm({ companyId, person: p }: { companyId: string; person?: Person }) {
  return (
    <ActionForm action={savePerson} submit={p ? "Save" : "Add person"} reset={!p}>
      <input type="hidden" name="companyId" value={companyId} />
      {p && <input type="hidden" name="id" value={p.id} />}
      <div className={FORM_GRID}>
        <Select name="role" label="Role" required options={PERSON_ROLES} defaultValue={p?.role ?? "DIRECTOR"} />
        <Input name="name" label="Name" required defaultValue={p?.name} />
        <Input name="firm" label="Firm" defaultValue={p?.firm ?? ""} />
        <Input name="email" label="Email" type="email" defaultValue={p?.email ?? ""} hint="Reminders for this person's inputs go here." />
        <Input name="phone" label="Phone" defaultValue={p?.phone ?? ""} />
        <Input name="provides" label="Provides" defaultValue={p?.provides ?? ""} hint="The inputs they owe, e.g. trial balance, audit report." />
        <Input name="din" label="DIN (directors)" defaultValue={p?.din ?? ""} />
        <Input name="designation" label="Designation" defaultValue={p?.designation ?? ""} />
        <Input name="appointedOn" label="Appointed on" type="date" defaultValue={iso(p?.appointedOn)} />
        <Input name="ceasedOn" label="Ceased on" type="date" defaultValue={iso(p?.ceasedOn)} hint="Set this when they leave. They get no new tasks." />
        <Input name="kycLastDone" label="DIR-3 KYC last done" type="date" defaultValue={iso(p?.kycLastDone)} />
        <Input name="dscExpiry" label="DSC expiry" type="date" defaultValue={iso(p?.dscExpiry)} />
        <Checkbox name="dscHolder" label="Holds a DSC" defaultChecked={p?.dscHolder} />
      </div>
    </ActionForm>
  );
}

export function LicenceForm({ companyId, licence: l }: { companyId: string; licence?: Licence }) {
  return (
    <ActionForm action={saveLicence} submit={l ? "Save" : "Add licence"} reset={!l}>
      <input type="hidden" name="companyId" value={companyId} />
      {l && <input type="hidden" name="id" value={l.id} />}
      <div className={FORM_GRID}>
        <Input name="type" label="Licence type" required defaultValue={l?.type} hint="GST, PF, Factory, FSSAI, RERA, IEC, …" />
        <Input name="number" label="Number" defaultValue={l?.number ?? ""} />
        <Input name="authority" label="Authority" defaultValue={l?.authority ?? ""} />
        <Input name="state" label="State" defaultValue={l?.state ?? ""} />
        <Input name="issuedOn" label="Issued on" type="date" defaultValue={iso(l?.issuedOn)} />
        <Input name="expiryDate" label="Expiry date" type="date" defaultValue={iso(l?.expiryDate)} hint="A renewal task is listed before this date." />
        <Input name="renewalLeadDays" label="Renewal lead days" inputMode="numeric" defaultValue={l?.renewalLeadDays ?? ""} hint="Blank = 60 days before expiry." />
        <Input name="fileUrl" label="Licence copy link" type="url" defaultValue={l?.fileUrl ?? ""} />
        <Checkbox name="active" label="In use" defaultChecked={l?.active ?? true} />
      </div>
    </ActionForm>
  );
}
