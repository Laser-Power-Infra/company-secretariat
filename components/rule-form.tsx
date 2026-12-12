import { ActionForm } from "@/components/action-form";
import { CheckGroup, Checkbox, FORM_GRID, Input, Select, Textarea } from "@/components/ui";
import { saveRule } from "@/actions/rules";
import { CATEGORIES, COMPANY_TYPES, CONDITION_FIELDS, DUE_BASES, EVENT_TYPES, FLAGS, FREQUENCIES, PERSON_ROLES, PER_SUBJECT } from "@/lib/constants";
import { iso } from "@/lib/dates";
import type { Rule } from "@/generated/prisma/client";

export function RuleForm({ rule: r }: { rule?: Rule }) {
  return (
    <ActionForm action={saveRule} submit={r ? "Save rule" : "Create rule"}>
      {r && <input type="hidden" name="id" value={r.id} />}
      <div className={FORM_GRID}>
        <Input name="code" label="Rule ID" required defaultValue={r?.code} hint="Capital letters, digits, hyphens: R-AOC4. Cannot change once the rule has tasks." />
        <Input name="form" label="Form" required defaultValue={r?.form} />
        <Input name="title" label="Compliance" required defaultValue={r?.title} />
        <Select name="category" label="Area" options={CATEGORIES} defaultValue={r?.category ?? "ROC"} />
        <Checkbox name="active" label="Switched on" defaultChecked={r?.active ?? true} />

        <CheckGroup name="appliesToTypes" legend="Applies to company types" hint="Tick none for every type." options={COMPANY_TYPES} selected={r?.appliesToTypes ?? []} />
        <CheckGroup name="requiresFlags" legend="Only when the company has all of" options={FLAGS} selected={r?.requiresFlags ?? []} />
        <CheckGroup name="excludesFlags" legend="Not when the company has any of" options={FLAGS} selected={r?.excludesFlags ?? []} />
        <Input name="condition" label="Condition" wide defaultValue={r?.condition ?? ""} hint={<>A figure test, in rupees: <code>turnoverLastFy&gt;=500000000</code>. Join several with <code>|</code> for “any of these”. Figures: {CONDITION_FIELDS.join(", ")}.</>} />

        <Select name="frequency" label="Frequency" options={FREQUENCIES} defaultValue={r?.frequency ?? "ANNUAL"} />
        <Select name="dueBasis" label="Due date counted from" options={DUE_BASES} defaultValue={r?.dueBasis ?? "FY_END"} />
        <Input name="dueOffsetDays" label="Days to add" required inputMode="numeric" defaultValue={r?.dueOffsetDays ?? 0} hint="AGM + 30 → 30. Expiry rules use a minus: -60." />
        <Input name="fixedDates" label="Fixed dates" defaultValue={r?.fixedDates ?? ""} hint="MM-DD: 06-30. One per period for quarterly or monthly: 07-31,10-31,01-31,05-31. A bare day (11) means that day of the month after the period." />
        <Input name="internalLeadDays" label="Internal lead days" required inputMode="numeric" defaultValue={r?.internalLeadDays ?? 10} hint="Documents are asked for this many days before the due date." />
        <Select name="perSubject" label="How many tasks" options={PER_SUBJECT} defaultValue={r?.perSubject ?? "NONE"} />
        <Select name="eventType" label="Event (event rules)" options={EVENT_TYPES} empty="None" defaultValue={r?.eventType ?? ""} />
        <Input name="anchorYear" label="A year it falls due (every-3-years rules)" inputMode="numeric" defaultValue={r?.anchorYear ?? ""} hint="Start year of the financial year: 2028 for 30 June 2028." />
        <Input name="activeFrom" label="In force from" type="date" defaultValue={iso(r?.activeFrom)} />
        <Input name="activeTo" label="In force until" type="date" defaultValue={iso(r?.activeTo)} />

        <Textarea name="inputsNeeded" label="Documents needed" defaultValue={r?.inputsNeeded ?? ""} />
        <Input name="inputOwner" label="Provided by" defaultValue={r?.inputOwner ?? ""} />
        <Select name="ownerRole" label="Reminder goes to" options={PERSON_ROLES} empty="The client contact" defaultValue={r?.ownerRole ?? ""} hint="The company's person in this role, if they have an email." />
        <Input name="signer" label="Signed by" defaultValue={r?.signer ?? ""} />
        <Input name="driveSubfolder" label="Drive subfolder" defaultValue={r?.driveSubfolder ?? ""} />
        <Input name="penaltyText" label="Late fee" defaultValue={r?.penaltyText ?? ""} />
        <Input name="lawReference" label="Law reference" defaultValue={r?.lawReference ?? ""} />
        <Textarea name="notes" label="Notes" defaultValue={r?.notes ?? ""} />
      </div>
    </ActionForm>
  );
}
