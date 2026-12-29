// Which companies a user may see. An admin, or staff ticked "Every company", sees all; other staff only the companies
// an admin ticked for them in Settings. What has no company (an unmapped mail or paper) is shown only to those who see all.
import type { SessionUser } from "@/lib/auth";

type Scoped = Pick<SessionUser, "companyIds">;
type Scope = { companyId?: { in: string[] } };

/** What a user row allows: null = every company. */
export const companyIdsOf = (u: { role: string; allCompanies: boolean; companyIds: string[] }) => (u.role === "ADMIN" || u.allCompanies ? null : u.companyIds);

/** For any table with a companyId. Put it under AND, so that a company picked in a filter can never replace it. */
export const mine = (u: Scoped): Scope => (u.companyIds === null ? {} : { companyId: { in: u.companyIds } });

/** The same, for the Company table itself. */
export const myCompanies = (u: Scoped): { id?: { in: string[] } } => (u.companyIds === null ? {} : { id: { in: u.companyIds } });

export const canSee = (u: Scoped, companyId: string | null) => u.companyIds === null || (companyId !== null && u.companyIds.includes(companyId));

/** For server actions: stops a write to a company the user may not see. The pages never offer one, so this is only met by a stale page or a forged form. */
export function requireCompany(u: Scoped, ...companyIds: (string | null)[]) {
  if (!companyIds.every((id) => canSee(u, id))) throw new Error("You do not have access to this company.");
}
