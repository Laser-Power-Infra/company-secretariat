import { expect, test } from "vitest";
import { day } from "./dates";
import { health, isDueSoon, isOverdue } from "./status";

const today = day(2026, 12, 11);
const t = (dueDate: Date, status = "NOT_STARTED", docsStatus = "NOT_RECEIVED") => ({ dueDate, status, docsStatus });

test("a task past its due date and not filed is overdue; filed or not applicable never is", () => {
  expect(isOverdue(t(day(2026, 12, 10)), today)).toBe(true);
  expect(isOverdue(t(day(2026, 12, 11)), today)).toBe(false); // due today is not late yet
  expect(isOverdue(t(day(2026, 10, 31), "FILED"), today)).toBe(false);
  expect(isOverdue(t(day(2026, 10, 31), "NOT_APPLICABLE"), today)).toBe(false);
});

test("due soon is today to 30 days ahead", () => {
  expect(isDueSoon(t(day(2026, 12, 11)), today)).toBe(true);
  expect(isDueSoon(t(day(2027, 1, 10)), today)).toBe(true);
  expect(isDueSoon(t(day(2027, 1, 11)), today)).toBe(false);
});

test("company health", () => {
  expect(health(1, 0)).toBe("At risk");
  expect(health(0, 4)).toBe("Watch");
  expect(health(0, 3)).toBe("On track");
});
