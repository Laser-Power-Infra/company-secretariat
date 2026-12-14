import { expect, test } from "vitest";
import { day } from "./dates";
import { companyKey, findRepeat, lateOnArrival, mailOverdue, matchCompany, parseDue, parseReceived, readMail, subjectKey } from "./mail-matters";

test("every spelling of a company seen in the sheet gives one key", () => {
  const spellings = ["A.J. Finance Private Limited", "AJ Finance Pvt Limited", "A.J. FINANCE PRIVATE LIMITED.", "A. J. Finance Private Limited", "A J FINANCE PRIVATE LIMITED", "A.J. Finance Pvt. Ltd."];
  expect(new Set(spellings.map(companyKey))).toEqual(new Set(["AJFINANCEPRIVATELIMITED"]));
  expect(companyKey("Laser Power & Infra Ltd")).toBe(companyKey("LASER POWER AND INFRA LIMITED"));
});

test("a company is matched by name, short name or CIN, else left unmapped", () => {
  const cos = [
    { id: "aj", name: "A.J. Finance Private Limited", shortName: null, cinOrLlpin: "U65999WB1995PTC012345" },
    { id: "uic", name: "UIC Wires Private Limited", shortName: "UIC Wires", cinOrLlpin: null },
  ];
  expect(matchCompany("AJ Finance Pvt Limited", cos)).toBe("aj");
  expect(matchCompany("UIC Wires", cos)).toBe("uic");
  expect(matchCompany("Some notice for CIN u65999wb1995ptc012345", cos)).toBe("aj");
  expect(matchCompany("Ceebuild", cos)).toBeNull();
  expect(matchCompany("", cos)).toBeNull();
});

test("received time: ISO from n8n, IST text and date serials from the sheet", () => {
  expect(parseReceived("2026-01-08T10:22:00.000Z")?.toISOString()).toBe("2026-01-08T10:22:00.000Z");
  expect(parseReceived("2026-01-08T15:52:00+05:30")?.toISOString()).toBe("2026-01-08T10:22:00.000Z");
  // Sheet text is IST wall-clock time.
  expect(parseReceived("19-Dec-2025 11:15")?.toISOString()).toBe("2025-12-19T05:45:00.000Z");
  expect(parseReceived("19-Dec-2025 0:00")?.toISOString()).toBe("2025-12-18T18:30:00.000Z");
  // 46010 = 19 Dec 2025; .46875 of a day = 11:15.
  expect(parseReceived(46010.46875)?.toISOString()).toBe("2025-12-19T05:45:00.000Z");
  expect(parseReceived("46010.46875")?.toISOString()).toBe("2025-12-19T05:45:00.000Z");
  expect(parseReceived("")).toBeNull();
  expect(parseReceived("soon")).toBeNull();
  expect(parseReceived("31-Feb-2026 10:00")).toBeNull();
});

test("due date is a calendar day; blank is empty, rubbish is empty and flagged", () => {
  expect(parseDue("2026-01-07")).toEqual({ date: day(2026, 1, 7), bad: false });
  expect(parseDue("19-Dec-2025 0:00")).toEqual({ date: day(2025, 12, 19), bad: false });
  expect(parseDue(46010)).toEqual({ date: day(2025, 12, 19), bad: false });
  // 20:00 UTC on the 6th is already the 7th in India.
  expect(parseDue("2026-01-06T20:00:00Z")).toEqual({ date: day(2026, 1, 7), bad: false });
  expect(parseDue("")).toEqual({ date: null, bad: false });
  expect(parseDue(null)).toEqual({ date: null, bad: false });
  expect(parseDue("next week")).toEqual({ date: null, bad: true });
});

const body = {
  messageId: "19b9d22796a5d0a9",
  mailbox: "DAfinance311@gmail.com",
  receivedAt: "2026-01-08T10:22:00.000Z",
  from: '"Datasupport" <Datasupport@crifhighmark.com>',
  subject: "CRIF HIGHMARK FORM C - NOTICE FOR SUBMISSION",
  company: "A.J. Finance Private Limited",
  category: "CRIF",
  priority: "High",
  isActionable: true,
  actionRequired: "Submit the credit information data",
  dueDate: "2026-01-07",
  summary: "CRIF High Mark has issued a Form C notice",
  gmailLink: "https://mail.google.com/mail/?authuser=dafinance311@gmail.com#all/19b9d22796a5d0a9",
};

