// Scheduled jobs. The scheduler (n8n or cron on the server) calls these; the app has no timer of its own.
//
//   POST /api/jobs/year-opener       1 April           this year's tasks for every active company
//   POST /api/jobs/daily-reminders   every day 08:00   document requests 30 / 15 / 7 / 1 days before the internal due date
//   POST /api/jobs/weekly-digest     Monday 09:00      overdue and due-this-week list to Puja
//   POST /api/jobs/event-ask         3rd of the month  asks each client whether any event happened
//
// Every call needs the secret JOBS_API_KEY, as   x-api-key: <secret>   or   Authorization: Bearer <secret>.
//   GET   checks the secret only and answers {"auth":"ok"}. It does not run the job.
//   POST  runs the job and answers {"success": true|false, …}. Every run writes a Log row.
import { createHash, timingSafeEqual } from "node:crypto";
import { prisma } from "@/lib/prisma";
import { dailyReminders, eventAsk, weeklyDigest, yearOpener } from "@/lib/jobs";

export const maxDuration = 300;

const JOBS: Record<string, () => Promise<object>> = {
  "year-opener": yearOpener,
  "daily-reminders": dailyReminders,
  "weekly-digest": weeklyDigest,
  "event-ask": eventAsk,
};

const digest = (s: string) => createHash("sha256").update(s).digest();

function allowed(req: Request) {
  const secret = process.env.JOBS_API_KEY;
  const given = req.headers.get("x-api-key") ?? (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  // Hashing first gives equal lengths, so the compare takes the same time for any input.
  return !!secret && timingSafeEqual(digest(given), digest(secret));
}

type Ctx = { params: Promise<{ job: string }> };

export async function GET(req: Request, { params }: Ctx) {
  if (!allowed(req)) return Response.json({ success: false, error: "Unauthorized" }, { status: 401 });
  if (!JOBS[(await params).job]) return Response.json({ success: false, error: "Unknown job" }, { status: 404 });
  return Response.json({ auth: "ok" });
}

export async function POST(req: Request, { params }: Ctx) {
  if (!allowed(req)) return Response.json({ success: false, error: "Unauthorized" }, { status: 401 });
  const name = (await params).job;
  const job = JOBS[name];
  if (!job) return Response.json({ success: false, error: "Unknown job" }, { status: 404 });
  try {
    const result = await job();
    await prisma.log.create({ data: { action: `job ${name} done`, channel: "JOB", changes: result, by: "job" } });
    return Response.json({ success: true, job: name, ...result });
  } catch (e) {
    const error = (e instanceof Error ? e.message : String(e)).slice(0, 1000);
    console.error(`[job ${name}]`, e);
    await prisma.log.create({ data: { action: `job ${name} FAILED`, channel: "JOB", messageText: error, by: "job" } }).catch(() => {});
    return Response.json({ success: false, job: name, error: error.slice(0, 300) }, { status: 500 });
  }
}
