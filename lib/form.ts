// Reading a submitted form with zod. One place, so every action answers a bad form the same way.
import { z } from "zod";
import type { ActionState } from "@/lib/constants";

const blank = (v: unknown) => (typeof v === "string" && v.trim() === "" ? null : v);
// "1,00,000" is how amounts are typed here.
const digits = (v: unknown) => (typeof v === "string" ? blank(v.replace(/,/g, "")) : v);
const num = z.coerce.number("must be a number");
const date = z.coerce.date("is not a valid date");
// A blank required box must be refused here: left to coercion, "" would become 0 or 1 Jan 1970.
const need = <T extends z.ZodType>(inner: T, clean = blank) =>
  z
    .unknown()
    .transform((v, ctx): unknown => {
      const c = clean(v);
      if (c != null) return c;
      ctx.issues.push({ code: "custom", message: "is required", input: v });
      return z.NEVER;
    })
    .pipe(inner as unknown as z.ZodType<z.output<T>, unknown>); // the cast: zod cannot know the cleaned value fits

/** Field types for forms: a blank box is "no value", never an empty string or 0. */
export const f = {
  text: need(z.string().trim().max(2000)),
  optText: z.preprocess(blank, z.string().trim().max(5000).nullable()).default(null),
  email: z.preprocess(blank, z.email("is not a valid email").transform((s) => s.toLowerCase()).nullable()).default(null),
  url: z.preprocess(blank, z.url("must be a full link starting with https://").nullable()).default(null),
  date: need(date),
  optDate: z.preprocess(blank, date.nullable()).default(null),
  int: need(num.int("must be a whole number"), digits),
  optInt: z.preprocess(digits, num.int("must be a whole number").nullable()).default(null),
  money: need(num.min(0, "cannot be negative"), digits),
  optMoney: z.preprocess(digits, num.min(0, "cannot be negative").nullable()).default(null),
  bool: z.preprocess((v) => v === "on" || v === "true", z.boolean()),
  /** Comma or new-line separated list: "19AAA…, 27AAA…" */
  list: z.preprocess((v) => String(v ?? "").split(/[,\n]/).map((s) => s.trim()).filter(Boolean), z.array(z.string())),
};

/**
 * Read a form. `many` names the fields that are groups of checkboxes (flags, company types).
 * Returns the typed data, or the ActionState to hand straight back to the form.
 */
export function readForm<S extends z.ZodType>(schema: S, fd: FormData, many: string[] = []): { data: z.output<S>; error?: undefined } | { data?: undefined; error: NonNullable<ActionState> } {
  const raw: Record<string, unknown> = Object.fromEntries(fd);
  for (const k of many) raw[k] = fd.getAll(k).map(String);
  const r = schema.safeParse(raw);
  if (r.success) return { data: r.data };
  const message = r.error.issues.map((i) => `${label(String(i.path[0] ?? "Form"))} ${i.message}`).join(". ");
  return { error: { ok: false, message } };
}

/** paidUpCapital → "Paid up capital" */
const label = (key: string) => key.replace(/([A-Z])/g, " $1").toLowerCase().replace(/^./, (c) => c.toUpperCase());
