import { expect, test } from "vitest";
import { z } from "zod";
import { f, readForm } from "./form";

const schema = z.object({ name: f.text, capital: f.money, staff: f.optInt, agm: f.optDate, on: f.date, mail: f.email, flags: z.array(z.string()), small: f.bool });
const form = (o: Record<string, string | string[]>) => {
  const fd = new FormData();
  for (const [k, v] of Object.entries(o)) for (const x of [v].flat()) fd.append(k, x);
  return fd;
};

test("a filled form comes back typed; blank optional boxes are null, not 0 or an empty string", () => {
  const r = readForm(schema, form({ name: " Acme ", capital: "1,00,000", staff: "", agm: "", on: "2026-09-30", mail: "", flags: ["GST", "TDS"] }), ["flags"]);
  expect(r.data).toEqual({ name: "Acme", capital: 100000, staff: null, agm: null, on: new Date("2026-09-30"), mail: null, flags: ["GST", "TDS"], small: false });
});

test("a blank required amount or date is refused, never read as 0 or 1970", () => {
  const r = readForm(schema, form({ name: "Acme", capital: "", on: "", flags: [] }), ["flags"]);
  expect(r.error?.message).toContain("Capital is required");
  expect(r.error?.message).toContain("On is required");
});

test("wrong values name the field", () => {
  const r = readForm(schema, form({ name: "", capital: "abc", on: "2026-09-30", mail: "x" }), ["flags"]);
  expect(r.error?.message).toMatch(/Name is required/);
  expect(r.error?.message).toMatch(/Capital must be a number/);
  expect(r.error?.message).toMatch(/Mail is not a valid email/);
});
