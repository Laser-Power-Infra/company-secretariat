# Compliance app: developer guide and workflow

Dec 11, 2026 · @Someone

This guide is the build brief for the compliance app that tracks every statutory filing for 10 to 20 client companies. It covers the data model, the data sources from each company, the step-by-step workflow, the compliance mapping and the automations, so a developer can build version 1 on Google Sheets, Drive, Gmail, Calendar and n8n.

## Overview

The app onboards each company once, works out every compliance that applies to it from its company type, nature of business and events, puts the due dates on a calendar, chases the documents, records the filing and shows one dashboard. Version 1 needs no new software: Google Sheets is the database, Drive holds documents, Gmail and Calendar handle reminders and n8n runs the automations.

Reference material, all owned by Puja:

| Item | What it holds | Link |
| --- | --- | --- |
| Roles, responsibilities and inputs | Company types, business types, roles, onboarding master data, ROC annual and event forms, meetings and registers, income tax, GST, labour and FEMA inputs | [Open the doc](https://claude.ai/artifact/ATDi7Wcp7TYjxdjb14uWqc) |
| Visual development plan | Seven-station route, modules, data model, automations, rules matrix, 8-week roadmap | [Open the plan](https://claude.ai/artifact/6eandqSynRnLDYPinFuso7) |
| Compliance dashboard (sample data) | Status by company, due-date calendar, overdue and upcoming filings, document status | [Open the dashboard](https://claude.ai/artifact/KjUNSz72mqWzDovkZzvJ5C) |

All company names and tasks in the dashboard are sample data. No real client list has been loaded yet.

## Components

Seven modules, each small enough to build and test on its own. Every module reads from or writes to the one Sheets workbook, so the workbook is the contract between them.

| Module | Runs on | Owns | Reads | Writes |
| --- | --- | --- | --- | --- |
| Client master | Google Sheets | Companies, Directors, Licences tabs | Onboarding form | Companies, Directors, Licences |
| Rules library | Google Sheets | Rules tab | Roles and inputs doc | Rules |
| Compliance engine | n8n | Task creation | Companies, Rules, Events | Tasks, Log |
| Calendar and reminders | n8n, Google Calendar, Gmail | Due-date events and emails | Tasks, Companies, Directors | Calendar events, Log |
| Document vault | Google Drive, n8n | Folder tree per company, FY and compliance | Tasks | Documents, Tasks.docs\_status |
| Filing register | Google Sheets, Drive | Filing evidence | Tasks | Filings, Tasks.status |
| Dashboard and audit trail | Claude dashboard now; Looker Studio optional | Read-only views | Tasks, Companies, Documents, Log | Nothing |

Drive folder convention: `Clients / <company_id> <short name> / FY 2026-27 / <area> / <form> <period>`. Example: `Clients / C003 Gamma / FY 2026-27 / ROC / AOC-4 FY 2025-26`.

## Data model

Rules are written once and reused; a Task is one compliance, for one company, for one period. One workbook, ten tabs. Keys are text ids so rows can be sorted without breaking links.

| Tab | Key | Columns |
| --- | --- | --- |
| Companies | company\_id (C001) | name, short\_name, CIN or LLPIN, company\_type, small\_company (Y/N), listed (Y/N), foreign\_owned (Y/N), nic\_code, business\_flags (comma list: manufacturing, trading, services, exports, nbfc, real\_estate, food, pharma, startup), incorporation\_date, fy\_end, roc\_jurisdiction, paid\_up\_capital, turnover\_last\_fy, borrowings, employees, gst\_frequency (monthly / QRMP), agm\_date, auditor\_name, auditor\_term\_end, drive\_folder\_url, client\_contact\_email, accountant\_email, active (Y/N) |
| Directors | din | company\_id, name, designation, appointed\_on, ceased\_on, email, mobile, dsc\_holder (Y/N), dsc\_expiry, kyc\_last\_done, mbp1\_received\_fy, dir8\_received\_fy |
| Licences | licence\_id | company\_id, licence\_type (GST, PT, PF, ESI, Factory, FSSAI, RERA, RBI CoR, IEC, LUT, Pollution CTO, Drug), number, state, issued\_on, expiry\_date, renewal\_lead\_days |
| Rules | rule\_id (R-AOC4) | form, compliance, area (ROC, Meetings, Event, GST, Income tax, Labour, Licence, FEMA), applies\_to\_types, requires\_flags, condition (text plus machine test), period (annual, half-yearly, quarterly, monthly, event), due\_formula, internal\_lead\_days, documents\_needed, provided\_by, penalty, law\_reference, active\_from, active\_to |
| Tasks | task\_id (T-C003-AOC4-FY26) | company\_id, rule\_id, form, period, due\_date, internal\_due\_date, status (Not started, In progress, Waiting on client, Ready to file, Filed, Not applicable), docs\_status (Not received, Partial, Complete), waiting\_on, owner, srn, filed\_on, notes, created\_by (engine / manual) |
| Documents | doc\_id | task\_id, company\_id, file\_name, drive\_url, received\_on, received\_from, verified\_by, verified\_on |
| Filings | task\_id | srn\_or\_ack, filed\_on, fees\_paid, late\_fee, challan\_url, acknowledgement\_url |
| Events | event\_id | company\_id, event\_type (director change, allotment, charge, office shift, name change, capital increase, auditor change, SBO change), event\_date, reported\_on, details, tasks\_created (Y/N) |
| Log | log\_id | timestamp, company\_id, task\_id, action (created, reminder sent, document received, status change, filed), channel (email, manual, WhatsApp copied), message\_text, by |
| Settings | key | reminder\_days (30,15,7,1), puja\_email, holiday\_list, current\_fy, dashboard\_refresh |

Status rules the engine and the dashboard both use: a task is Overdue when due\_date is before today and status is not Filed or Not applicable. It is Due soon when due\_date is within 30 days.

## Data sources

Every company feeds the app from the same set of sources; only the business flags change which ones apply. The real client list is not loaded yet, so the per-company register below is the template to fill at onboarding.

### Sources common to every company

| Source | Data taken | Who provides | How often | Lands in |
| --- | --- | --- | --- | --- |
| MCA V3 master data | CIN, type, incorporation date, ROC, capital, directors and DINs, past SRNs, charges | Puja (portal lookup) | Onboarding, then after each filing | Companies, Directors, Filings |
| Certificate of incorporation, MOA, AOA | Constitution, objects, authorised capital | Company | Onboarding; on alteration | Documents (Constitution folder) |
| Director KYC pack | PAN, Aadhaar, address, email, mobile, DSC expiry, MBP-1, DIR-8 | Each director | Onboarding; each April; on change | Directors |
| Register of members and SBO declarations | Shareholders, holdings, BEN-1 | Company or RTA | Onboarding; on transfer or allotment | Companies, Documents |
| Audited financial statements | Balance sheet, P&L, cash flow, notes, turnover, paid-up capital, borrowings | CFO and statutory auditor | Yearly, by internal deadline 31 August | Documents; Companies.turnover\_last\_fy |
| Auditor's report, CARO, consent letters | Audit report, ADT-1 consent and eligibility | Statutory auditor | Yearly; on appointment | Documents |
| Board and general meeting records | Notices, agendas, minutes, attendance, resolutions | Puja drafts, company signs | Each meeting | Documents; Tasks (meetings) |
| Accounting system export | Sales and purchase registers, vendor MSME status, loans, related party list | Client accountant | Monthly (GST, TDS); half-yearly (MSME-1); yearly (DPT-3) | Documents |
| GST portal | GSTIN, filing frequency, GSTR-1, 3B, 9 acknowledgements | Accountant or Puja | Monthly or quarterly | Licences, Filings |
| Income tax and TRACES | TAN, TDS challans, 24Q/26Q acknowledgements, ITR, tax audit report | Accountant or tax auditor | Monthly and quarterly; yearly | Filings, Documents |
| Payroll | Employee count, PF/ESI challans, PT | HR or payroll | Monthly | Filings |
| Bank documents | Sanction letters, charge documents, bank proof of share money | CFO | On event | Events, Documents |
| Event confirmation | Whether any director change, allotment, charge, office shift happened this month | Client contact | Monthly, by the 5th | Events |

### Extra sources by business flag

| Flag | Extra source | Lands in |
| --- | --- | --- |
| Manufacturing | Factory licence, Pollution Board CTO, cost records, job-work challans | Licences, Documents |
| Exports or imports | IEC, LUT, shipping bills, bank realisation certificates, EDPMS | Licences, Documents |
| Foreign investment | FC-GPR, FC-TRS, FLA return, valuation reports, AD bank letters | Events, Filings |
| NBFC | RBI CoR, loan book, NOF, capital adequacy, auditor certificate | Licences, Documents |
| Real estate | RERA registration, project receipts and costs, escrow statements | Licences, Documents |
| Food business | FSSAI licence, production and sales quantities | Licences, Documents |
| Section 8 | Licence, 12A/80G orders, CSR-1, FCRA registration | Licences |
| LLP | LLPIN, LLP agreement, partner contributions, Form 3 and 4 history | Companies, Documents |

### Per-company register (fill at onboarding)

| company\_id | Company | Type | Business flags | Client contact | Accountant | Auditor | Drive folder |
| --- | --- | --- | --- | --- | --- | --- | --- |
| C001 | (to be filled) |  |  |  |  |  |  |
| C002 | (to be filled) |  |  |  |  |  |  |
| C003 | (to be filled) |  |  |  |  |  |  |

The sample dashboard uses 12 made-up companies (Sample Alpha to Sample Mu) covering private, small, OPC, public unlisted, LLP, Section 8, NBFC, real estate, food, export and foreign-owned cases, so every rule path can be tested before real data goes in. The sample file is [sample\_tasks.csv in the dashboard](https://claude.ai/artifact/KjUNSz72mqWzDovkZzvJ5C).

## Workflow

Every compliance travels the same ten steps. Steps 1 and 2 happen once per company; steps 3 to 9 repeat for every task; step 10 runs at each year end. Puja reviews at steps 1, 6 and 7; everything else is automated or done by the client.

1. **Onboard the company (Puja).** Create the Companies row with company\_type, small\_company, foreign\_owned and business\_flags. Add every director to Directors and every registration to Licences. Create the Drive folder tree. Check the master data against MCA V3.
2. **Map compliances (engine).** The engine reads the company's type and flags, selects every active Rule whose applies\_to\_types and requires\_flags match and whose condition passes (for example MGT-8 only when paid-up capital is 10 crore or more or turnover 50 crore or more).
3. **Create tasks with dates (engine).** For each matched rule and each period in the financial year, the engine computes due\_date from due\_formula and the company's AGM date or FY end, sets internal\_due\_date = due\_date minus internal\_lead\_days, and writes a Task row with status Not started. Duplicate task\_ids are skipped, so re-running is safe.
4. **Capture events (client, then engine).** On the 5th of each month the client confirms whether any event happened. A reported event creates an Events row; the engine then creates the event's tasks (for example DIR-12 within 30 days of a director appointment, PAS-3 within 15 days of an allotment) and these join the flow at step 5.
5. **Remind and request documents (automation).** At 30, 15, 7 and 1 days before internal\_due\_date, an email goes to the client contact listing the exact documents\_needed for each task and the Drive upload link. A copy of the text is saved in Log so it can be pasted into WhatsApp by hand.
6. **Collect and verify documents (client uploads, Puja verifies).** Uploads to the task's Drive folder create Documents rows and move docs\_status to Partial. Puja checks each file; when all are verified, docs\_status becomes Complete and status becomes Ready to file. A rejected file goes back to step 5 with a note.
7. **Prepare and get approvals (Puja and company).** Draft resolutions, minutes, forms; get board approval and director DSC signatures. waiting\_on shows who holds the task (Directors, Auditor, Client accountant).
8. **File (Puja).** File on MCA, GST, TRACES or the relevant portal.
9. **Record the filing (Puja, then automation).** Enter SRN or acknowledgement, filed\_on, fees and late fee in Filings and upload the challan. The task moves to Filed, the Calendar event is marked done and the Log gets an entry. The dashboard updates on its next refresh.
10. **Close the year (engine and Puja).** After the AGM, re-test thresholds from the audited figures (small company, MGT-8, CSR, secretarial audit, cost audit), update Companies, then run the year opener to create next year's tasks.

A weekly overdue digest every Monday sends Puja one email listing overdue tasks and tasks due in 7 days, grouped by company.

## Compliance mapping

Company type sets the base list, business flags add to it, and events add one-off tasks. These are the seed rows of the Rules tab for a 31 March year end; the full inputs for each are in the [roles and inputs doc](https://claude.ai/artifact/ATDi7Wcp7TYjxdjb14uWqc). Due dates are statutory; MCA and CBDT extensions are applied by editing the Rule row, not the code.

### Base rules by company type

| rule\_id | Form | Applies to | Period | due\_formula |
| --- | --- | --- | --- | --- |
| R-AGM | AGM | Private, Small, Public, Section 8 | Annual | fy\_end + 6 months (30 Sep) |
| R-AOC4 | AOC-4 / XBRL / CFS | All companies except LLP | Annual | agm\_date + 30 days; OPC: fy\_end + 180 days |
| R-MGT7 | MGT-7 | Private (not small), Public, Section 8 | Annual | agm\_date + 60 days |
| R-MGT7A | MGT-7A | OPC, Small | Annual | agm\_date + 60 days |
| R-ADT1 | ADT-1 | All companies on appointment year | Event / every 5 years | agm\_date + 15 days |
| R-MSME1 | MSME-1 | Companies with MSME vendor dues over 45 days | Half-yearly | 31 Oct and 30 Apr |
| R-DPT3 | DPT-3 | All companies with loans or deposits | Annual | 30 Jun |
| R-DIRKYC | DIR-3 KYC | Every director | Every 3 years; within 30 days of change | 30 Jun of KYC year |
| R-BM | Board meeting | Private, Public: 4 a year, gap up to 120 days. Small, OPC: 1 each half | Quarterly or half-yearly | end of quarter or half |
| R-MBP1 | MBP-1, DIR-8 | Every director | Annual | first board meeting of FY |
| R-PAS6 | PAS-6 | Public unlisted; private non-small once demat applies | Half-yearly | 30 May, 29 Nov |
| R-MGT8 | MGT-8 certificate | Paid-up 10 cr or more, or turnover 50 cr or more | Annual | with MGT-7 |
| R-MR3 | MR-3 secretarial audit | Public above thresholds; listed | Annual | with Board's Report |
| R-LLP11 | Form 11 | LLP | Annual | 30 May |
| R-LLP8 | Form 8 | LLP | Annual | 30 Oct |

### Rules added by business flag

| Flag | Rules added | Due |
| --- | --- | --- |
| GST registered | GSTR-1, GSTR-3B (monthly or QRMP), GSTR-9, GSTR-9C above threshold | 11th, 20th; 31 Dec |
| TAN holder | TDS deposit, 24Q/26Q/27Q, Form 16/16A, advance tax | 7th; 31 Jul, 31 Oct, 31 Jan, 31 May; 15 Jun, Sep, Dec, Mar |
| Employees (PF/ESI) | PF and ESI challans, ESI half-yearly return, PT | 15th of month |
| Manufacturing | Factory licence renewal, Pollution CTO renewal, CRA-2 and CRA-4 above threshold, ITC-04 | Licence expiry; CRA-4 30 days after report |
| Exports | LUT renewal, EDPMS clearance | 31 Mar |
| Foreign investment | FC-GPR, FC-TRS, FLA return, Form 3CEB | 30 days of allotment; 15 Jul; tax audit date |
| NBFC | RBI quarterly and annual returns, auditor certificate | Per RBI calendar |
| Real estate | RERA quarterly update, annual Form 5 | 15 days after quarter |
| Food | FSSAI annual return, licence renewal | 31 May; licence expiry |
| Section 8 | 12A/80G compliance, CSR-1 if receiving CSR funds | As per orders |

### Event rules

| Event | Forms created | Due |
| --- | --- | --- |
| Director or KMP appointed, resigned or redesignated | DIR-12 (DIR-11 optional) | event\_date + 30 days |
| Share allotment | PAS-3; SH-7 and MGT-14 if needed | + 15 days; + 30 days |
| Increase in authorised capital, MOA or AOA change | SH-7, MGT-14 | + 30 days |
| Charge created, modified or satisfied | CHG-1 / CHG-4 | + 30 days |
| Registered office shift | INC-22; MGT-14 and INC-23 for state change | + 30 days |
| Change of name or objects | INC-24, MGT-14 | + 30 days |
| SBO change | BEN-2 | + 30 days of BEN-1 |
| Auditor casual vacancy or resignation | ADT-1 / ADT-3 | + 15 / + 30 days |
| New company | INC-20A | incorporation + 180 days |

Thresholds (small company, MGT-8, CSR, cost audit, secretarial audit) are re-tested every year from audited figures at step 10.

## Automations

Five n8n workflows do the chasing. All email goes from Puja's Gmail; nothing is sent on WhatsApp automatically, and no WhatsApp integration is to be built.

| Workflow | Trigger | Steps | Output |
| --- | --- | --- | --- |
| 1. Year opener and engine | Manual run, or a Companies or Rules row changes | Read Companies and active Rules; match type, flags and conditions; compute due dates for every period; upsert Tasks by task\_id | New Tasks rows; Calendar events per task; Log entries |
| 2. Daily reminder | Every day 8:00 IST | Find open tasks whose internal\_due\_date is 30, 15, 7 or 1 days away; group by company; build one email per client listing forms and documents\_needed with Drive links | Gmail to client contact (cc Puja); Log rows with message\_text |
| 3. Document intake | New file in any Clients task folder (Drive trigger) | Match folder to task\_id; add Documents row; set docs\_status to Partial; notify Puja | Documents row; Tasks.docs\_status; Log |
| 4. Event capture | Monthly email on the 3rd asking for events; form or reply logged by Puja | Write Events row; create event tasks from event Rules | Events and Tasks rows |
| 5. Weekly overdue digest | Monday 9:00 IST | Read Tasks; list Overdue and due in 7 days by company | One Gmail to Puja |

Build notes:

- Use the n8n Google Sheets node with a service account or Puja's OAuth; keep sheet ids in n8n credentials or Settings, not in node text.
- Every workflow writes a Log row, so the audit trail is complete without extra work.
- Upsert Tasks by task\_id so a re-run never creates duplicates.
- Dates are computed in IST and stored as YYYY-MM-DD text.
- Test against the 12 sample companies before loading real clients.

## Dashboard

The [compliance dashboard](https://claude.ai/artifact/KjUNSz72mqWzDovkZzvJ5C) reads one table of tasks and works out every state against today's date, so it stays correct without anyone editing it. It currently runs on a sample CSV with 180 made-up tasks for 12 fictional companies.

| Panel | Shows | Calculation |
| --- | --- | --- |
| Headline counts | Overdue, due in 30 days, open tasks missing documents, filed | Overdue = due\_date before today and status not Filed; Due in 30 days = open and due within 30 days; Docs pending = open and docs\_status not Complete |
| Status by company | One row per company: status, overdue, due in 30 days, open, next due, docs pending | At risk if any overdue; Watch if more than 3 open tasks lack documents; else On track |
| Due-date calendar | Month grid with each day's filings, colored by state; previous and next month | Grouped by due\_date |
| Overdue and upcoming filings | Table with Overdue, Next 30 days, All open and Filed views | Sorted by due date |
| Document status | Stacked bar per company of open tasks by Complete, Partial, Not received, plus a chase list | Open tasks only; chase list = overdue or due in 30 days with documents not complete |

Filters for company and area (ROC, Meetings, Event, GST, Income tax, Labour, Licence) apply to every panel.

To connect real data, the dashboard needs a table with these columns, one row per task: task\_id, company, company\_type, business, area, form, compliance, period, due\_date (YYYY-MM-DD), status, docs\_status, docs\_needed, waiting\_on, filed\_on. A Google Sheets view of Tasks joined to Companies with exactly these headers can replace the sample file, either as a live query or as a CSV export refreshed daily.

## Build plan and acceptance

Eight weeks in four phases, each ending with something usable on real clients. Pilot on 2 or 3 companies before loading all of them.

| Phase | Weeks | Deliver | Done when |
| --- | --- | --- | --- |
| 1. Foundation | 1 to 2 | Sheets workbook with all ten tabs and validation; Drive folder tree; Rules tab seeded from this guide | All 12 sample companies onboarded; Rules match the mapping tables above |
| 2. Engine and calendar | 3 to 4 | Workflow 1; Calendar events | Re-running creates no duplicates; every sample company gets the expected tasks and dates |
| 3. Reminders and documents | 5 to 6 | Workflows 2, 3 and 4 | Reminder emails list the right documents; a Drive upload updates docs\_status within 5 minutes |
| 4. Dashboard and go-live | 7 to 8 | Dashboard on real Tasks; workflow 5; pilot companies live | Dashboard numbers match a manual count of the Tasks tab; Puja signs off |

Acceptance checks for every phase:

- [ ] An OPC gets MGT-7A and AOC-4 at 180 days, and no AGM task
- [ ] An LLP gets Form 8 and Form 11 and no company forms
- [ ] A small company gets 2 board meetings a year, not 4
- [ ] A director appointment event creates DIR-12 due in 30 days
- [ ] A task past its due date and not filed shows as Overdue on the dashboard
- [ ] Every action writes a Log row

### Open questions for Puja

- Which clients are not private limited, and which business flags apply to each?
- Does Puja file GST, TDS and payroll returns herself, or only ROC? This decides whether those rules create tasks or only reminders.
- Where are client documents kept today, and should they be moved into the new Drive tree?
- Which Google account should own the workbook, Drive tree and n8n credentials?
