// Sign-in (email + password, plus Google when configured) and role checks.
// Anyone can ask for an account on /signup, but it is made switched off: only an account an admin
// has switched on in /settings (or added there, or the seed made) can sign in.
// Client data is confidential, so every page and every action starts with requireUser().
import { cache } from "react";
import { redirect } from "next/navigation";
import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import Credentials from "next-auth/providers/credentials";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import { companyIdsOf } from "@/lib/access";
import type { UserRole } from "@/generated/prisma/enums";

/** Google sign-in is optional: it is offered only when its credentials are in the environment. */
export const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);

const activeUser = async (email: string) => {
  const row = email ? await prisma.user.findUnique({ where: { email: email.toLowerCase() } }) : null;
  return row?.active ? row : null;
};

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [
    ...(googleEnabled ? [Google] : []),
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(c) {
        const row = await activeUser(String(c?.email ?? "").trim());
        // 200 cap: scrypt cost grows with input, don't hash megabytes.
        const password = String(c?.password ?? "").slice(0, 200);
        if (!row?.passwordHash || !verifyPassword(password, row.passwordHash)) return null;
        return { id: row.id, email: row.email, name: row.name };
      },
    }),
  ],
  // Own cookie name: browsers share cookies across ports, so another Auth.js app on the same host
  // would otherwise hand us a session token we cannot decrypt.
  cookies: { sessionToken: { name: "secretariat.session-token" } },
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true; // password already checked in authorize
      // A Google account gets in only if an admin has added that email.
      return Boolean(profile?.email_verified && profile.email && (await activeUser(profile.email)));
    },
  },
});

export type SessionUser = { email: string; name: string; role: UserRole; /** The companies this user may see; null = all. */ companyIds: string[] | null };

export const getUser = cache(async (): Promise<SessionUser | null> => {
  // Local development only: lets the app run before any account exists.
  if (process.env.NODE_ENV !== "production" && process.env.DEV_USER_EMAIL) {
    return { email: process.env.DEV_USER_EMAIL.toLowerCase(), name: "Dev user", role: "ADMIN", companyIds: null };
  }
  const session = await auth();
  // Looked up on every request, so switching an account off takes effect at once.
  const row = await activeUser(session?.user?.email ?? "");
  return row ? { email: row.email, name: row.name, role: row.role, companyIds: companyIdsOf(row) } : null;
});

/** For pages and server actions: sends anyone who is not signed in to the sign-in page. */
export async function requireUser(): Promise<SessionUser> {
  return (await getUser()) ?? redirect("/login");
}

/** Rules, settings and user accounts are for admins. */
export async function requireAdmin(): Promise<SessionUser> {
  const user = await requireUser();
  if (user.role !== "ADMIN") throw new Error("Only an admin can do this.");
  return user;
}
