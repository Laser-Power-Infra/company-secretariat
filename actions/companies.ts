"use server";
// Client master: companies, their people and their licences. Nothing is deleted: a company is made
// Inactive, a person gets a "ceased on" date, a licence is switched off.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { requireCompany } from "@/lib/access";
import { f, readForm } from "@/lib/form";
import { diff, log } from "@/lib/log";
import { openYear } from "@/lib/open-year";
import { fyOf, today } from "@/lib/dates";
import { COMPANY_TYPES, FLAGS, PERSON_ROLES, type ActionState } from "@/lib/constants";

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const done = (message: string): ActionState => ({ ok: true, message });
const ALL_ONLY: ActionState = { ok: false, message: "Only a person who sees every company can do this." };
const refresh = () => revalidatePath("/", "layout");

const companySchema = z.object({
  name: f.text,
  shortName: f.optText,
  cinOrLlpin: f.optText,
  type: z.enum(keys(COMPANY_TYPES), "is required"),
  flags: z.array(z.enum(keys(FLAGS))),
  incorporationDate: f.optDate,
  roc: f.optText,
  registeredOffice: f.optText,
  nicCode: f.optText,
  states: f.optText,
  // Required: the MGT-8, tax audit and GSTR-9 rules test these two.
  paidUpCapital: f.money,
  turnoverLastFy: f.money,
  borrowings: f.optMoney,
  netWorth: f.optMoney,
  employeeCount: f.optInt,
  gstins: f.list,
  lastAgmDate: f.optDate,
  nextAgmDate: f.optDate,
  driveFolderUrl: f.url,
  clientContactName: f.optText,
  clientContactEmail: f.email,
  loginsHeldBy: f.optText,
  notes: f.optText,
});

export async function saveCompany(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { data, error } = readForm(companySchema, fd, ["flags"]);
  if (error) return error;
  const id = String(fd.get("id") ?? "");

  if (!id) {
    if (user.companyIds) return ALL_ONLY;
    // C001, C002, …: the next number after the highest one in use.
    const last = await prisma.company.findFirst({ where: { code: { startsWith: "C" } }, orderBy: { code: "desc" }, select: { code: true } });
    const code = `C${String(Number(last?.code.slice(1) ?? 0) + 1).padStart(3, "0")}`;
    const c = await prisma.company.create({ data: { ...data, code, updatedBy: user.email } });
    await log({ companyId: c.id, action: "company created", by: user.email });
    refresh();
    redirect(`/companies/${c.id}`);
  }

  requireCompany(user, id);
  const before = await prisma.company.findUnique({ where: { id } });
  if (!before) return { ok: false, message: "This company no longer exists." };
  const changes = diff(before, data);
  if (!Object.keys(changes).length) return done("Nothing changed.");
  await prisma.$transaction(async (tx) => {
    await tx.company.update({ where: { id }, data: { ...data, updatedBy: user.email } });
    await log({ companyId: id, action: "company edited", changes, by: user.email }, tx);
  });
  refresh();
  return done(before.status === "ACTIVE" ? "Saved. Press “Re-run engine” to bring its tasks in line." : "Saved.");
}

/** Draft → Active is Puja's review point: from then on the engine and the reminders pick the company up. */
export async function setCompanyStatus(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const id = String(fd.get("id"));
  const status = z.enum(["ACTIVE", "INACTIVE"]).parse(fd.get("status"));
  requireCompany(user, id);
  const before = await prisma.company.findUniqueOrThrow({ where: { id } });
  if (before.status === status) return done("Nothing changed.");
  await prisma.$transaction(async (tx) => {
    await tx.company.update({ where: { id }, data: { status, updatedBy: user.email } });
    await log({ companyId: id, action: `company set ${status.toLowerCase()}`, changes: { status: [before.status, status] }, by: user.email }, tx);
  });
  const r = status === "ACTIVE" ? await openYear(fyOf(today()), user.email, id) : null;
  refresh();
  return done(r ? `Active. ${r.created} tasks created for this financial year.` : "Inactive. Its open tasks stay as they are; no new ones will be made.");
}

/** Re-run the engine for one company (or all, without an id) for a financial year. Never duplicates a task. */
export async function runEngine(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const fy = z.coerce.number().int().min(2020).max(2100).parse(fd.get("fy"));
  const id = String(fd.get("id") ?? "");
  if (id) requireCompany(user, id);
  else if (user.companyIds) return ALL_ONLY;
  const r = await openYear(fy, user.email, id || undefined);
  refresh();
  if (!r.companies) return { ok: false, message: "Only an Active company gets tasks. Activate it first." };
  return done(`Done: ${r.created} created, ${r.moved} dates moved, ${r.notApplicable} set not applicable, ${r.reopened} reopened.`);
}

const personSchema = z.object({
  companyId: f.text,
  role: z.enum(keys(PERSON_ROLES), "is required"),
  name: f.text,
  firm: f.optText,
  email: f.email,
  phone: f.optText,
  provides: f.optText,
  din: f.optText,
  designation: f.optText,
  appointedOn: f.optDate,
  ceasedOn: f.optDate,
  dscHolder: f.bool,
  dscExpiry: f.optDate,
  kycLastDone: f.optDate,
});

export async function savePerson(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { data, error } = readForm(personSchema, fd);
  if (error) return error;
  const id = String(fd.get("id") ?? "");
  const before = id ? await prisma.person.findUniqueOrThrow({ where: { id } }) : null;
  requireCompany(user, data.companyId, before?.companyId ?? data.companyId);
  const changes = before ? diff(before, data) : undefined;
  if (changes && !Object.keys(changes).length) return done("Nothing changed.");
  await prisma.$transaction(async (tx) => {
    const p = before ? await tx.person.update({ where: { id }, data: { ...data, updatedBy: user.email } }) : await tx.person.create({ data: { ...data, updatedBy: user.email } });
    await log({ companyId: data.companyId, action: `${before ? "person edited" : "person added"}: ${p.name}`, changes, by: user.email }, tx);
  });
  refresh();
  return done("Saved.");
}

const licenceSchema = z.object({
  companyId: f.text,
  type: f.text,
  number: f.optText,
  authority: f.optText,
  state: f.optText,
  issuedOn: f.optDate,
  expiryDate: f.optDate,
  renewalLeadDays: f.optInt,
  fileUrl: f.url,
  active: f.bool,
});

export async function saveLicence(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { data, error } = readForm(licenceSchema, fd);
  if (error) return error;
  const id = String(fd.get("id") ?? "");
  const before = id ? await prisma.licence.findUniqueOrThrow({ where: { id } }) : null;
  requireCompany(user, data.companyId, before?.companyId ?? data.companyId);
  const changes = before ? diff(before, data) : undefined;
  if (changes && !Object.keys(changes).length) return done("Nothing changed.");
  await prisma.$transaction(async (tx) => {
    const l = before ? await tx.licence.update({ where: { id }, data: { ...data, updatedBy: user.email } }) : await tx.licence.create({ data: { ...data, updatedBy: user.email } });
    await log({ companyId: data.companyId, action: `${before ? "licence edited" : "licence added"}: ${l.type}`, changes, by: user.email }, tx);
  });
  refresh();
  return done("Saved.");
}
