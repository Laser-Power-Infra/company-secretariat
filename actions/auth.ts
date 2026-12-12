"use server";
// Email + password sign-in. A failure goes back to /login?error=credentials.
import { redirect } from "next/navigation";
import { AuthError } from "next-auth";
import { z } from "zod";
import { signIn, signOut } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { f, readForm } from "@/lib/form";
import { log } from "@/lib/log";
import { hashPassword } from "@/lib/password";
import type { ActionState } from "@/lib/constants";

// 200 cap: scrypt cost grows with input. Not trimmed: sign-in checks the password exactly as typed.
const PASSWORD = "must be 8 to 200 characters";
const signUpSchema = z.object({ email: f.text.pipe(z.email("is not a valid email")), name: f.text, password: z.string("is required").min(8, PASSWORD).max(200, PASSWORD) });

/**
 * Anyone can ask for an account. It is made switched off, as staff: an admin switches it on in /settings.
 * shortcut: no rate limit and the email is not verified, add both before this is open to the internet at large.
 */
export async function signUp(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const { data, error } = readForm(signUpSchema, fd);
  if (error) return error;
  const email = data.email.toLowerCase();
  // Create only: an account that already exists, and its password, is never touched.
  // Role and "can sign in" are fixed here, never read from the form.
  const { count } = await prisma.user.createMany({
    data: [{ email, name: data.name, role: "STAFF", active: false, passwordHash: hashPassword(data.password) }],
    skipDuplicates: true,
  });
  if (count) await log({ action: `sign-up request: ${email}`, by: email });
  // The same answer for a new and a known email, so this form cannot be used to find out who has an account.
  redirect("/login?signedUp=1");
}

export async function logIn(form: FormData) {
  try {
    await signIn("credentials", {
      email: String(form.get("email") ?? "").trim().toLowerCase(),
      password: String(form.get("password") ?? ""),
      redirectTo: "/",
    });
  } catch (e) {
    if (e instanceof AuthError) redirect("/login?error=credentials");
    throw e; // the success redirect is thrown too
  }
}

export async function googleLogIn() {
  await signIn("google", { redirectTo: "/" });
}

export async function logOut() {
  await signOut({ redirectTo: "/login" });
}
