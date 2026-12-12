import { notFound } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { Card, PageHeader } from "@/components/ui";
import { RuleForm } from "@/components/rule-form";

/** /rules/new makes a rule; /rules/<id> edits one. */
export default async function RulePage({ params }: PageProps<"/rules/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const rule = id === "new" ? undefined : await prisma.rule.findUnique({ where: { id } });
  if (id !== "new" && !rule) notFound();
  const tasks = rule ? await prisma.task.count({ where: { ruleId: rule.id } }) : 0;
  return (
    <>
      <PageHeader title={rule ? `${rule.code} · ${rule.form}` : "New rule"} sub={rule ? `${tasks} tasks made from this rule. Changes reach open tasks when the engine is run again.` : "Puja confirms every rule before it is switched on."} />
      <Card>
        <RuleForm rule={rule ?? undefined} />
      </Card>
    </>
  );
}
