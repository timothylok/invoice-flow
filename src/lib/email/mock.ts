import { randomUUID } from "node:crypto";
import { EmailSendError, type EmailProvider } from "./types";

/**
 * Sends nothing. Used by tests and local E2E (EMAIL_PROVIDER=mock).
 * A recipient whose address starts with "fail" is refused, so the failure path can be exercised.
 */
export function createMockProvider(): EmailProvider {
  return {
    name: "mock",
    async send(m) {
      if (m.to.toLowerCase().startsWith("fail")) throw new EmailSendError("The mock email service refused this recipient.");
      return { id: `mock-${randomUUID()}` };
    },
  };
}
