"use server";
// The rules library. Due dates and thresholds are edited here, never in code. Admins only.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { f, readForm } from "@/lib/form";
import { diff, log } from "@/lib/log";
import { parseCondition, periodCount } from "@/lib/engine";
import { CATEGORIES, COMPANY_TYPES, DUE_BASES, EVENT_TYPES, FLAGS, FREQUENCIES, PERSON_ROLES, PER_SUBJECT, type ActionState } from "@/lib/constants";

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const pick = <T extends object>(o: T) => z.preprocess((v) => (v === "" ? null : v), z.enum(keys(o)).nullable());

const ruleSchema = z.object({
  code: f.text.pipe(z.string().regex(/^[A-Z0-9-]+$/, "may hold only capital letters, digits and hyphens")),
  form: f.text,
  title: f.text,
  category: z.enum(keys(CATEGORIES)),
  appliesToTypes: z.array(z.enum(keys(COMPANY_TYPES))),
  requiresFlags: z.array(z.enum(keys(FLAGS))),
  excludesFlags: z.array(z.enum(keys(FLAGS))),
  condition: f.optText,
  frequency: z.enum(keys(FREQUENCIES)),
  dueBasis: z.enum(keys(DUE_BASES)),
  dueOffsetDays: f.int,
  fixedDates: f.optText,
  internalLeadDays: f.int.pipe(z.number().min(0, "cannot be negative")),
  perSubject: z.enum(keys(PER_SUBJECT)),
  anchorYear: f.optInt,
  eventType: pick(EVENT_TYPES),
  inputsNeeded: f.optText,
  inputOwner: f.optText,
  ownerRole: pick(PERSON_ROLES),
  signer: f.optText,
  driveSubfolder: f.optText,
  penaltyText: f.optText,
  lawReference: f.optText,
  notes: f.optText,
  active: f.bool,
  activeFrom: f.optDate,
  activeTo: f.optDate,
});

/** The combinations the engine cannot work with, in words. */
function problem(r: z.output<typeof ruleSchema>): string | null {
  if (r.condition && !parseCondition(r.condition)) return "Condition must look like  turnoverLastFy>=500000000  (several joined with | mean “any of these”).";
  const basisFor = { EVENT: "EVENT", EXPIRY: "EXPIRY" } as Record<string, string>;
  if ((basisFor[r.frequency] ?? r.dueBasis) !== r.dueBasis || (!basisFor[r.frequency] && (r.dueBasis === "EVENT" || r.dueBasis === "EXPIRY")))
    return "An Event rule is due from the event date and an Expiry rule from the expiry date; no other rule can use those.";
  if (r.frequency === "EVENT" && !r.eventType) return "Choose the event this rule is for.";
  if (r.frequency === "EXPIRY" && r.perSubject !== "LICENCE" && r.perSubject !== "DSC") return "An Expiry rule must be per licence or per DSC holder.";
  if (r.frequency === "EVERY_3_YEARS" && !r.anchorYear) return "Give one financial year (start year, e.g. 2028) in which this falls due.";
  if ((r.dueBasis === "AGM" || r.dueBasis === "FY_END") && periodCount(r.frequency) > 1) return "Only a yearly rule can be due from the AGM or the year end: every period would get the same date.";
  if (r.dueBasis === "FIXED") {
    const dates = (r.fixedDates ?? "").split(",").map((s) => s.trim());
    if (!dates.every((d) => /^(0?[1-9]|[12]\d|3[01]|(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01]))$/.test(d))) return "Fixed dates must be MM-DD (06-30) or a day of the next month (11), separated by commas.";
    if (dates.length !== 1 && dates.length !== periodCount(r.frequency)) return `Give one fixed date, or one for each of the ${periodCount(r.frequency)} periods.`;
  }
  return null;
}

export async function saveRule(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const { data, error } = readForm(ruleSchema, fd, ["appliesToTypes", "requiresFlags", "excludesFlags"]);
  if (error) return error;
  const bad = problem(data);
  if (bad) return { ok: false, message: bad };
  const id = String(fd.get("id") ?? "");

  const clash = await prisma.rule.findUnique({ where: { code: data.code } });
  if (clash && clash.id !== id) return { ok: false, message: `Rule ${data.code} already exists.` };

  if (!id) {
    const r = await prisma.rule.create({ data: { ...data, updatedBy: user.email } });
    await log({ action: `rule created: ${r.code}`, by: user.email });
    revalidatePath("/", "layout");
    redirect(`/rules/${r.id}`);
  }
  const before = await prisma.rule.findUniqueOrThrow({ where: { id } });
  const changes = diff(before, data);
  if (!Object.keys(changes).length) return { ok: true, message: "Nothing changed." };
  // The code is part of every task's key: changing it would orphan the tasks already made.
  if (changes.code && (await prisma.task.count({ where: { ruleId: id } }))) return { ok: false, message: "This rule already has tasks, so its code cannot change." };
  await prisma.$transaction(async (tx) => {
    await tx.rule.update({ where: { id }, data: { ...data, updatedBy: user.email } });
    await log({ action: `rule edited: ${before.code}`, changes, by: user.email }, tx);
  });
  revalidatePath("/", "layout");
  return { ok: true, message: "Saved. Run the engine (Rules page) to move the open tasks to the new dates." };
}
