"use server";
// Settings and user accounts. Admins only.
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { f, readForm } from "@/lib/form";
import { diff, log } from "@/lib/log";
import { hashPassword } from "@/lib/password";
import { getSettings, type SettingKey } from "@/lib/settings";
import { iso } from "@/lib/dates";
import { CATEGORIES, type ActionState } from "@/lib/constants";

const settingsSchema = z.object({
  reminderDays: f.text.pipe(z.string().regex(/^\d+(\s*,\s*\d+)*$/, "must be numbers separated by commas, like 30,15,7,1")),
  pujaEmail: f.email,
  senderName: f.optText,
  clientMailApproved: f.bool,
  enabledCategories: z.array(z.enum(Object.keys(CATEGORIES) as [string, ...string[]])),
  mailIngestEnabled: f.bool,
  mailImportFrom: f.optDate,
});

export async function saveSettings(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await requireAdmin();
  const { data, error } = readForm(settingsSchema, fd, ["enabledCategories"]);
  if (error) return error;
  const next: Record<SettingKey, string> = {
    reminderDays: data.reminderDays.replace(/\s/g, ""),
    pujaEmail: data.pujaEmail ?? "",
    senderName: data.senderName ?? "",
    clientMailApproved: String(data.clientMailApproved),
    enabledCategories: data.enabledCategories.join(","),
    mailIngestEnabled: String(data.mailIngestEnabled),
    mailImportFrom: iso(data.mailImportFrom),
  };
  const changes = diff((await getSettings()).raw, next);
  if (!Object.keys(changes).length) return { ok: true, message: "Nothing changed." };
  await prisma.$transaction(async (tx) => {
    for (const key of Object.keys(changes) as SettingKey[])
      await tx.setting.upsert({ where: { key }, create: { key, value: next[key], updatedBy: user.email }, update: { value: next[key], updatedBy: user.email } });
    await log({ action: "settings changed", changes, by: user.email }, tx);
  });
  revalidatePath("/", "layout");
  return { ok: true, message: changes.enabledCategories ? "Saved. Run the engine (Rules page) so the task list follows the switched groups." : "Saved." };
}

const userSchema = z.object({ email: f.text.pipe(z.email("is not a valid email")), name: f.text, role: z.enum(["ADMIN", "STAFF"]), active: f.bool, password: f.optText });

export async function saveUser(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const admin = await requireAdmin();
  const { data, error } = readForm(userSchema, fd);
  if (error) return error;
  const { password, ...rest } = data;
  const email = rest.email.toLowerCase();
  // 200 cap: scrypt cost grows with input.
  if (password && (password.length < 8 || password.length > 200)) return { ok: false, message: "Password must be 8 to 200 characters." };
  const before = await prisma.user.findUnique({ where: { email } });
  if (before && email === admin.email && (!rest.active || rest.role !== "ADMIN")) return { ok: false, message: "You cannot switch off or demote your own account." };
  const row = { ...rest, email, ...(password && { passwordHash: hashPassword(password) }) };
  await prisma.$transaction(async (tx) => {
    await tx.user.upsert({ where: { email }, create: row, update: row });
    // The password itself is never logged.
    await log({ action: `${before ? "user edited" : "user added"}: ${email}${password ? " (password set)" : ""}`, changes: before ? diff(before, rest) : undefined, by: admin.email }, tx);
  });
  revalidatePath("/settings");
  return { ok: true, message: before ? "Saved." : "User added. Tell them their password yourself; it is not mailed." };
}
