import { redirect } from "next/navigation";
import { getUser, googleEnabled } from "@/lib/auth";
import { googleLogIn, logIn } from "@/actions/auth";
import { btnClass, inputClass } from "@/components/ui";

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await getUser()) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-sm rounded-lg border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-center text-xl font-semibold">Compliance register</h1>
        <p className="mt-1 text-center text-sm text-slate-600">Sign in to continue</p>
        {error && (
          <p role="alert" className="mt-4 text-sm font-medium text-red-700">
            {error === "credentials" ? "Wrong email or password." : "Couldn't sign you in. Only accounts added by an admin can sign in."}
          </p>
        )}
        <form action={logIn} className="mt-6 grid gap-3">
          <label className="text-sm font-medium text-slate-800">
            Email
            <input name="email" type="email" required autoComplete="email" className={`mt-1 ${inputClass}`} />
          </label>
          <label className="text-sm font-medium text-slate-800">
            Password
            <input name="password" type="password" required maxLength={200} autoComplete="current-password" className={`mt-1 ${inputClass}`} />
          </label>
          <button className={`${btnClass()} w-full`}>Sign in</button>
        </form>
        {googleEnabled && (
          <form action={googleLogIn}>
            <button className={`${btnClass("secondary")} mt-3 w-full`}>Sign in with Google</button>
          </form>
        )}
      </div>
    </main>
  );
}
