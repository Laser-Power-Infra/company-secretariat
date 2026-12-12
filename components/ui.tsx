// Small shared component set, after the house set in curing-dashboard. Server-safe: no hooks here.
import Link from "next/link";
import { useId, type ComponentProps, type ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// --- Status chips: colour always comes with a text label -------------------------------------------
export type Tone = "red" | "amber" | "blue" | "green" | "grey";
const TONE: Record<Tone, string> = {
  red: "bg-red-100 text-red-800 border-red-200",
  amber: "bg-amber-100 text-amber-900 border-amber-200",
  blue: "bg-sky-100 text-sky-800 border-sky-200",
  green: "bg-green-100 text-green-800 border-green-200",
  grey: "bg-slate-100 text-slate-700 border-slate-200",
};
/** Left bar colour for the same tones (calendar entries, stacked bars). */
export const BAR: Record<Tone, string> = { red: "bg-red-600", amber: "bg-amber-500", blue: "bg-sky-600", green: "bg-green-600", grey: "bg-slate-400" };

export function Chip({ tone = "grey", children }: { tone?: Tone; children: ReactNode }) {
  return <span className={cx("inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap", TONE[tone])}>{children}</span>;
}

// --- Buttons: 44 px tap targets -------------------------------------------------------------------
const BTN = {
  primary: "bg-blue-700 text-white hover:bg-blue-800",
  secondary: "border border-slate-300 bg-white text-slate-900 hover:bg-slate-100",
  danger: "bg-red-700 text-white hover:bg-red-800",
};
export type Variant = keyof typeof BTN;
export const btnClass = (variant: Variant = "primary") =>
  cx(
    "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-4 text-sm font-medium transition-colors",
    "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:opacity-50",
    BTN[variant],
  );
export function LinkButton({ variant, className, ...p }: ComponentProps<typeof Link> & { variant?: Variant }) {
  return <Link {...p} className={cx(btnClass(variant), className)} />;
}

export const PAGE_SIZE = 50;
/** The page number from a URL parameter: 1 for anything missing or odd. */
export const pageOf = (v: string | string[] | undefined) => Math.max(1, Math.floor(Number(Array.isArray(v) ? v[0] : v)) || 1);
/** What to pass to Prisma for that page. */
export const pageArgs = (page: number, size = PAGE_SIZE) => ({ skip: (page - 1) * size, take: size });

/**
 * Paging done by the database: the page number lives in the URL (`name`), the query returns one page and the count.
 * `params` are the page’s other URL parameters, kept on every link. Shows nothing when everything fits on one page.
 */
export function Pager({ path, params = {}, name = "page", hash = "", page, total, size = PAGE_SIZE }: { path: string; params?: Record<string, string>; name?: string; hash?: string; page: number; total: number; size?: number }) {
  const pages = Math.max(1, Math.ceil(total / size));
  if (pages === 1 && page === 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries({ ...params, [name]: p > 1 ? String(p) : "" }).filter(([, v]) => v));
    return `${path}${q.size ? `?${q}` : ""}${hash}`;
  };
  return (
    <nav aria-label="Pages" className="mt-3 flex flex-wrap items-center gap-3 text-sm text-slate-600">
      {page > 1 && <LinkButton variant="secondary" href={href(Math.min(page - 1, pages))}>‹ Previous</LinkButton>}
      <span>{page > pages ? `No page ${page}: there are ${pages}` : `${(page - 1) * size + 1}–${Math.min(page * size, total)} of ${total}`}</span>
      {page < pages && <LinkButton variant="secondary" href={href(page + 1)}>Next ›</LinkButton>}
    </nav>
  );
}

/** Tab strip: `<nav className={SEG}>` with `<Link className={segItem(active)}>` inside. */
export const SEG = "flex w-fit max-w-full items-center gap-1 overflow-x-auto rounded-md border border-slate-200 bg-slate-100 p-1";
export const segItem = (active: boolean) =>
  cx(
    "flex min-h-11 shrink-0 items-center rounded px-3.5 text-sm font-medium whitespace-nowrap focus-visible:outline-2 focus-visible:outline-blue-700 md:min-h-9",
    active ? "bg-white text-slate-900 shadow-sm" : "text-slate-600 hover:text-slate-900",
  );

// --- Layout pieces --------------------------------------------------------------------------------
export function PageHeader({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="text-xl leading-7 font-semibold text-slate-900 md:text-2xl md:leading-8">{title}</h1>
        {sub && <p className="mt-1 text-sm text-slate-600">{sub}</p>}
      </div>
      {children && <div className="flex flex-wrap items-center gap-2">{children}</div>}
    </div>
  );
}

