// App settings: a few key/value rows, edited on /settings.
import { cache } from "react";
import { prisma } from "@/lib/prisma";
import { CATEGORIES } from "@/lib/constants";

export const DEFAULTS = {
  /** Days before the internal due date on which a reminder goes out. */
  reminderDays: "30,15,7,1",
  /** Where digests go, and every reminder until client mail is approved. */
  pujaEmail: "",
  /** Name the reminder mails are signed with. */
  senderName: "",
  /** "true" once Puja has approved the wording: only then does any mail go to a client. */
  clientMailApproved: "false",
  /** Rule groups that create tasks. Switch GST, tax or labour off if Puja does only ROC work for now. */
  enabledCategories: Object.keys(CATEGORIES).join(","),
};
export type SettingKey = keyof typeof DEFAULTS;

export const getSettings = cache(async () => {
  const rows = await prisma.setting.findMany();
  const raw = { ...DEFAULTS, ...Object.fromEntries(rows.map((r) => [r.key, r.value])) } as typeof DEFAULTS;
  return {
    raw,
    reminderDays: raw.reminderDays.split(",").map(Number).filter((n) => Number.isInteger(n) && n >= 0),
    pujaEmail: raw.pujaEmail.trim(),
    senderName: raw.senderName.trim(),
    clientMailApproved: raw.clientMailApproved === "true",
    enabledCategories: raw.enabledCategories.split(",").filter(Boolean),
  };
});
