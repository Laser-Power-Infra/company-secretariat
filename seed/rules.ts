// The rules library, transcribed from the task-mapping tables in "Compliance app: developer guide for Asmita"
// (11 Dec 2026). Puja must confirm every row before go-live. After the first seed she edits them on /rules:
// the seed never overwrites an existing rule.
//
// Where one form has different dates for different companies, that is two rows, not an "if" in code.
import type { EngineRule } from "../lib/engine";

export type SeedRule = EngineRule & {
  form: string;
  title: string;
  inputsNeeded?: string;
  inputOwner?: string;
  ownerRole?: "DIRECTOR" | "AUDITOR" | "TAX_AUDITOR" | "ACCOUNTANT" | "CFO" | "RTA" | "HR";
  signer?: string;
  driveSubfolder?: string;
  penaltyText?: string;
  notes?: string;
};

const COS = ["PRIVATE", "OPC", "PUBLIC_UNLISTED", "LISTED", "SECTION_8", "PRODUCER"]; // every company type except LLP
const NOT_OPC = COS.filter((t) => t !== "OPC");
const MONTHLY_7TH = "07,07,07,07,07,07,07,07,07,07,07,04-30"; // TDS for March is due 30 April

const base = {
  appliesToTypes: [] as string[],
  requiresFlags: [] as string[],
  excludesFlags: [] as string[],
  condition: null,
  dueOffsetDays: 0,
  fixedDates: null,
  internalLeadDays: 10,
  perSubject: "NONE",
  anchorYear: null,
  eventType: null,
  active: true,
  activeFrom: null,
  activeTo: null,
} satisfies Partial<EngineRule>;

type Row = Partial<SeedRule> & Pick<SeedRule, "frequency" | "dueBasis">;
const rule = (code: string, form: string, title: string, category: string, row: Row): SeedRule => ({ ...base, code, form, title, category, ...row });
const event = (code: string, form: string, title: string, eventType: string, days: number, row: Partial<SeedRule> = {}): SeedRule =>
  rule(code, form, title, "EVENT", { frequency: "EVENT", dueBasis: "EVENT", eventType, dueOffsetDays: days, appliesToTypes: COS, driveSubfolder: "ROC Events", ...row });

const MEET = { driveSubfolder: "Board and General Meetings" };
const ROC = { driveSubfolder: "ROC Annual", signer: "Director DSC" };
const LATE = "₹100 a day of delay, no cap";

