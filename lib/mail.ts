// Outgoing email goes through an n8n webhook, which sends it from Puja's Gmail (the house pattern).
// Env: N8N_MAIL_URL = the webhook's production URL, N8N_MAIL_KEY = its header credential (x-api-key).
// Nothing is ever sent on WhatsApp: the text is kept in the Log so Puja can paste it herself.

export type Mail = { to: string[]; cc?: string[]; subject: string; text: string };
export type MailResult = { status: "SENT" | "SKIPPED" | "FAILED"; error: string | null };

/** Never throws: the result says whether the mail left. */
export async function sendMail(m: Mail): Promise<MailResult> {
  if (!process.env.N8N_MAIL_URL || !process.env.N8N_MAIL_KEY) return { status: "SKIPPED", error: "Mail not configured (N8N_MAIL_URL, N8N_MAIL_KEY)" };
  if (!m.to.length) return { status: "SKIPPED", error: "No recipient" };
  try {
    const res = await fetch(process.env.N8N_MAIL_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-api-key": process.env.N8N_MAIL_KEY },
      body: JSON.stringify({ type: "secretariat", to: m.to, cc: m.cc ?? [], subject: m.subject, text: m.text }),
      signal: AbortSignal.timeout(60_000),
    });
    const body = (await res.json().catch(() => null)) as { ok?: boolean; error?: string } | null;
    if (res.ok && body?.ok) return { status: "SENT", error: null };
    return { status: "FAILED", error: `n8n ${res.status}: ${body?.error ?? res.statusText}`.slice(0, 500) };
  } catch (e) {
    return { status: "FAILED", error: (e instanceof Error ? e.message : String(e)).slice(0, 500) };
  }
}
