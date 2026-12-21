import { EmailSendError, type EmailMessage, type EmailProvider } from "./types";

const ENDPOINT = "https://api.resend.com/emails";

/** Header values and display names must be single-line and free of address-syntax characters. */
export function cleanHeaderText(s: string): string {
  return s.replace(/[\r\n"<>]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Resend over plain REST (no SDK). The API key is only ever sent in the Authorization header. */
export function createResendProvider(apiKey: string, fetchImpl: typeof fetch = fetch): EmailProvider {
  return {
    name: "resend",
    async send(m: EmailMessage) {
      let res: Response;
      try {
        res = await fetchImpl(ENDPOINT, {
          method: "POST",
          headers: {
            Authorization: `Bearer ${apiKey}`,
            "Content-Type": "application/json",
            "Idempotency-Key": m.idempotencyKey,
          },
          body: JSON.stringify({
            from: `${cleanHeaderText(m.from.name)} <${m.from.address}>`,
            to: [m.to],
            ...(m.replyTo ? { reply_to: m.replyTo } : {}),
            subject: cleanHeaderText(m.subject),
            text: m.text,
            html: m.html,
            attachments: m.attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })),
          }),
          signal: AbortSignal.timeout(20_000),
        });
      } catch {
        throw new EmailSendError("Could not reach the email service.");
      }
      if (!res.ok) {
        // Never echo the response body or request: they can contain addresses.
        throw new EmailSendError(`The email service rejected the message (HTTP ${res.status}).`);
      }
      const body = (await res.json().catch(() => null)) as { id?: unknown } | null;
      if (!body || typeof body.id !== "string") throw new EmailSendError("The email service gave an unexpected response.");
      return { id: body.id };
    },
  };
}