test("a posted mail is read as n8n sends it", () => {
  const { mail } = readMail(body);
  expect(mail).toMatchObject({ messageId: "19b9d22796a5d0a9", mailbox: "dafinance311@gmail.com", priority: "HIGH", actionable: true, dueDate: day(2026, 1, 7), companyRaw: "A.J. Finance Private Limited", source: "n8n", check: [] });
});

test("missing required fields are named; nothing else rejects a mail", () => {
  expect(readMail({ ...body, messageId: " ", subject: undefined }).missing).toEqual(["messageId", "subject"]);
  expect(readMail({ ...body, receivedAt: "whenever" }).missing).toEqual(["receivedAt"]);
  expect(readMail("not an object").missing).toEqual(["body"]);
  // A bad due date or priority is stored empty / Medium and flagged, and an unsafe link is dropped.
  const { mail } = readMail({ ...body, dueDate: "asap", priority: "Urgent", gmailLink: "javascript:alert(1)", summary: "x".repeat(9000) });
  expect(mail).toMatchObject({ dueDate: null, priority: "MEDIUM", gmailLink: "", check: ["due date", "priority"] });
  expect(mail?.summary).toHaveLength(5000);
});

test("information-only mails: from n8n's flag, or the old sheet's Status column", () => {
  expect(readMail({ ...body, isActionable: false }).mail?.actionable).toBe(false);
  expect(readMail({ ...body, isActionable: "false" }).mail?.actionable).toBe(false);
  for (const yes of ["True", "TRUE", 1, "yes", "maybe"]) expect(readMail({ ...body, isActionable: yes }).mail?.actionable).toBe(true);
  expect(readMail({ ...body, isActionable: undefined, status: "Info only", source: "import" }).mail).toMatchObject({ actionable: false, source: "import" });
  expect(readMail({ ...body, isActionable: undefined, status: "Pending" }).mail?.actionable).toBe(true);
});

test("the same notice minutes apart is a repeat; next month's reminder is not", () => {
  expect(subjectKey("RE: FW:  CRIF SSL   Certificate Change")).toBe("crif ssl certificate change");
  const first = { id: "1", mailbox: "dafinance311@gmail.com", companyRaw: "A.J. Finance Private Limited", subject: "CRIF SSL Certificate Change", receivedAt: new Date("2025-12-26T14:17:00Z") };
  const again = { mailbox: first.mailbox, companyRaw: "AJ FINANCE PVT LIMITED", subject: "Fw: crif ssl certificate change", receivedAt: new Date("2025-12-26T14:18:00Z") };
  expect(findRepeat(again, [first])?.id).toBe("1");
  expect(findRepeat({ ...again, receivedAt: new Date("2026-01-26T14:18:00Z") }, [first])).toBeUndefined(); // a month later
  expect(findRepeat({ ...again, mailbox: "other@x.in" }, [first])).toBeUndefined();
  expect(findRepeat({ ...again, companyRaw: "UIC Wires" }, [first])).toBeUndefined();
  expect(findRepeat({ ...again, receivedAt: new Date("2025-12-26T14:00:00Z") }, [first])).toBeUndefined(); // the earlier one is never the repeat
});

test("only open items are overdue; late on arrival compares with the day it came in (IST)", () => {
  const now = day(2026, 1, 10);
  const m = (status: string, dueDate: Date | null) => ({ status, dueDate, receivedAt: new Date("2026-01-08T10:22:00Z") });
  expect(mailOverdue(m("PENDING", day(2026, 1, 9)), now)).toBe(true);
  expect(mailOverdue(m("PENDING", day(2026, 1, 10)), now)).toBe(false);
  expect(mailOverdue(m("PENDING", null), now)).toBe(false);
  expect(mailOverdue(m("INFO_ONLY", day(2025, 12, 27)), now)).toBe(false);
  expect(mailOverdue(m("DONE", day(2026, 1, 1)), now)).toBe(false);
  expect(lateOnArrival(m("PENDING", day(2026, 1, 7)))).toBe(true);
  expect(lateOnArrival(m("PENDING", day(2026, 1, 8)))).toBe(false);
});

test("a body with only the required fields is accepted; an absent optional field is never reported missing", () => {
  expect(readMail({ messageId: "x", mailbox: "a@b.in", subject: "s", receivedAt: "2026-01-08T10:22:00Z" }).mail).toMatchObject({ actionable: true, dueDate: null, priority: "MEDIUM", check: ["priority"] });
  expect(readMail({ messageId: "x" }).missing).toEqual(["mailbox", "subject", "receivedAt"]);
});
