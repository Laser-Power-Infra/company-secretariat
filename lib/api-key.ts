// The shared-secret check for calls from n8n (the jobs and the mail feed).
import { createHash, timingSafeEqual } from "node:crypto";

const digest = (s: string) => createHash("sha256").update(s).digest();

/** True when the request carries `secret` as `x-api-key` or a Bearer token. An unset secret refuses everyone. */
export function hasKey(req: Request, secret: string | undefined) {
  const given = req.headers.get("x-api-key") ?? (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");
  // Hashing first gives equal lengths, so the compare takes the same time for any input.
  return !!secret && timingSafeEqual(digest(given), digest(secret));
}
