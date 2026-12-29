import { expect, test } from "vitest";
import { canSee, companyIdsOf, mine, myCompanies, requireCompany } from "./access";

const all = { companyIds: null };
const one = { companyIds: ["a"] };
const none = { companyIds: [] };

test("an admin and “every company” see all; other staff only what is ticked", () => {
  expect(companyIdsOf({ role: "ADMIN", allCompanies: false, companyIds: ["a"] })).toBeNull();
  expect(companyIdsOf({ role: "STAFF", allCompanies: true, companyIds: [] })).toBeNull();
  expect(companyIdsOf({ role: "STAFF", allCompanies: false, companyIds: ["a"] })).toEqual(["a"]);
});

test("the filters: nothing for all, a list for the rest, and an empty list matches no row", () => {
  expect([mine(all), myCompanies(all)]).toEqual([{}, {}]);
  expect([mine(one), myCompanies(one)]).toEqual([{ companyId: { in: ["a"] } }, { id: { in: ["a"] } }]);
  expect(mine(none)).toEqual({ companyId: { in: [] } });
});

test("a row without a company is only for those who see all", () => {
  expect([canSee(all, null), canSee(all, "b"), canSee(one, "a"), canSee(one, "b"), canSee(one, null), canSee(none, "a")]).toEqual([true, true, true, false, false, false]);
  expect(() => requireCompany(one, "a", "b")).toThrow("access");
  expect(() => requireCompany(one, "a")).not.toThrow();
});
