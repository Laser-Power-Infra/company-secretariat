// The one definition of overdue, due soon and company health. The dashboard, the task list and the mail jobs all use it.
import { addDays } from "./dates";
import type { Prisma } from "../generated/prisma/client";

type T = { status: string; docsStatus: string; dueDate: Date };

export const isOpen = (t: T) => t.status !== "FILED" && t.status !== "NOT_APPLICABLE";
export const isOverdue = (t: T, today: Date) => isOpen(t) && t.dueDate < today;
export const isDueSoon = (t: T, today: Date, days = 30) => isOpen(t) && t.dueDate >= today && t.dueDate <= addDays(today, days);
export const docsMissing = (t: T) => isOpen(t) && t.docsStatus !== "COMPLETE";

const NOT_OPEN: ("FILED" | "NOT_APPLICABLE")[] = ["FILED", "NOT_APPLICABLE"];
/** The same definitions as database filters, so every list is counted and paged by the database. Keep the two in step. */
export const where = {
  open: { status: { notIn: NOT_OPEN } },
  overdue: (today: Date) => ({ status: { notIn: NOT_OPEN }, dueDate: { lt: today } }),
  dueSoon: (today: Date, days = 30) => ({ status: { notIn: NOT_OPEN }, dueDate: { gte: today, lte: addDays(today, days) } }),
  docsMissing: { status: { notIn: NOT_OPEN }, docsStatus: { not: "COMPLETE" as const } },
} satisfies Record<string, Prisma.TaskWhereInput | ((today: Date, days?: number) => Prisma.TaskWhereInput)>;

export type Health = "At risk" | "Watch" | "On track";
/** At risk: anything overdue. Watch: more than 3 open tasks still lack documents. */
export const health = (overdue: number, docsMissing: number): Health => (overdue ? "At risk" : docsMissing > 3 ? "Watch" : "On track");

/** Colour of a task by its state: the calendar, the tables and the chips agree. */
export function tone(t: T, today: Date): "red" | "amber" | "green" | "grey" {
  if (t.status === "FILED") return "green";
  if (isOverdue(t, today)) return "red";
  return isDueSoon(t, today) ? "amber" : "grey";
}
