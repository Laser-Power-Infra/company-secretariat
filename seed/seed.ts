/**
 * Database seed. Safe to run many times.
 *
 *   1. Rules (seed/rules.ts). Only rules that do not exist yet are added: a rule Puja has edited is never overwritten.
 *   2. Admin accounts from ADMIN_EMAILS, with SEED_ADMIN_PASSWORD. An existing account is left alone.
 *   3. Only when SEED_SAMPLES=1: the 12 made-up sample companies of Puja's dashboard, for testing.
 *      Never on the live database. After seeding, press "Run engine" on the Rules page to list their filings.
 *
 * Run:  npm run db:seed      (after `npm run db:migrate`)
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient, type CompanyType } from "../generated/prisma/client";
import { hashPassword } from "../lib/password";
import { RULES } from "./rules";

try {
  process.loadEnvFile();
} catch {}

const connectionString = process.env.DIRECT_URL ?? process.env.DATABASE_URL;
if (!connectionString) throw new Error("Set DATABASE_URL in .env");
const prisma = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
const BY = "seed";

async function rules() {
  const r = await prisma.rule.createMany({
    data: RULES.map((x) => ({ ...x, appliesToTypes: x.appliesToTypes as CompanyType[], updatedBy: BY })),
    skipDuplicates: true, // on the unique rule code
  });
  console.log(`Rules: ${r.count} added, ${RULES.length - r.count} already there`);
}

async function admins() {
  const emails = (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const password = process.env.SEED_ADMIN_PASSWORD ?? "";
  if (!emails.length) return console.log("Admins: none (set ADMIN_EMAILS)");
  if (password.length < 8) throw new Error("Set SEED_ADMIN_PASSWORD (8 or more characters) to create the admin accounts");
  const r = await prisma.user.createMany({
    data: emails.map((email) => ({ email, name: email.split("@")[0], role: "ADMIN" as const, passwordHash: hashPassword(password) })),
    skipDuplicates: true,
  });
  console.log(`Admins: ${r.count} added, ${emails.length - r.count} already there`);
}

// Made-up companies covering every type and sector in the rules. Not real clients.
const SAMPLES: { name: string; type: CompanyType; flags: string[]; capital: number; turnover: number; staff: number }[] = [
  { name: "Sample Alpha Pvt Ltd", type: "PRIVATE", flags: ["GST", "TDS", "EPF", "ESI", "MANUFACTURING"], capital: 5e7, turnover: 6e8, staff: 120 },
  { name: "Sample Beta Pvt Ltd", type: "PRIVATE", flags: ["SMALL", "GST", "QRMP", "TDS"], capital: 1e6, turnover: 3e7, staff: 8 },
  { name: "Sample Gamma OPC Pvt Ltd", type: "OPC", flags: ["GST", "TDS"], capital: 1e5, turnover: 9e6, staff: 3 },
  { name: "Sample Delta Ltd", type: "PUBLIC_UNLISTED", flags: ["GST", "TDS", "EPF", "ESI", "MANUFACTURING", "DEMAT", "CSR", "SEC_AUDIT", "COST_AUDIT"], capital: 2e8, turnover: 3e9, staff: 400 },
  { name: "Sample Epsilon LLP", type: "LLP", flags: ["GST", "TDS"], capital: 5e5, turnover: 2e7, staff: 6 },
  { name: "Sample Zeta Pvt Ltd", type: "PRIVATE", flags: ["GST", "TDS", "EPF", "EXPORT"], capital: 2e7, turnover: 2e8, staff: 45 },
  { name: "Sample Eta Pvt Ltd", type: "PRIVATE", flags: ["GST", "TDS", "EPF", "FOREIGN_INV"], capital: 3e7, turnover: 4e8, staff: 60 },
  { name: "Sample Theta Foundation", type: "SECTION_8", flags: ["TDS"], capital: 1e5, turnover: 5e6, staff: 4 },
  { name: "Sample Iota Pvt Ltd", type: "PRIVATE", flags: ["SMALL", "GST", "TDS", "FOOD"], capital: 2e6, turnover: 8e7, staff: 15 },
  { name: "Sample Kappa Pvt Ltd", type: "PRIVATE", flags: ["GST", "TDS", "EPF", "REAL_ESTATE"], capital: 6e7, turnover: 5e8, staff: 30 },
  { name: "Sample Lambda Finance Pvt Ltd", type: "PRIVATE", flags: ["GST", "TDS", "EPF", "NBFC"], capital: 1e8, turnover: 2e8, staff: 25 },
  { name: "Sample Mu Pvt Ltd", type: "PRIVATE", flags: ["SMALL", "GST", "TDS"], capital: 1e6, turnover: 2e7, staff: 5 },
];

async function samples() {
  if (process.env.SEED_SAMPLES !== "1") return console.log("Sample companies: skipped (SEED_SAMPLES is not 1)");
  let added = 0;
  for (const [i, s] of SAMPLES.entries()) {
    const code = `S${String(i + 1).padStart(3, "0")}`; // S001…: cannot collide with real companies (C001…)
    if (await prisma.company.findUnique({ where: { code } })) continue;
    await prisma.company.create({
      data: {
        code,
        name: s.name,
        shortName: s.name.replace(/^Sample /, "").replace(/ (Pvt Ltd|Ltd|LLP)$/, ""),
        type: s.type,
        flags: s.flags,
        status: "ACTIVE",
        paidUpCapital: s.capital,
        turnoverLastFy: s.turnover,
        borrowings: i % 2 ? 0 : s.capital / 2,
        employeeCount: s.staff,
        gstins: s.flags.includes("GST") ? [`19SAMPL${String(i).padStart(4, "0")}A1Z5`] : [],
        updatedBy: BY,
        people: {
          create: [
            { role: "DIRECTOR", name: `Director One (${code})`, din: `9${String(i).padStart(3, "0")}0001`, dscHolder: true, dscExpiry: new Date(Date.UTC(2027, i, 15)), updatedBy: BY },
            { role: "DIRECTOR", name: `Director Two (${code})`, din: `9${String(i).padStart(3, "0")}0002`, updatedBy: BY },
            { role: "ACCOUNTANT", name: `Accountant (${code})`, updatedBy: BY },
          ],
        },
        licences: s.flags.includes("MANUFACTURING") ? { create: [{ type: "Factory licence", state: "West Bengal", expiryDate: new Date(Date.UTC(2026, 11, 31)), updatedBy: BY }] } : undefined,
      },
    });
    added++;
  }
  console.log(`Sample companies: ${added} added, ${SAMPLES.length - added} already there`);
}

async function main() {
  await rules();
  await admins();
  await samples();
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