export const RULES: SeedRule[] = [
  // --- ROC annual and periodic -------------------------------------------------------------------
  rule("R-BM", "Board meeting", "Board meeting (4 a year, gap up to 120 days)", "MEETINGS", {
    appliesToTypes: ["PRIVATE", "PUBLIC_UNLISTED", "LISTED", "PRODUCER"], excludesFlags: ["SMALL"], frequency: "QUARTERLY", dueBasis: "PERIOD_END",
    inputsNeeded: "Agenda items, draft financials, interest disclosures", inputOwner: "Directors, CFO", ownerRole: "CFO", signer: "Chairperson", ...MEET,
  }),
  rule("R-BM-H", "Board meeting", "Board meeting (1 in each half-year)", "MEETINGS", {
    appliesToTypes: ["OPC", "SECTION_8"], frequency: "HALF_YEARLY", dueBasis: "PERIOD_END",
    inputsNeeded: "Agenda items, draft financials, interest disclosures", inputOwner: "Directors, CFO", ownerRole: "CFO", signer: "Chairperson", ...MEET,
  }),
  rule("R-BM-HS", "Board meeting", "Board meeting, small company (1 in each half-year)", "MEETINGS", {
    appliesToTypes: ["PRIVATE"], requiresFlags: ["SMALL"], frequency: "HALF_YEARLY", dueBasis: "PERIOD_END",
    inputsNeeded: "Agenda items, draft financials, interest disclosures", inputOwner: "Directors, CFO", ownerRole: "CFO", signer: "Chairperson", ...MEET,
  }),
  rule("R-AGM", "AGM", "Annual general meeting", "MEETINGS", {
    appliesToTypes: NOT_OPC, frequency: "ANNUAL", dueBasis: "FY_END", dueOffsetDays: 183, // 30 September
    inputsNeeded: "Audited accounts, Board's Report, auditor's report, notice", inputOwner: "CFO, auditor", ownerRole: "CFO", signer: "Board, members", ...MEET,
  }),
  rule("R-AOC4", "AOC-4", "Financial statements (AOC-4, XBRL where applicable)", "ROC", {
    appliesToTypes: NOT_OPC, frequency: "ANNUAL", dueBasis: "AGM", dueOffsetDays: 30, penaltyText: LATE,
    inputsNeeded: "Signed financials, auditor's report and CARO, Board's Report, AOC-2", inputOwner: "CFO, auditor", ownerRole: "CFO", ...ROC, signer: "Director DSC, certifying professional",
  }),
  rule("R-AOC4-OPC", "AOC-4", "Financial statements, OPC (180 days from year end)", "ROC", {
    appliesToTypes: ["OPC"], frequency: "ANNUAL", dueBasis: "FY_END", dueOffsetDays: 180, penaltyText: LATE,
    inputsNeeded: "Signed financials, auditor's report and CARO, Board's Report, AOC-2", inputOwner: "CFO, auditor", ownerRole: "CFO", ...ROC,
  }),
  rule("R-MGT7", "MGT-7", "Annual return", "ROC", {
    appliesToTypes: NOT_OPC, excludesFlags: ["SMALL"], frequency: "ANNUAL", dueBasis: "AGM", dueOffsetDays: 60, penaltyText: LATE,
    inputsNeeded: "Shareholder list, transfers, meeting dates, remuneration", inputOwner: "Company, RTA", ...ROC,
  }),
  rule("R-MGT7A", "MGT-7A", "Annual return, small company", "ROC", {
    appliesToTypes: ["PRIVATE"], requiresFlags: ["SMALL"], frequency: "ANNUAL", dueBasis: "AGM", dueOffsetDays: 60, penaltyText: LATE,
    inputsNeeded: "Shareholder list, transfers, meeting dates, remuneration", inputOwner: "Company, RTA", ...ROC,
  }),
  rule("R-MGT7A-OPC", "MGT-7A", "Annual return, OPC", "ROC", {
    appliesToTypes: ["OPC"], frequency: "ANNUAL", dueBasis: "AGM", dueOffsetDays: 60, penaltyText: LATE, // no AGM: counted from 30 September
    inputsNeeded: "Shareholder list, transfers, meeting dates, remuneration", inputOwner: "Company", ...ROC,
  }),
  rule("R-MGT8", "MGT-8", "Annual return certificate by a practising CS", "ROC", {
    appliesToTypes: COS, condition: "paidUpCapital>=100000000|turnoverLastFy>=500000000", frequency: "ANNUAL", dueBasis: "AGM", dueOffsetDays: 60,
    inputsNeeded: "Registers, minutes, filings of the year", inputOwner: "Company", ...ROC, signer: "Practising CS",
  }),
  rule("R-ADT1", "ADT-1", "Auditor appointment or reappointment", "ROC", {
    appliesToTypes: COS, frequency: "ANNUAL", dueBasis: "AGM", dueOffsetDays: 15, notes: "Only in a year the auditor is appointed or reappointed (every 5 years). Mark Not applicable otherwise.",
    inputsNeeded: "Auditor consent and eligibility, resolution", inputOwner: "Auditor", ownerRole: "AUDITOR", ...ROC,
  }),
  rule("R-DPT3", "DPT-3", "Return of deposits and loans", "ROC", {
    appliesToTypes: COS, condition: "borrowings>0", frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "06-30",
    inputsNeeded: "Loan details, director declarations, auditor certificate if deposits", inputOwner: "CFO, auditor", ownerRole: "CFO", ...ROC,
  }),
  rule("R-MSME1", "MSME-1", "Dues to micro and small vendors over 45 days", "ROC", {
    appliesToTypes: COS, frequency: "HALF_YEARLY", dueBasis: "FIXED", fixedDates: "10-31,04-30",
    inputsNeeded: "Vendor list with Udyam status, overdue amounts", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", ...ROC,
  }),
  rule("R-KYC", "DIR-3 KYC", "Director KYC (every 3 years)", "ROC", {
    frequency: "EVERY_3_YEARS", anchorYear: 2028, dueBasis: "FIXED", fixedDates: "06-30", perSubject: "DIRECTOR",
    inputsNeeded: "Mobile and email OTP, DSC, address proof", inputOwner: "Each director", ownerRole: "DIRECTOR", signer: "Director DSC", driveSubfolder: "Directors and KYC",
  }),
  rule("R-MBP1", "MBP-1 and DIR-8", "Director disclosures at the first board meeting of the year", "ROC", {
    appliesToTypes: COS, frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "06-30", perSubject: "DIRECTOR", notes: "Due at the first board meeting of the financial year; 30 June is the latest that can be.",
    inputsNeeded: "Signed disclosures", inputOwner: "Each director", ownerRole: "DIRECTOR", signer: "Director", driveSubfolder: "Directors and KYC",
  }),
  rule("R-PAS6", "PAS-6", "Reconciliation of share capital audit", "ROC", {
    appliesToTypes: ["PUBLIC_UNLISTED", "PRIVATE"], requiresFlags: ["DEMAT"], frequency: "HALF_YEARLY", dueBasis: "FIXED", fixedDates: "11-29,05-30",
    inputsNeeded: "RTA and depository data", inputOwner: "RTA", ownerRole: "RTA", ...ROC, signer: "Practising CS",
  }),
  rule("R-MR3", "MR-3", "Secretarial audit report", "ROC", {
    appliesToTypes: COS, requiresFlags: ["SEC_AUDIT"], frequency: "ANNUAL", dueBasis: "AGM", dueOffsetDays: 30, notes: "Goes with the Board's Report.",
    inputsNeeded: "Registers, minutes, filings", inputOwner: "Puja / practising CS", ...ROC, signer: "Practising CS",
  }),
  rule("R-CRA4", "CRA-4", "Cost audit report", "ROC", {
    appliesToTypes: COS, requiresFlags: ["COST_AUDIT"], frequency: "ANNUAL", dueBasis: "FY_END", dueOffsetDays: 210, notes: "30 days after the cost audit report, which is due 180 days after year end.",
    inputsNeeded: "Cost audit report", inputOwner: "Cost auditor", ...ROC,
  }),
  rule("R-CSR", "CSR (in AOC-4)", "CSR spend and reporting", "ROC", {
    appliesToTypes: COS, requiresFlags: ["CSR"], frequency: "ANNUAL", dueBasis: "AGM", dueOffsetDays: 30,
    inputsNeeded: "CSR policy, projects, unspent account", inputOwner: "CFO", ownerRole: "CFO", ...ROC, signer: "Board",
  }),
  rule("R-LLP11", "LLP Form 11", "LLP annual return", "ROC", {
    appliesToTypes: ["LLP"], frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "05-30",
    inputsNeeded: "Partner and contribution details", inputOwner: "Designated partners", ownerRole: "DIRECTOR", ...ROC, signer: "DP DSC",
  }),
  rule("R-LLP8", "LLP Form 8", "LLP statement of accounts and solvency", "ROC", {
    appliesToTypes: ["LLP"], frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "10-30",
    inputsNeeded: "Statement of accounts and solvency", inputOwner: "Accountant, auditor", ownerRole: "ACCOUNTANT", ...ROC, signer: "DP DSC",
  }),
  rule("R-OPC", "OPC limit check", "Check OPC paid-up capital and turnover limits", "ROC", {
    appliesToTypes: ["OPC"], frequency: "ANNUAL", dueBasis: "FY_END", dueOffsetDays: 30,
    inputsNeeded: "Latest capital and turnover", inputOwner: "CFO", ownerRole: "CFO", ...ROC, signer: "Puja",
  }),

  // --- ROC event-based ---------------------------------------------------------------------------
  event("E-INC20A", "INC-20A", "Commencement of business", "NEW_COMPANY", 180, { inputsNeeded: "Bank statement with subscription money", inputOwner: "Director", ownerRole: "DIRECTOR" }),
  event("E-DIR12", "DIR-12", "Director or KMP appointed, resigned or redesignated", "DIRECTOR_CHANGE", 30, { inputsNeeded: "DIR-2, DIR-8, MBP-1, resolution, resignation letter", inputOwner: "Director, company" }),
  event("E-PAS3", "PAS-3", "Return of allotment", "ALLOTMENT", 15, { inputsNeeded: "Resolution, allottee list, valuation, bank proof", inputOwner: "Company, valuer" }),
  event("E-SH7", "SH-7, MGT-14", "Increase in authorised capital, MOA or AOA change", "CAPITAL_CHANGE", 30, { inputsNeeded: "Members' resolution, altered MOA and AOA", inputOwner: "Company" }),
  event("E-CHG1", "CHG-1 / CHG-4", "Charge created, modified or satisfied", "CHARGE", 30, { inputsNeeded: "Sanction letter, loan agreement, bank NOC", inputOwner: "CFO, bank", ownerRole: "CFO" }),
  event("E-INC22", "INC-22", "Registered office shift (INC-23 for a state change)", "OFFICE_SHIFT", 30, { inputsNeeded: "Address proof, utility bill, owner NOC", inputOwner: "Company" }),
  event("E-MGT14", "MGT-14", "Special resolution", "SPECIAL_RESOLUTION", 30, { inputsNeeded: "Certified resolution, explanatory statement", inputOwner: "Puja" }),
  event("E-INC24", "INC-24, MGT-14", "Change of name or objects", "NAME_CHANGE", 30, { inputsNeeded: "Members' resolution, altered MOA", inputOwner: "Company" }),
  event("E-BEN2", "BEN-2", "Change in significant beneficial owner", "SBO_CHANGE", 30, { inputsNeeded: "BEN-1 declaration", inputOwner: "Shareholder" }),
  event("E-ADT1", "ADT-1", "Auditor appointed to a casual vacancy", "AUDITOR_CHANGE", 15, { inputsNeeded: "Consent, eligibility", inputOwner: "Auditor", ownerRole: "AUDITOR" }),
  event("E-ADT3", "ADT-3", "Auditor resignation", "AUDITOR_CHANGE", 30, { inputsNeeded: "Resignation reasons", inputOwner: "Auditor", ownerRole: "AUDITOR" }),
  event("E-FCGPR", "FC-GPR", "Shares issued to a non-resident", "NON_RESIDENT_ALLOTMENT", 30, { category: "FEMA", inputsNeeded: "Valuation, investor KYC, FIRC", inputOwner: "Company, AD bank" }),
  event("E-FCTRS", "FC-TRS", "Share transfer with a non-resident", "NON_RESIDENT_TRANSFER", 60, { category: "FEMA", inputsNeeded: "Transfer deed, valuation, FIRC", inputOwner: "Company, AD bank" }),

  // --- Tax, GST, labour and sector (added by flags) ----------------------------------------------
  // Income-tax form numbers follow the Income-tax Act, 2025 from tax year 2026-27; the old numbers are kept in the title.
  rule("T-TDSPAY", "TDS challan", "TDS / TCS deposit", "INCOME_TAX", {
    requiresFlags: ["TDS"], frequency: "MONTHLY", dueBasis: "FIXED", fixedDates: MONTHLY_7TH,
    inputsNeeded: "Payments with section, vendor PAN, salary computation", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "Income Tax and TDS",
  }),
  rule("T-TDSRET", "TDS statements", "TDS statements (Forms 138, 140, 144, 143; earlier 24Q, 26Q, 27Q, 27EQ)", "INCOME_TAX", {
    requiresFlags: ["TDS"], frequency: "QUARTERLY", dueBasis: "FIXED", fixedDates: "07-31,10-31,01-31,05-31",
    inputsNeeded: "Deductee details, challans", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "Income Tax and TDS",
  }),
  rule("T-ADV", "Advance tax", "Advance tax instalment", "INCOME_TAX", {
    frequency: "QUARTERLY", dueBasis: "FIXED", fixedDates: "06-15,09-15,12-15,03-15",
    inputsNeeded: "Profit estimate", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "Income Tax and TDS",
  }),
  rule("T-TAR", "Tax audit report", "Tax audit report (3CA/3CB-3CD)", "INCOME_TAX", {
    condition: "turnoverLastFy>10000000", frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "09-30", notes: "Limit is ₹1 crore, or ₹10 crore when cash dealings are under 5%: raise the condition for such a company.",
    inputsNeeded: "Audited books, FA register, MSME payables", inputOwner: "Tax auditor", ownerRole: "TAX_AUDITOR", driveSubfolder: "Income Tax and TDS",
  }),
  rule("T-3CEB", "Form 3CEB", "Transfer pricing report", "INCOME_TAX", {
    requiresFlags: ["FOREIGN_INV"], frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "10-31",
    inputsNeeded: "Related party transactions, TP study", inputOwner: "Tax auditor", ownerRole: "TAX_AUDITOR", driveSubfolder: "Income Tax and TDS",
  }),
  rule("T-ITR", "ITR", "Income-tax return (ITR-6 company, ITR-5 LLP)", "INCOME_TAX", {
    frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "10-31", notes: "30 November where a transfer pricing report applies.",
    inputsNeeded: "Financials, computation, TDS credits", inputOwner: "Accountant, tax auditor", ownerRole: "ACCOUNTANT", driveSubfolder: "Income Tax and TDS",
  }),
  rule("G-GSTR1", "GSTR-1", "GSTR-1 (monthly)", "GST", {
    requiresFlags: ["GST"], excludesFlags: ["QRMP"], frequency: "MONTHLY", dueBasis: "FIXED", fixedDates: "11", perSubject: "GSTIN",
    inputsNeeded: "Sales register, e-invoice IRNs", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "GST",
  }),
  rule("G-GSTR1-Q", "GSTR-1", "GSTR-1 (quarterly, QRMP)", "GST", {
    requiresFlags: ["GST", "QRMP"], frequency: "QUARTERLY", dueBasis: "FIXED", fixedDates: "13", perSubject: "GSTIN",
    inputsNeeded: "Sales register, e-invoice IRNs", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "GST",
  }),
  rule("G-GSTR3B", "GSTR-3B", "GSTR-3B (monthly)", "GST", {
    requiresFlags: ["GST"], excludesFlags: ["QRMP"], frequency: "MONTHLY", dueBasis: "FIXED", fixedDates: "20", perSubject: "GSTIN",
    inputsNeeded: "Output tax, ITC per GSTR-2B", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "GST",
  }),
  rule("G-GSTR3B-Q", "GSTR-3B", "GSTR-3B (quarterly, QRMP)", "GST", {
    requiresFlags: ["GST", "QRMP"], frequency: "QUARTERLY", dueBasis: "FIXED", fixedDates: "22", perSubject: "GSTIN", notes: "22nd or 24th by state: set the day for the company's state.",
    inputsNeeded: "Output tax, ITC per GSTR-2B", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "GST",
  }),
  rule("G-GSTR9", "GSTR-9 and 9C", "GST annual return and reconciliation", "GST", {
    requiresFlags: ["GST"], condition: "turnoverLastFy>20000000", frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "12-31", perSubject: "GSTIN", notes: "GSTR-9 above ₹2 crore turnover, 9C above ₹5 crore.",
    inputsNeeded: "Year's returns, ITC reconciliation", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "GST",
  }),
  rule("G-LUT", "LUT", "LUT renewal for the next financial year", "GST", {
    requiresFlags: ["GST", "EXPORT"], frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "03-31",
    inputsNeeded: "Prior year exports", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "GST",
  }),
  rule("G-ITC04", "ITC-04", "Job work return", "GST", {
    requiresFlags: ["GST", "MANUFACTURING"], frequency: "HALF_YEARLY", dueBasis: "FIXED", fixedDates: "10-25,04-25",
    inputsNeeded: "Job-work challans", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "GST",
  }),
  rule("L-PF", "EPF ECR", "EPF contribution and return", "LABOUR", {
    requiresFlags: ["EPF"], frequency: "MONTHLY", dueBasis: "FIXED", fixedDates: "15",
    inputsNeeded: "Payroll, UAN, joiners and leavers", inputOwner: "Accountant / HR", ownerRole: "HR", driveSubfolder: "Labour",
  }),
  rule("L-ESI", "ESI", "ESI contribution", "LABOUR", {
    requiresFlags: ["ESI"], frequency: "MONTHLY", dueBasis: "FIXED", fixedDates: "15",
    inputsNeeded: "Payroll for covered staff", inputOwner: "Accountant / HR", ownerRole: "HR", driveSubfolder: "Labour",
  }),
  rule("L-PT", "Professional tax", "Professional tax payment and return", "LABOUR", {
    requiresFlags: ["PT"], frequency: "MONTHLY", dueBasis: "FIXED", fixedDates: "15", active: false, notes: "Due date differs by state. Set the day (and the frequency) for the state, then switch the rule on.",
    inputsNeeded: "Salary slabs", inputOwner: "Accountant", ownerRole: "ACCOUNTANT", driveSubfolder: "Labour",
  }),
  rule("L-POSH", "POSH annual report", "POSH annual report", "LABOUR", {
    condition: "employeeCount>=10", frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "01-31",
    inputsNeeded: "Internal Committee report", inputOwner: "HR", ownerRole: "HR", driveSubfolder: "Labour",
  }),
  rule("F-FLA", "FLA return", "Foreign liabilities and assets return", "FEMA", {
    requiresFlags: ["FOREIGN_INV"], frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "07-15",
    inputsNeeded: "Financials, foreign holdings", inputOwner: "CFO", ownerRole: "CFO",
  }),
  rule("F-FLA-ODI", "FLA return", "Foreign liabilities and assets return (overseas investment only)", "FEMA", {
    requiresFlags: ["ODI"], excludesFlags: ["FOREIGN_INV"], frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "07-15",
    inputsNeeded: "Financials, foreign holdings", inputOwner: "CFO", ownerRole: "CFO",
  }),
  rule("F-ODI", "ODI APR", "Overseas investment annual performance report", "FEMA", {
    requiresFlags: ["ODI"], frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "12-31",
    inputsNeeded: "Overseas entity financials", inputOwner: "CFO", ownerRole: "CFO",
  }),
  rule("S-RBI", "RBI returns", "NBFC returns to RBI", "LICENCE", {
    requiresFlags: ["NBFC"], frequency: "QUARTERLY", dueBasis: "PERIOD_END", dueOffsetDays: 15, active: false, notes: "Dates follow the RBI calendar for the NBFC's category. Set them, then switch the rule on.",
    inputsNeeded: "Loan book, NOF, CRAR", inputOwner: "CFO", ownerRole: "CFO",
  }),
  rule("S-RERA", "RERA quarterly update", "RERA quarterly project update", "LICENCE", {
    requiresFlags: ["REAL_ESTATE"], frequency: "QUARTERLY", dueBasis: "PERIOD_END", dueOffsetDays: 15, notes: "15 days after the quarter; check the state's RERA rules. Form 5 (annual) is not listed separately.",
    inputsNeeded: "Project receipts and costs", inputOwner: "CFO", ownerRole: "CFO",
  }),
  rule("S-FSSAI", "FSSAI annual return", "FSSAI annual return (Form D1)", "LICENCE", {
    requiresFlags: ["FOOD"], frequency: "ANNUAL", dueBasis: "FIXED", fixedDates: "05-31",
    inputsNeeded: "Production and sale quantities", inputOwner: "Company",
  }),
  rule("S-LIC", "Licence renewal", "Licence renewal", "LICENCE", {
    frequency: "EXPIRY", dueBasis: "EXPIRY", dueOffsetDays: -60, perSubject: "LICENCE", notes: "Uses the licence's own renewal lead days when set, else 60 days before expiry.",
    inputsNeeded: "Renewal application, fee", inputOwner: "Company",
  }),
  rule("S-DSC", "DSC renewal", "Digital signature renewal", "LICENCE", {
    frequency: "EXPIRY", dueBasis: "EXPIRY", dueOffsetDays: -30, perSubject: "DSC",
    inputsNeeded: "KYC for new DSC", inputOwner: "Director", ownerRole: "DIRECTOR", driveSubfolder: "Directors and KYC",
  }),
];
