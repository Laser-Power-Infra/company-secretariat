// Shared shell: top bar with the user, left nav on desktop, a menu button on a phone.
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import { logOut } from "@/actions/auth";
import { NavLinks } from "@/components/nav";
import { btnClass } from "@/components/ui";

const NAV = [
  { href: "/", label: "Dashboard" },
  { href: "/tasks", label: "Tasks" },
  { href: "/mail", label: "Mail matters" },
  { href: "/companies", label: "Companies" },
  { href: "/papers", label: "Papers" },
  { href: "/events", label: "Events" },
  { href: "/rules", label: "Rules" },
  { href: "/log", label: "Audit trail" },
  { href: "/settings", label: "Settings" },
];

export default async function AppLayout({ children }: LayoutProps<"/">) {
  const user = await requireUser();
  const signOut = (
    <form action={logOut}>
      <button className={`${btnClass("secondary")} md:min-h-9`} title={user.email}>
        {user.name} · Sign out
      </button>
    </form>
  );
  return (
    <div className="flex h-dvh flex-col overflow-hidden print:h-auto print:overflow-visible">
      <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:bg-white focus:p-2">Skip to content</a>
      <header className="relative z-30 flex shrink-0 items-center gap-3 border-b border-slate-200 bg-white px-4 py-2.5 md:px-6">
        <Link href="/" className="text-base font-semibold text-slate-900">Compliance register</Link>
        <div className="ml-auto hidden md:block">{signOut}</div>
        <details className="ml-auto md:hidden">
          <summary className={`${btnClass("secondary")} cursor-pointer list-none [&::-webkit-details-marker]:hidden`}>Menu</summary>
          <div className="absolute inset-x-0 top-full z-40 flex flex-col gap-3 border-b border-slate-200 bg-white p-4 shadow-lg">
            <nav aria-label="Main" className="flex flex-col gap-1">
              <NavLinks items={NAV} />
            </nav>
            {signOut}
          </div>
        </details>
      </header>
      <div className="flex min-h-0 flex-1">
        <nav aria-label="Main" className="hidden w-52 shrink-0 flex-col gap-1 overflow-y-auto border-r border-slate-200 bg-white p-3 md:flex print:hidden">
          <NavLinks items={NAV} />
        </nav>
        <main id="main" className="min-w-0 flex-1 overflow-y-auto p-4 md:p-6 print:overflow-visible">{children}</main>
      </div>
    </div>
  );
}