export function Card({ title, sub, children, className }: { title?: ReactNode; sub?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-lg border border-slate-200 bg-white p-4 shadow-sm md:p-5", className)}>
      {title && <h2 className="text-base font-semibold text-slate-900">{title}</h2>}
      {sub && <p className="mt-1 text-sm text-slate-600">{sub}</p>}
      <div className={title ? "mt-3" : undefined}>{children}</div>
    </section>
  );
}

export function EmptyState({ children }: { children: ReactNode }) {
  return <div className="rounded-lg border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-600">{children}</div>;
}

export function Banner({ tone = "amber", children }: { tone?: Tone; children: ReactNode }) {
  return <div role="status" className={cx("mb-4 rounded-md border px-3 py-2 text-sm", TONE[tone])}>{children}</div>;
}

/** A wide table scrolls sideways inside its card, never the page. Use plain <thead>/<tbody>/<tr>/<th>/<td> inside. */
export function Table({ children }: { children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm [&_td]:border-t [&_td]:border-slate-100 [&_td]:px-3 [&_td]:py-2 [&_td]:align-top [&_th]:px-3 [&_th]:py-2 [&_th]:text-xs [&_th]:font-medium [&_th]:whitespace-nowrap [&_th]:text-slate-600">
        {children}
      </table>
    </div>
  );
}

// --- Form fields: every input has a label ---------------------------------------------------------
export const inputClass =
  "block min-h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-base text-slate-900 focus:border-blue-700 focus:outline-none focus:ring-2 focus:ring-blue-700 disabled:bg-slate-100";

/** Label + control + hint. The control is the child and must carry the same id. */
export function Field({ id, label, hint, wide, children }: { id: string; label: string; hint?: ReactNode; wide?: boolean; children: ReactNode }) {
  return (
    <div className={wide ? "sm:col-span-2 lg:col-span-3" : undefined}>
      <label htmlFor={id} className="mb-1 block text-sm font-medium text-slate-800">{label}</label>
      {children}
      {hint && <p className="mt-1 text-xs text-slate-600">{hint}</p>}
    </div>
  );
}

type Common = { name: string; label: string; hint?: ReactNode; wide?: boolean };

// One page holds the same form many times (one per director), so ids come from useId, not from the field name.
export function Input({ name, label, hint, wide, ...p }: Common & Omit<ComponentProps<"input">, "name">) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} wide={wide}>
      <input id={id} name={name} {...p} defaultValue={p.defaultValue ?? ""} className={inputClass} />
    </Field>
  );
}

export function Textarea({ name, label, hint, wide = true, ...p }: Common & Omit<ComponentProps<"textarea">, "name">) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} wide={wide}>
      <textarea id={id} name={name} rows={2} {...p} defaultValue={p.defaultValue ?? ""} className={cx(inputClass, "py-2")} />
    </Field>
  );
}

/** `options` is a { value: label } map, as in lib/constants.ts. `empty` adds a blank first choice. */
export function Select({ name, label, hint, wide, options, empty, ...p }: Common & { options: Record<string, string>; empty?: string } & Omit<ComponentProps<"select">, "name">) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} wide={wide}>
      <select id={id} name={name} {...p} defaultValue={p.defaultValue ?? ""} className={inputClass}>
        {empty !== undefined && <option value="">{empty}</option>}
        {Object.entries(options).map(([value, text]) => (
          <option key={value} value={value}>{text}</option>
        ))}
      </select>
    </Field>
  );
}

export function Checkbox({ name, label, value, defaultChecked }: { name: string; label: string; value?: string; defaultChecked?: boolean }) {
  return (
    <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800">
      <input type="checkbox" name={name} value={value} defaultChecked={defaultChecked} className="size-5 rounded border-slate-300 accent-blue-700" />
      {label}
    </label>
  );
}

/** A group of tick boxes sharing one name: flags, company types, rule groups. */
export function CheckGroup({ name, legend, hint, options, selected }: { name: string; legend: string; hint?: ReactNode; options: Record<string, string>; selected: readonly string[] }) {
  return (
    <fieldset className="sm:col-span-2 lg:col-span-3">
      <legend className="text-sm font-medium text-slate-800">{legend}</legend>
      {hint && <p className="mt-1 text-xs text-slate-600">{hint}</p>}
      <div className="mt-1 grid gap-x-4 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(options).map(([value, text]) => (
          <Checkbox key={value} name={name} value={value} label={text} defaultChecked={selected.includes(value)} />
        ))}
      </div>
    </fieldset>
  );
}

/** The grid every form's fields sit in. */
export const FORM_GRID = "grid gap-4 sm:grid-cols-2 lg:grid-cols-3";

/** Rupees, Indian grouping: 1,00,00,000. */
export const inr = (v: { toString(): string } | number | null | undefined) => (v == null ? "–" : `₹${Number(v.toString()).toLocaleString("en-IN")}`);
