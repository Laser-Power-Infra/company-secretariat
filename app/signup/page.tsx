import Link from "next/link";
import { redirect } from "next/navigation";
import { getUser } from "@/lib/auth";
import { signUp } from "@/actions/auth";
import { ActionForm } from "@/components/action-form";
import { Input } from "@/components/ui";

export default async function SignUpPage() {
  if (await getUser()) redirect("/");
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-center text-xl font-semibold">Create account</h1>
        <p className="mt-1 text-center text-sm text-slate-600">An admin has to switch your account on before you can sign in.</p>
        <ActionForm action={signUp} submit="Create account" reset className="mt-6 grid gap-3">
          <Input name="name" label="Name" required autoComplete="name" wide />
          <Input name="email" label="Email" type="email" required autoComplete="email" wide />
          <Input name="password" label="Password" type="password" required minLength={8} maxLength={200} autoComplete="new-password" hint="8 or more characters." wide />
        </ActionForm>
        <p className="mt-4 text-center text-sm">
          <Link href="/login" className="font-medium text-blue-700 underline">
            Back to sign in
          </Link>
        </p>
      </div>
    </main>
  );
}
