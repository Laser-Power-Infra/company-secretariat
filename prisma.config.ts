// Prisma 7 config: the CLI (migrate, seed, studio) reads the database URL from here, not from schema.prisma.
import { defineConfig } from "prisma/config";

try {
  process.loadEnvFile(); // .env is optional: on a server the variables are already set
} catch {}

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/migrations", seed: "tsx seed/seed.ts" },
  // Empty until the database exists: `prisma generate` must still work without it.
  datasource: { url: process.env.DIRECT_URL ?? process.env.DATABASE_URL ?? "" },
});
