export type EmailMessage = {
  from: { name: string; address: string };
  to: string;
  replyTo?: string;
  subject: string;
  text: string;
  html: string;
  attachments?: { filename: string; content: Buffer }[];
  /** Passed to the provider so a retried HTTP call cannot produce a second email. */
  idempotencyKey: string;
};

export interface EmailProvider {
  readonly name: "resend" | "mock";
  /** Resolves with the provider's message id once it has ACCEPTED the message (not delivered it). */
  send(message: EmailMessage): Promise<{ id: string }>;
}

export class EmailSendError extends Error {}
