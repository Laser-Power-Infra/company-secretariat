"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLinks({ items }: { items: { href: string; label: string }[] }) {
  const path = usePathname();
  return items.map((i) => {
    // "/tasks" must not light up on "/tasks-x": match the whole segment.
    const active = i.href === "/" ? path === "/" : path === i.href || path.startsWith(`${i.href}/`);
    return (
      <Link
        key={i.href}
        href={i.href}
        aria-current={active ? "page" : undefined}
        // In the phone menu (a <details>): close it once a page is chosen.
        onClick={(e) => e.currentTarget.closest("details")?.removeAttribute("open")}
        className={`flex min-h-11 shrink-0 items-center rounded-md px-3 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-700 md:min-h-9 ${
          active ? "bg-blue-50 text-blue-800" : "text-slate-700 hover:bg-slate-100 hover:text-slate-900"
        }`}
      >
        {i.label}
      </Link>
    );
  });
}
