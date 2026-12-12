# Compliance register

Tracks every company-law, tax and labour filing for each client company: what is due, which documents are
still missing, what was filed. Rules (forms, due dates, thresholds) are rows in the database, edited on the
Rules page, never in code.

## Set up

1. Copy `.env.example` to `.env` and fill in `DATABASE_URL`, `AUTH_SECRET`, `ADMIN_EMAILS`,
   `SEED_ADMIN_PASSWORD` and `JOBS_API_KEY`.
2. `npm install`
3. `npm run db:deploy` — creates the tables (use `npm run db:migrate` after changing `prisma/schema.prisma`).
4. `npm run db:seed` — adds the rules and the admin accounts. It never overwrites a rule that already exists.
   With `SEED_SAMPLES=1` it also adds 12 made-up companies (codes S001…) for testing. Never on the live database.
5. `npm run dev`, sign in, and press **Run engine** on the Rules page to list the year's filings.

`DEV_USER_EMAIL` skips sign-in on a developer's machine. It is ignored in production.

## How it works

- `lib/engine.ts` decides which rules apply to a company and works out each due date. It has no database
  code and is covered by `lib/engine.test.ts` (Puja's test cases).
- `lib/open-year.ts` writes the engine's answer to the database. `Task.code` is unique, so running it
  again never makes a task twice. It moves the dates of open tasks, never touches a Filed one, and marks
  a task Not applicable (never deletes it) when its rule stops applying.
- Every change, reminder and job run is a row in `Log` (the Audit trail page). Nothing is hard-deleted.
- No PAN, Aadhaar or portal password is stored. Documents stay in Drive; the app keeps links only.

## Scheduled jobs

Any scheduler (n8n, cron) calls these with the header `x-api-key: <JOBS_API_KEY>`:

| When | Call |
|---|---|
| 1 April | `POST /api/jobs/year-opener` |
| Every morning | `POST /api/jobs/daily-reminders` |
| Monday morning | `POST /api/jobs/weekly-digest` |
| Early each month | `POST /api/jobs/event-ask` |

Mail goes out through an n8n webhook (`N8N_MAIL_URL`, `N8N_MAIL_KEY`). Until "reminder wording is approved"
is ticked in Settings, no mail reaches a client: each one goes to the digest email instead.
A reminder whose mail failed is counted in `notSent` and is tried again the next time the job runs that day.

## Checks

`npm run typecheck` · `npm run lint` · `npm test` · `npm run build`
