// Runs the engine against the database: creates the tasks a company should have, moves the dates of open
// ones when a rule or the AGM date changed, and marks Not applicable those whose rule no longer applies.
// Safe to run any number of times: Task.code is unique and is the engine's key.
import { prisma } from "@/lib/prisma";
import { plan, planEvent, type Planned } from "@/lib/engine";
import { getSettings } from "@/lib/settings";
import { iso } from "@/lib/dates";
import { isOpen } from "@/lib/status";
import type { Prisma } from "@/generated/prisma/client";

const TX = { timeout: 60_000, maxWait: 15_000 }; // a first run makes 100+ tasks for one company

export type OpenYearResult = { companies: number; created: number; moved: number; notApplicable: number; reopened: number };

/** `fy` is the start year: 2026 = FY 2026-27. Without `companyId`, every active company. */
export async function openYear(fy: number, by: string, companyId?: string): Promise<OpenYearResult> {
  const [companies, rules, settings] = await Promise.all([
    prisma.company.findMany({ where: { status: "ACTIVE", ...(companyId && { id: companyId }) }, include: { people: true, licences: true } }),
    prisma.rule.findMany(),
    getSettings(),
  ]);
  const ruleId = new Map(rules.map((r) => [r.code, r.id]));
  const total: OpenYearResult = { companies: companies.length, created: 0, moved: 0, notApplicable: 0, reopened: 0 };

  for (const c of companies) {
    const planned = plan(c, rules, fy, settings.enabledCategories);
    const wanted = new Map(planned.map((p) => [p.code, p]));
    // This year's engine tasks, plus any planned task made in an earlier year (an unrenewed licence keeps its task).
    const existing = await prisma.task.findMany({ where: { companyId: c.id, eventId: null, OR: [{ fy }, { code: { in: [...wanted.keys()] } }] } });
    const have = new Map(existing.map((t) => [t.code, t]));

    await prisma.$transaction(async (tx) => {
      const fresh = planned.filter((p) => !have.has(p.code));
      const made = await tx.task.createManyAndReturn({
        data: fresh.map((p) => taskData(p, c.id, ruleId.get(p.ruleCode)!, fy, c.driveFolderUrl, by)),
        select: { id: true },
      });
      await tx.log.createMany({ data: made.map((t) => ({ companyId: c.id, taskId: t.id, action: "task created", channel: "JOB", by })) });
      total.created += made.length;

      for (const t of existing) {
        const p = wanted.get(t.code);
        if (!p) {
          // The rule stopped applying (threshold crossed, flag removed, category switched off). Never deleted.
          if (t.fy !== fy || !isOpen(t)) continue;
          await tx.task.update({ where: { id: t.id }, data: { status: "NOT_APPLICABLE", autoNa: true, updatedBy: by } });
          await tx.log.create({ data: { companyId: c.id, taskId: t.id, action: "set not applicable: rule no longer applies", channel: "JOB", by } });
          total.notApplicable++;
          continue;
        }
        // Filed tasks are history. Not applicable set by a person stays; set by the engine, it may come back.
        if (t.status === "FILED" || (t.status === "NOT_APPLICABLE" && !t.autoNa)) continue;
        const moved = iso(t.dueDate) !== iso(p.dueDate) || iso(t.internalDueDate) !== iso(p.internalDueDate);
        if (!moved && !t.autoNa) continue;
        await tx.task.update({
          where: { id: t.id },
          data: { dueDate: p.dueDate, internalDueDate: p.internalDueDate, updatedBy: by, ...(t.autoNa && { status: "NOT_STARTED", autoNa: false }) },
        });
        await tx.log.create({
          data: {
            companyId: c.id,
            taskId: t.id,
            action: t.autoNa ? "reopened: rule applies again" : "due date moved",
            channel: "JOB",
            changes: moved ? { dueDate: [iso(t.dueDate), iso(p.dueDate)], internalDueDate: [iso(t.internalDueDate), iso(p.internalDueDate)] } : undefined,
            by,
          },
        });
        if (t.autoNa) total.reopened++;
        else total.moved++;
      }
    }, TX);
  }
  return total;
}

/**
 * Creates the tasks an event calls for (director change → DIR-12). Returns how many. Call inside the transaction that saves the event.
 * `enabledCategories` is read by the caller BEFORE the transaction: a read on another connection from inside one can wait on it forever.
 */
export async function createEventTasks(tx: Prisma.TransactionClient, event: { id: string; companyId: string; eventType: string; eventDate: Date }, by: string, enabledCategories: string[]): Promise<number> {
  const [c, rules] = await Promise.all([
    tx.company.findUniqueOrThrow({ where: { id: event.companyId }, include: { people: true, licences: true } }),
    tx.rule.findMany({ where: { frequency: "EVENT", eventType: event.eventType } }),
  ]);
  const planned = planEvent(c, rules, event, enabledCategories);
  const made = await tx.task.createManyAndReturn({
    data: planned.map((p) => ({ ...taskData(p, c.id, rules.find((r) => r.code === p.ruleCode)!.id, fyOfDue(p), c.driveFolderUrl, by), eventId: event.id })),
    select: { id: true },
  });
  await tx.log.createMany({ data: made.map((t) => ({ companyId: c.id, taskId: t.id, action: "task created from event", by })) });
  return made.length;
}

const fyOfDue = (p: Planned) => (p.dueDate.getUTCMonth() >= 3 ? p.dueDate.getUTCFullYear() : p.dueDate.getUTCFullYear() - 1);

const taskData = (p: Planned, companyId: string, ruleId: string, fy: number, folder: string | null, by: string) => ({
  code: p.code,
  companyId,
  ruleId,
  fy,
  periodLabel: p.periodLabel,
  periodStart: p.periodStart,
  periodEnd: p.periodEnd,
  dueDate: p.dueDate,
  internalDueDate: p.internalDueDate,
  subjectKey: p.subjectKey,
  personId: p.personId,
  licenceId: p.licenceId,
  docsFolderUrl: folder,
  updatedBy: by,
});
