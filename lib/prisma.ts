// One Prisma client per process; survives Next dev hot reloads.
// Plain Postgres through the pg driver adapter. If the database turns out to be Neon, only this file changes.
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";

const g = globalThis as { __prisma?: PrismaClient };

export const prisma = (g.__prisma ??= new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL }),
}));
