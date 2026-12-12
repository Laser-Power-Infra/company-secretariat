// Puja's test cases before go-live (developer guide), run against the real seeded rules.
import { describe, expect, test } from "vitest";
import { RULES } from "../seed/rules";
import { day, iso } from "./dates";
import { parseCondition, plan, planEvent, type EngineCompany } from "./engine";

const FY = 2026; // FY 2026-27
const director = (id: string, din: string) => ({ id, role: "DIRECTOR", din, ceasedOn: null, dscHolder: false, dscExpiry: null });
const company = (over: Partial<EngineCompany> = {}): EngineCompany => ({
  code: "C001",
  type: "PRIVATE",
  flags: [],
  paidUpCapital: 1_000_000,
  turnoverLastFy: 5_000_000,
  borrowings: 0,
  netWorth: 1_000_000,
  employeeCount: 5,
  nextAgmDate: null,
  gstins: [],
  people: [director("p1", "00000001")],
  licences: [],
  ...over,
});
const forms = (c: EngineCompany, fy = FY) => plan(c, RULES, fy).map((t) => t.ruleCode);
const due = (c: EngineCompany, rule: string, fy = FY) => plan(c, RULES, fy).filter((t) => t.ruleCode === rule).map((t) => iso(t.dueDate));

describe("annual ROC filings", () => {
  test("a private company with AGM on 30 September gets AOC-4 due 30 October and MGT-7 due 29 November", () => {
    const c = company({ nextAgmDate: day(2026, 9, 30) });
    expect(due(c, "R-AOC4")).toEqual(["2026-10-30"]);
    expect(due(c, "R-MGT7")).toEqual(["2026-11-29"]);
  });

  test("the dates follow the real AGM date once it is entered", () => {
    expect(due(company({ nextAgmDate: day(2026, 8, 20) }), "R-AOC4")).toEqual(["2026-09-19"]);
  });

  test("an OPC gets no AGM task, AOC-4 due 27 September and MGT-7A", () => {
    const c = company({ type: "OPC" });
    expect(forms(c)).not.toContain("R-AGM");
    expect(due(c, "R-AOC4-OPC")).toEqual(["2026-09-27"]);
    expect(forms(c)).toContain("R-MGT7A-OPC");
    expect(forms(c)).not.toContain("R-MGT7");
  });

  test("an LLP gets Form 11 and Form 8 and no company forms", () => {
    const roc = plan(company({ type: "LLP" }), RULES, FY).filter((t) => t.ruleCode.startsWith("R-")).map((t) => t.ruleCode);
    expect(roc.sort()).toEqual(["R-LLP11", "R-LLP8"]);
    expect(due(company({ type: "LLP" }), "R-LLP11")).toEqual(["2026-05-30"]);
  });

  test("a small company gets 2 board meetings and MGT-7A, not 4 and MGT-7", () => {
    const small = company({ flags: ["SMALL"] });
    expect(forms(small).filter((f) => f.startsWith("R-BM"))).toEqual(["R-BM-HS", "R-BM-HS"]);
    expect(forms(company()).filter((f) => f.startsWith("R-BM"))).toHaveLength(4);
    expect(forms(small)).toContain("R-MGT7A");
    expect(forms(small)).not.toContain("R-MGT7");
  });

  test("MGT-8 only above ₹10 crore paid-up capital or ₹50 crore turnover", () => {
    expect(forms(company())).not.toContain("R-MGT8");
    expect(forms(company({ turnoverLastFy: 600_000_000 }))).toContain("R-MGT8");
    expect(forms(company({ paidUpCapital: 100_000_000 }))).toContain("R-MGT8");
  });
});

describe("flags", () => {
  test("a company without the GST flag gets no GST tasks", () => {
    expect(forms(company()).filter((f) => f.startsWith("G-"))).toEqual([]);
  });

  test("GST monthly: GSTR-1 on the 11th of the next month, one set per GSTIN", () => {
    const c = company({ flags: ["GST"], gstins: ["19AAAAA0000A1Z5", "27AAAAA0000A1Z5"] });
    const all = plan(c, RULES, FY).filter((t) => t.ruleCode === "G-GSTR1");
    expect(all).toHaveLength(24);
    expect(iso(all[0].dueDate)).toBe("2026-05-11"); // April 2026
    expect(new Set(all.map((t) => t.code)).size).toBe(24);
  });

  test("QRMP swaps the monthly GST returns for quarterly ones", () => {
    const f = forms(company({ flags: ["GST", "QRMP"] }));
    expect(f).not.toContain("G-GSTR1");
    expect(f.filter((x) => x === "G-GSTR1-Q")).toHaveLength(4);
  });

  test("TDS: deposit on the 7th, March on 30 April; statements on the quarter dates", () => {
    const c = company({ flags: ["TDS"] });
    expect(due(c, "T-TDSPAY").slice(0, 2)).toEqual(["2026-05-07", "2026-06-07"]);
    expect(due(c, "T-TDSPAY").at(-1)).toBe("2027-04-30");
    expect(due(c, "T-TDSRET")).toEqual(["2026-07-31", "2026-10-31", "2027-01-31", "2027-05-31"]);
  });

  test("half-yearly and quarterly fixed dates", () => {
    expect(due(company(), "R-MSME1")).toEqual(["2026-10-31", "2027-04-30"]);
    expect(due(company(), "T-ADV")).toEqual(["2026-06-15", "2026-09-15", "2026-12-15", "2027-03-15"]);
  });
});

