"use server";
// Working a mail matter: its status, corrections to what the AI read, the company it belongs to, a linked task.
// Status lives only here: nothing is written back to the Google Sheet.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { canSee, requireCompany } from "@/lib/access";
import { f, readForm } from "@/lib/form";
import { diff, log } from "@/lib/log";
import { companyKey } from "@/lib/mail-matters";
import { MAIL_PRIORITY, MAIL_STATUS, type ActionState } from "@/lib/constants";
import type { MailStatus } from "@/generated/prisma/enums";

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const done = (message: string): ActionState => ({ ok: true, message });
const refresh = () => revalidatePath("/", "layout");
const REPEAT_BY_HAND: ActionState = { ok: false, message: "Repeat is set by the mail feed only. Pick another status." };

/** What goes with a status: who closed it and when, and a repeat stops pointing at its original once it is anything else. */
const closing = (status: MailStatus, before: { status: MailStatus }, by: string) => ({
  status,
  ...(status !== "DONE" ? { doneAt: null, doneBy: null } : before.status !== "DONE" ? { doneAt: new Date(), doneBy: by } : {}),
  ...(status !== "DUPLICATE" && { duplicateOfId: null }),
});

const statusSchema = z.object({ id: f.text, status: z.enum(keys(MAIL_STATUS)) });

/** The one-click buttons: Done, Reopen, Not a repeat. */
export async function setMailStatus(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { data, error } = readForm(statusSchema, fd);
  if (error) return error;
  const before = await prisma.mailMatter.findUniqueOrThrow({ where: { id: data.id } });
  requireCompany(user, before.companyId);
  if (before.status === data.status) return done("Nothing changed.");
  if (data.status === "DUPLICATE") return REPEAT_BY_HAND;
  await prisma.$transaction(async (tx) => {
    await tx.mailMatter.update({ where: { id: data.id }, data: { ...closing(data.status, before, user.email), updatedBy: user.email } });
    await log({ companyId: before.companyId, mailId: data.id, action: `mail status change: ${MAIL_STATUS[data.status]}`, changes: { status: [before.status, data.status] }, by: user.email }, tx);
  });
  refresh();
  return done(data.status === "DONE" ? "Marked done." : "Saved.");
}

const mailSchema = z.object({
  id: f.text,
  status: z.enum(keys(MAIL_STATUS)),
  companyId: f.optText,
  remember: f.bool,
  category: f.optText,
  priority: z.enum(keys(MAIL_PRIORITY)),
  dueDate: f.optDate,
  actionRequired: f.optText,
  taskId: f.optText,
  note: f.optText,
});

export async function saveMail(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { data: form, error } = readForm(mailSchema, fd);
  if (error) return error;
  const { id, remember, ...rest } = form;
  const data = { ...rest, category: rest.category ?? "", actionRequired: rest.actionRequired ?? "" };
  const before = await prisma.mailMatter.findUniqueOrThrow({ where: { id } });
  requireCompany(user, before.companyId);
  if (!canSee(user, data.companyId)) return { ok: false, message: "Pick one of your companies. Only a person who sees every company can leave a mail without one." };
  if (data.status === "DUPLICATE" && before.status !== "DUPLICATE") return REPEAT_BY_HAND;
  if (data.taskId && !(await prisma.task.findFirst({ where: { id: data.taskId, companyId: data.companyId ?? "" } }))) return { ok: false, message: "The linked task must belong to the same company. Pick the company first, save, then pick the task." };

  // "Remember this name": every later mail, and every unmapped one already here, with the same company text goes to this company.
  const key = companyKey(before.companyRaw);
  const alias = remember && key && data.companyId ? { alias: key, companyId: data.companyId } : null;
  if (alias && user.role !== "ADMIN") return { ok: false, message: "Only an admin can remember a company name for future mails. Untick the box to map just this mail." };
  const same = alias ? (await prisma.mailMatter.findMany({ where: { companyId: null, id: { not: id } }, select: { id: true, companyRaw: true } })).filter((m) => companyKey(m.companyRaw) === key).map((m) => m.id) : [];
  const known = alias ? await prisma.companyAlias.findUnique({ where: { alias: alias.alias } }) : null;
  const newAlias = !!alias && known?.companyId !== alias.companyId;

  const changes = diff(before, data);
  if (!Object.keys(changes).length && !newAlias && !same.length) return done("Nothing changed.");
  await prisma.$transaction(async (tx) => {
    await tx.mailMatter.update({ where: { id }, data: { ...data, ...closing(data.status, before, user.email), updatedBy: user.email } });
    if (Object.keys(changes).length) await log({ companyId: data.companyId, mailId: id, action: changes.status ? `mail status change: ${MAIL_STATUS[data.status]}` : "mail edited", changes, by: user.email }, tx);
    if (alias) {
      await tx.companyAlias.upsert({ where: { alias: alias.alias }, create: { ...alias, createdBy: user.email }, update: { companyId: alias.companyId } });
      await tx.mailMatter.updateMany({ where: { id: { in: same }, companyId: null }, data: { companyId: alias.companyId, updatedBy: user.email } });
      if (newAlias || same.length) await log({ companyId: alias.companyId, mailId: id, action: `mail company name remembered: "${before.companyRaw}" (${same.length} other mail${same.length === 1 ? "" : "s"} mapped)`, by: user.email }, tx);
    }
  });
  refresh();
  return done(same.length ? `Saved. ${same.length} other mail${same.length === 1 ? "" : "s"} with the same company name mapped too.` : "Saved.");
}
