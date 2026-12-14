// Fixed lists and labels. Safe to import from client components: no database, no server code.

export const COMPANY_TYPES = {
  PRIVATE: "Private",
  OPC: "OPC",
  PUBLIC_UNLISTED: "Public unlisted",
  LISTED: "Listed",
  SECTION_8: "Section 8",
  PRODUCER: "Producer",
  LLP: "LLP",
} as const;

// shortcut: flags are a fixed list here; move them to a table when Puja needs to add one herself.
/** What a company does or has. A rule can require or exclude any of these. */
export const FLAGS = {
  SMALL: "Small company",
  GST: "GST registered",
  QRMP: "GST quarterly (QRMP)",
  TDS: "TAN holder (TDS)",
  EPF: "EPF",
  ESI: "ESI",
  PT: "Professional tax",
  FOREIGN_INV: "Foreign investment",
  ODI: "Overseas investment",
  EXPORT: "Exports",
  IMPORT: "Imports",
  MANUFACTURING: "Manufacturing",
  NBFC: "NBFC",
  REAL_ESTATE: "Real estate",
  FOOD: "Food business",
  PHARMA: "Pharma",
  DPIIT: "Startup (DPIIT)",
  CSR: "CSR applies",
  DEMAT: "Demat applies",
  COST_AUDIT: "Cost audit applies",
  SEC_AUDIT: "Secretarial audit applies",
} as const;

export const CATEGORIES = {
  ROC: "ROC",
  MEETINGS: "Meetings",
  EVENT: "Event",
  GST: "GST",
  INCOME_TAX: "Income tax",
  LABOUR: "Labour",
  LICENCE: "Licence",
  FEMA: "FEMA",
} as const;

export const EVENT_TYPES = {
  NEW_COMPANY: "New company incorporated",
  DIRECTOR_CHANGE: "Director or KMP appointed, resigned or redesignated",
  ALLOTMENT: "Allotment of shares",
  CAPITAL_CHANGE: "Increase in authorised capital, MOA or AOA change",
  CHARGE: "Charge created, modified or satisfied",
  OFFICE_SHIFT: "Registered office shift",
  SPECIAL_RESOLUTION: "Special resolution passed",
  NAME_CHANGE: "Change of name or objects",
  SBO_CHANGE: "Change in significant beneficial owner",
  AUDITOR_CHANGE: "Auditor casual vacancy or resignation",
  NON_RESIDENT_ALLOTMENT: "Shares issued to a non-resident",
  NON_RESIDENT_TRANSFER: "Share transfer with a non-resident",
} as const;

export const PERSON_ROLES = {
  DIRECTOR: "Director / designated partner",
  KMP: "KMP",
  AUDITOR: "Statutory auditor",
  TAX_AUDITOR: "Tax auditor",
  ACCOUNTANT: "Accountant",
  CFO: "CFO",
  RTA: "RTA",
  SHAREHOLDER: "Shareholder",
  HR: "HR / payroll",
} as const;

export const TASK_STATUS = {
  NOT_STARTED: "Not started",
  IN_PROGRESS: "In progress",
  WAITING_ON_CLIENT: "Waiting on client",
  READY_TO_FILE: "Ready to file",
  FILED: "Filed",
  NOT_APPLICABLE: "Not applicable",
} as const;

export const MAIL_STATUS = {
  PENDING: "Pending",
  IN_PROGRESS: "In progress",
  DONE: "Done",
  INFO_ONLY: "Info only",
  NOT_RELEVANT: "Not relevant",
  DUPLICATE: "Repeat",
} as const;

export const MAIL_PRIORITY = { HIGH: "High", MEDIUM: "Medium", LOW: "Low" } as const;

export const DOCS_STATUS = { NOT_RECEIVED: "Not received", PARTIAL: "Partial", COMPLETE: "Complete" } as const;

export const FREQUENCIES = {
  ANNUAL: "Annual",
  HALF_YEARLY: "Half-yearly",
  QUARTERLY: "Quarterly",
  MONTHLY: "Monthly",
  EVERY_3_YEARS: "Every 3 years",
  EVENT: "Event",
  EXPIRY: "Expiry",
} as const;

export const DUE_BASES = {
  FY_END: "Financial year end (31 March) + days",
  AGM: "AGM date + days",
  PERIOD_END: "Period end + days",
  FIXED: "Fixed calendar dates",
  EVENT: "Event date + days",
  EXPIRY: "Expiry date + days (use a minus)",
} as const;

export const PER_SUBJECT = {
  NONE: "One task for the company",
  DIRECTOR: "One task per director",
  GSTIN: "One task per GSTIN",
  LICENCE: "One task per licence",
  DSC: "One task per DSC holder",
} as const;

/** Company figures a rule's condition may test. */
export const CONDITION_FIELDS = ["paidUpCapital", "turnoverLastFy", "borrowings", "netWorth", "employeeCount"] as const;

export type ActionState = { ok: boolean; message: string } | null;