describe("per director, licence and event", () => {
  test("two directors get two DIR-3 KYC tasks, only in a KYC year", () => {
    const c = company({ people: [director("p1", "00000001"), director("p2", "00000002")] });
    expect(due(c, "R-KYC")).toEqual([]);
    expect(due(c, "R-KYC", 2028)).toEqual(["2028-06-30", "2028-06-30"]);
    expect(new Set(plan(c, RULES, 2028).map((t) => t.code)).size).toBe(plan(c, RULES, 2028).length);
  });

  test("a director who has ceased gets no tasks", () => {
    const c = company({ people: [director("p1", "00000001"), { ...director("p2", "00000002"), ceasedOn: day(2026, 5, 1) }] });
    expect(due(c, "R-MBP1")).toHaveLength(1);
  });

  test("a licence gets a renewal task before its expiry, using its own lead days", () => {
    const lic = { id: "licence0001", active: true, expiryDate: day(2026, 12, 31), renewalLeadDays: null };
    expect(due(company({ licences: [lic] }), "S-LIC")).toEqual(["2026-11-01"]);
    expect(due(company({ licences: [{ ...lic, renewalLeadDays: 90 }] }), "S-LIC")).toEqual(["2026-10-02"]);
    expect(due(company({ licences: [{ ...lic, expiryDate: day(2028, 12, 31) }] }), "S-LIC")).toEqual([]);
  });

  test("a director change event creates DIR-12 due 30 days later", () => {
    const tasks = planEvent(company(), RULES, { id: "event00001", eventType: "DIRECTOR_CHANGE", eventDate: day(2026, 11, 5) });
    expect(tasks.map((t) => [t.ruleCode, iso(t.dueDate)])).toEqual([["E-DIR12", "2026-12-05"]]);
  });

  test("two director changes in a month are two tasks", () => {
    const a = planEvent(company(), RULES, { id: "event00001", eventType: "DIRECTOR_CHANGE", eventDate: day(2026, 11, 5) });
    const b = planEvent(company(), RULES, { id: "event00002", eventType: "DIRECTOR_CHANGE", eventDate: day(2026, 11, 5) });
    expect(a[0].code).not.toBe(b[0].code);
  });
});

describe("re-running", () => {
  test("the same plan twice gives the same task codes, each once", () => {
    const c = company({ flags: ["GST", "TDS", "EPF"], gstins: ["19AAAAA0000A1Z5"] });
    const codes = plan(c, RULES, FY).map((t) => t.code);
    expect(new Set(codes).size).toBe(codes.length);
    expect(plan(c, RULES, FY).map((t) => t.code)).toEqual(codes);
  });

  test("changing one rule's due date moves its tasks and keeps their codes", () => {
    const moved = RULES.map((r) => (r.code === "R-DPT3" ? { ...r, fixedDates: "07-31" } : r));
    const c = company({ borrowings: 500_000 });
    const [before] = plan(c, RULES, FY).filter((t) => t.ruleCode === "R-DPT3");
    const [after] = plan(c, moved, FY).filter((t) => t.ruleCode === "R-DPT3");
    expect([iso(before.dueDate), iso(after.dueDate)]).toEqual(["2026-06-30", "2026-07-31"]);
    expect(after.code).toBe(before.code);
  });

  test("a company that stops being small loses its small-only tasks from the plan", () => {
    const small = new Set(forms(company({ flags: ["SMALL"] })));
    const grown = new Set(forms(company()));
    expect([...small].filter((f) => !grown.has(f)).sort()).toEqual(["R-BM-HS", "R-MGT7A"]);
  });

  test("a switched-off category creates nothing", () => {
    const c = company({ flags: ["GST", "TDS"] });
    const codes = plan(c, RULES, FY, ["ROC", "MEETINGS"]).map((t) => t.ruleCode);
    expect(codes.some((x) => x.startsWith("G-") || x.startsWith("T-"))).toBe(false);
  });
});

describe("the seeded rules are well formed", () => {
  test("codes are unique, conditions parse, fixed dates match the number of periods", () => {
    expect(new Set(RULES.map((r) => r.code)).size).toBe(RULES.length);
    for (const r of RULES) {
      if (r.condition) expect(parseCondition(r.condition), r.code).not.toBeNull();
      if (r.dueBasis === "FIXED") {
        const n = (r.fixedDates ?? "").split(",").length;
        const periods = { ANNUAL: 1, EVERY_3_YEARS: 1, HALF_YEARLY: 2, QUARTERLY: 4, MONTHLY: 12 }[r.frequency as string];
        expect(n === 1 || n === periods, r.code).toBe(true);
      }
    }
  });

  test("internal due date is the due date minus the lead days", () => {
    const [t] = plan(company({ nextAgmDate: day(2026, 9, 30) }), RULES, FY).filter((x) => x.ruleCode === "R-AOC4");
    expect(iso(t.internalDueDate)).toBe("2026-10-20");
  });
});
