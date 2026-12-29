import Link from "next/link";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { ActionForm } from "@/components/action-form";
import { Card, Chip, LinkButton, PageHeader, Table, inputClass } from "@/components/ui";
import { runEngine } from "@/actions/companies";
import { CATEGORIES, COMPANY_TYPES, DUE_BASES, FLAGS, FREQUENCIES } from "@/lib/constants";
import { fyLabel, fyOf, today } from "@/lib/dates";
import { getSettings } from "@/lib/settings";
import type { Rule } from "@/generated/prisma/client";

const flag = (k: string) => FLAGS[k as keyof typeof FLAGS] ?? k;

function due(r: Rule) {
  const days = r.dueOffsetDays ? ` ${r.dueOffsetDays > 0 ? "+" : "−"} ${Math.abs(r.dueOffsetDays)} days` : "";
  return r.dueBasis === "FIXED" ? (r.fixedDates ?? "") : `${DUE_BASES[r.dueBasis].split(" + ")[0].split(" (")[0]}${days}`;
}

export default async function RulesPage() {
  const user = await requireUser();
  const [rules, settings] = await Promise.all([prisma.rule.findMany({ orderBy: { code: "asc" } }), getSettings()]);
  const fy = fyOf(today());
  const admin = user.role === "ADMIN";
  return (
    <>
      <PageHeader title="Rules" sub="One row per form or return. Due dates and thresholds live here: when MCA or CBDT extends a date, edit the rule and re-run the engine.">
        {admin && <LinkButton href="/rules/new">New rule</LinkButton>}
      </PageHeader>
      <div className="grid gap-5">
        {!user.companyIds && (
          <Card title="Run the engine for every active company" sub="Creates what is missing, moves the dates of open tasks to match the rules, and marks tasks whose rule no longer applies as Not applicable. Filed tasks are never touched.">
            <ActionForm action={runEngine} submit="Run engine" className="flex flex-wrap items-end gap-3 [&>div]:mt-0">
              <label className="text-sm font-medium text-slate-800">
                Financial year
                <select name="fy" defaultValue={fy} className={`mt-1 ${inputClass}`}>
                  {[fy - 1, fy, fy + 1].map((y) => (
                    <option key={y} value={y}>{fyLabel(y)}</option>
                  ))}
                </select>
              </label>
            </ActionForm>
          </Card>
        )}
        {Object.entries(CATEGORIES).map(([key, name]) => {
          const list = rules.filter((r) => r.category === key);
          if (!list.length) return null;
          const off = !settings.enabledCategories.includes(key);
          return (
            <Card key={key} title={<>{name} {off && <Chip tone="amber">Group switched off in Settings</Chip>}</>}>
              <Table>
                <thead>
                  <tr>
                    <th>Rule</th>
                    <th>Form</th>
                    <th>Compliance</th>
                    <th>Applies to</th>
                    <th>Frequency</th>
                    <th>Due</th>
                    <th>On</th>
                  </tr>
                </thead>
                <tbody>
                  {list.map((r) => (
                    <tr key={r.id} className={r.active ? undefined : "text-slate-500"}>
                      <td className="font-mono text-xs whitespace-nowrap">
                        {admin ? <Link href={`/rules/${r.id}`} className="text-blue-700 underline">{r.code}</Link> : r.code}
                      </td>
                      <td className="font-medium whitespace-nowrap">{r.form}</td>
                      <td>{r.title}</td>
                      <td className="text-slate-600">
                        {[
                          r.appliesToTypes.length ? r.appliesToTypes.map((t) => COMPANY_TYPES[t]).join(", ") : "Every type",
                          r.requiresFlags.length && `with ${r.requiresFlags.map(flag).join(" + ")}`,
                          r.excludesFlags.length && `not ${r.excludesFlags.map(flag).join(", ")}`,
                          r.condition && `if ${r.condition}`,
                        ].filter(Boolean).join("; ")}
                      </td>
                      <td className="whitespace-nowrap">{FREQUENCIES[r.frequency]}</td>
                      <td className="whitespace-nowrap">{due(r)}</td>
                      <td>{r.active ? "Yes" : "No"}</td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            </Card>
          );
        })}
      </div>
    </>
  );
}
