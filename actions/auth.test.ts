import { beforeEach, expect, test, vi } from "vitest";

const db = vi.hoisted(() => ({ user: { createMany: vi.fn() }, log: { create: vi.fn() } }));
vi.mock("@/lib/prisma", () => ({ prisma: db }));
// next-auth cannot be loaded outside Next (it imports "next/server").
vi.mock("next-auth", () => ({ AuthError: class extends Error {} }));
// Like the real one, redirect() leaves the action by throwing.
vi.mock("next/navigation", () => ({ redirect: (to: string) => { throw new Error(`to ${to}`); } }));
const DONE = "to /login?signedUp=1";
vi.mock("@/lib/auth", () => ({ signIn: vi.fn(), signOut: vi.fn() }));

import { signUp } from "./auth";

const form = (o: Record<string, string>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) fd.append(k, v);
  return fd;
};
const ask = { email: "New@Example.com", name: "New Person", password: "long enough" };

beforeEach(() => vi.clearAllMocks());

test("a sign-up is made switched off, as staff, whatever the form says", async () => {
  db.user.createMany.mockResolvedValue({ count: 1 });
  await expect(signUp(null, form({ ...ask, role: "ADMIN", active: "on" }))).rejects.toThrow(DONE);
  const { data, skipDuplicates } = db.user.createMany.mock.calls[0][0];
  expect(skipDuplicates).toBe(true); // create only: an existing account is never overwritten
  expect(data[0]).toMatchObject({ email: "new@example.com", role: "STAFF", active: false });
  expect(data[0].passwordHash).not.toContain(ask.password);
  expect(db.log.create).toHaveBeenCalledOnce();
});

test("a known email gets the same answer and no log row", async () => {
  db.user.createMany.mockResolvedValue({ count: 0 });
  await expect(signUp(null, form(ask))).rejects.toThrow(DONE);
  expect(db.log.create).not.toHaveBeenCalled();
});

test("a short password is refused before anything is written", async () => {
  const r = await signUp(null, form({ ...ask, password: "short" }));
  expect(r).toEqual({ ok: false, message: "Password must be 8 to 200 characters" });
  expect(db.user.createMany).not.toHaveBeenCalled();
});
