"use server";
// Working a task: status, documents received and verified, the filing, and reported events.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireUser } from "@/lib/auth";
import { requireCompany } from "@/lib/access";
import { f, readForm } from "@/lib/form";
import { diff, log } from "@/lib/log";
import { createEventTasks } from "@/lib/open-year";
import { getSettings } from "@/lib/settings";
import { today } from "@/lib/dates";
import { DOCS_STATUS, EVENT_TYPES, TASK_STATUS, type ActionState } from "@/lib/constants";

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
const done = (message: string): ActionState => ({ ok: true, message });
const refresh = () => revalidatePath("/", "layout");
const BEFORE_READY = ["NOT_STARTED", "IN_PROGRESS", "WAITING_ON_CLIENT"];

const taskSchema = z.object({
  id: f.text,
  // Filed is not offered: a task becomes Filed only by recording its filing.
  status: z.enum(keys(TASK_STATUS).filter((s) => s !== "FILED") as ["NOT_STARTED", "IN_PROGRESS", "WAITING_ON_CLIENT", "READY_TO_FILE", "NOT_APPLICABLE"]),
  docsStatus: z.enum(keys(DOCS_STATUS)),
  waitingOn: f.optText,
  owner: f.optText,
  docsFolderUrl: f.url,
  notes: f.optText,
});

export async function updateTask(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { data: form, error } = readForm(taskSchema, fd);
  if (error) return error;
  const { id, ...data } = form;
  const before = await prisma.task.findUniqueOrThrow({ where: { id } });
  requireCompany(user, before.companyId);
  if (before.status === "FILED") return { ok: false, message: "This task is filed. Its record cannot be changed here." };
  // All documents in and verified → the task is ready to file.
  if (data.docsStatus === "COMPLETE" && before.docsStatus !== "COMPLETE" && BEFORE_READY.includes(data.status)) data.status = "READY_TO_FILE";
  const changes = diff(before, data);
  if (!Object.keys(changes).length) return done("Nothing changed.");
  await prisma.$transaction(async (tx) => {
    // A person's choice of Not applicable is theirs: the engine must not reopen it (autoNa off).
    await tx.task.update({ where: { id }, data: { ...data, autoNa: false, updatedBy: user.email } });
    await log({ companyId: before.companyId, taskId: id, action: changes.status ? "status change" : "task edited", changes, by: user.email }, tx);
  });
  refresh();
  return done("Saved.");
}

const documentSchema = z.object({ taskId: f.text, fileName: f.text, driveUrl: f.url, receivedOn: f.optDate, receivedFrom: f.optText });

export async function addDocument(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { data, error } = readForm(documentSchema, fd);
  if (error) return error;
  const task = await prisma.task.findUniqueOrThrow({ where: { id: data.taskId } });
  requireCompany(user, task.companyId);
  await prisma.$transaction(async (tx) => {
    await tx.document.create({ data: { ...data, receivedOn: data.receivedOn ?? today(), createdBy: user.email } });
    if (task.docsStatus === "NOT_RECEIVED") await tx.task.update({ where: { id: task.id }, data: { docsStatus: "PARTIAL", updatedBy: user.email } });
    await log({ companyId: task.companyId, taskId: task.id, action: `document received: ${data.fileName}`, by: user.email }, tx);
  });
  refresh();
  return done("Document recorded. Verify it, then set Documents to Complete when everything is in.");
}

/** Puja's check of one document. Rejecting it sends the task back to Waiting on client with the reason. */
export async function verifyDocument(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const doc = await prisma.document.findUniqueOrThrow({ where: { id: String(fd.get("id")) }, include: { task: true } });
  requireCompany(user, doc.task.companyId);
  const reject = fd.get("verdict") === "reject";
  const note = String(fd.get("note") ?? "").trim();
  if (reject && !note) return { ok: false, message: "Say what is wrong with the document, so the client can be told." };
  await prisma.$transaction(async (tx) => {
    await tx.document.update({ where: { id: doc.id }, data: reject ? { rejectedNote: note, verifiedBy: null, verifiedOn: null } : { verifiedBy: user.email, verifiedOn: today(), rejectedNote: null } });
    if (reject && doc.task.status !== "FILED") await tx.task.update({ where: { id: doc.taskId }, data: { status: "WAITING_ON_CLIENT", docsStatus: "PARTIAL", updatedBy: user.email } });
    await log({ companyId: doc.task.companyId, taskId: doc.taskId, action: reject ? `document rejected: ${doc.fileName} (${note})` : `document verified: ${doc.fileName}`, by: user.email }, tx);
  });
  refresh();
  return done(reject ? "Sent back. The task is Waiting on client again." : "Verified.");
}

const filingSchema = z.object({ taskId: f.text, srnOrAck: f.text, filedOn: f.date, feesPaid: f.optMoney, lateFee: f.optMoney, challanUrl: f.url, ackUrl: f.url });

/** Recording the SRN or acknowledgement closes the task: it turns Filed and leaves the reminders. */
export async function recordFiling(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { data: form, error } = readForm(filingSchema, fd);
  if (error) return error;
  const { taskId, ...data } = form;
  if (data.filedOn > today()) return { ok: false, message: "Filed on cannot be a future date." };
  const task = await prisma.task.findUniqueOrThrow({ where: { id: taskId }, include: { filing: true } });
  requireCompany(user, task.companyId);
  const changes = task.filing ? diff(task.filing, data) : undefined;
  await prisma.$transaction(async (tx) => {
    await tx.filing.upsert({ where: { taskId }, create: { taskId, ...data, filedBy: user.email }, update: data });
    await tx.task.update({ where: { id: taskId }, data: { status: "FILED", autoNa: false, updatedBy: user.email } });
    await log({ companyId: task.companyId, taskId, action: task.filing ? "filing corrected" : `filed: ${data.srnOrAck}`, changes, by: user.email }, tx);
  });
  refresh();
  return done("Filing recorded. The task is Filed.");
}

const eventSchema = z.object({ companyId: f.text, eventType: z.enum(keys(EVENT_TYPES), "is required"), eventDate: f.date, details: f.optText });

/** A reported event creates its filings at once: a director change → DIR-12 due in 30 days. */
export async function reportEvent(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireUser();
  const { data, error } = readForm(eventSchema, fd);
  if (error) return error;
  requireCompany(user, data.companyId);
  if (data.eventDate > today()) return { ok: false, message: "Event date cannot be in the future." };
  const { enabledCategories } = await getSettings();
  const made = await prisma.$transaction(async (tx) => {
    const event = await tx.event.create({ data: { ...data, reportedBy: user.email } });
    await log({ companyId: data.companyId, action: `event reported: ${EVENT_TYPES[data.eventType]}`, by: user.email }, tx);
    return createEventTasks(tx, event, user.email, enabledCategories);
  });
  refresh();
  return made ? done(`Event saved. ${made} task${made > 1 ? "s" : ""} created.`) : done("Event saved. No rule matches this event for this company, so no task was created.");
}
