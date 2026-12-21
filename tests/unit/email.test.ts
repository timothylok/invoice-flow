import { describe, expect, it, vi } from "vitest";
import { buildInvoiceViewModel } from "@/features/invoices/domain";
import { getEmailMode } from "@/lib/email";
import { createMockProvider } from "@/lib/email/mock";
import { cleanHeaderText, createResendProvider } from "@/lib/email/resend";
import { escapeHtml, renderInvoiceEmail } from "@/lib/email/template";
import { sendInvoiceSchema } from "@/lib/validation/send";

const msg = { from: { name: "Kiwi \"Co\"\r\nBcc: x@y.z", address: "inv@example.test" }, to: "a@b.test", subject: "Hi\r\nBcc: evil@x.test", text: "t", html: "<p>t</p>", idempotencyKey: "evt-12345678", attachments: [{ filename: "a.pdf", content: Buffer.from("%PDF") }] };

describe("resend adapter", () => {
  it("posts JSON with bearer auth, an Idempotency-Key header and a base64 attachment", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ id: "re_1" }), { status: 200 }));
    const out = await createResendProvider("re_secret", fetchMock as unknown as typeof fetch).send({ ...msg, replyTo: "owner@biz.test" });
    expect(out).toEqual({ id: "re_1" });
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.resend.com/emails");
    const h = init.headers as Record<string, string>;
    expect(h.Authorization).toBe("Bearer re_secret");
    expect(h["Idempotency-Key"]).toBe("evt-12345678");
    const body = JSON.parse(init.body as string);
    expect(body.to).toEqual(["a@b.test"]);
    expect(body.reply_to).toBe("owner@biz.test");
    expect(body.attachments[0]).toEqual({ filename: "a.pdf", content: Buffer.from("%PDF").toString("base64") });
    // header-injection attempts are flattened to one line
    expect(body.from).not.toMatch(/[\r\n]/);
    expect(body.from).toMatch(/<inv@example\.test>$/);
    expect(body.subject).not.toMatch(/[\r\n]/);
  });

  it("turns HTTP errors into a safe message with no key, address or body", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ message: "bad a@b.test re_secret" }), { status: 422 }));
    const err = await createResendProvider("re_secret", fetchMock as unknown as typeof fetch).send(msg).catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    expect((err as Error).message).toBe("The email service rejected the message (HTTP 422).");
    expect((err as Error).message).not.toMatch(/re_secret|a@b\.test/);
  });

  it("reports a network failure and a malformed success response as failures", async () => {
    await expect(createResendProvider("k", (async () => { throw new Error("socket a@b.test"); }) as unknown as typeof fetch).send(msg)).rejects.toThrow("Could not reach the email service.");
    await expect(createResendProvider("k", (async () => new Response("{}", { status: 200 })) as unknown as typeof fetch).send(msg)).rejects.toThrow("unexpected response");
  });
});

describe("mock adapter", () => {
  it("accepts normal recipients and refuses fail* recipients", async () => {
    expect((await createMockProvider().send(msg)).id).toMatch(/^mock-/);
    await expect(createMockProvider().send({ ...msg, to: "fail@x.test" })).rejects.toThrow();
  });
});

describe("email mode", () => {
  const env = (o: Record<string, string>) => o as unknown as NodeJS.ProcessEnv;
  it("is disabled unless explicitly and fully configured", () => {
    expect(getEmailMode(env({}))).toBe("disabled");
    expect(getEmailMode(env({ EMAIL_PROVIDER: "resend" }))).toBe("disabled");
    expect(getEmailMode(env({ EMAIL_PROVIDER: "resend", RESEND_API_KEY: "k" }))).toBe("disabled");
    expect(getEmailMode(env({ RESEND_API_KEY: "k", RESEND_FROM_EMAIL: "a@b.test" }))).toBe("resend");
    expect(getEmailMode(env({ EMAIL_PROVIDER: "mock" }))).toBe("mock");
    expect(getEmailMode(env({ EMAIL_PROVIDER: "nonsense", RESEND_API_KEY: "k", RESEND_FROM_EMAIL: "a@b.test" }))).toBe("disabled");
  });
});

describe("email template", () => {
  const vm = buildInvoiceViewModel(
    { invoice_number: "INV-000007", lifecycle_status: "issued", currency: "NZD", issue_date: "2027-01-05", due_date: "2027-01-20", discount_bp: 0, tax_rate_bp: 1500, gst_registered: true, subtotal_minor: 10000, discount_minor: 0, tax_minor: 1500, total_minor: 11500, amount_paid_minor: 0, notes: null, payment_instructions: null, business_snapshot: { name: "Whangārei <b>Plumbing</b>", email: "o@x.test", bank_account_number: "12-3456-7890123-00", gst_number: "123-456-789", gst_registered: true }, customer_snapshot: { name: "Tāne \"T\" <script>" } },
    [{ description: "Work", quantity: 1, unit_price_minor: 10000, line_total_minor: 10000 }],
  );
  it("escapes HTML, keeps one-line subject and leaves bank details out of the body", () => {
    const e = renderInvoiceEmail(vm, "Thanks <img src=x onerror=alert(1)>");
    expect(e.html).not.toContain("<script>");
    expect(e.html).not.toContain("<img");
    expect(e.html).toContain("&lt;img");
    expect(e.html).toContain("Tāne");
    expect(e.subject).toBe("Invoice INV-000007 from Whangārei b Plumbing /b");
    expect(e.subject).not.toMatch(/[<>\r\n]/);
    expect(e.text + e.html).not.toContain("12-3456-7890123-00");
    expect(e.text).toContain("Amount due: $115.00");
  });
  it("escapeHtml covers the five special characters", () => {
    expect(escapeHtml(`<>&"'`)).toBe("&lt;&gt;&amp;&quot;&#39;");
    expect(cleanHeaderText('a"b<c>\r\nd')).toBe("a b c d");
  });
});

describe("send validation", () => {
  it("normalises and bounds input", () => {
    expect(sendInvoiceSchema.parse({ recipient_email: "  A@B.Test ", idempotency_key: "12345678" }).recipient_email).toBe("a@b.test");
    expect(sendInvoiceSchema.safeParse({ recipient_email: "nope", idempotency_key: "12345678" }).success).toBe(false);
    expect(sendInvoiceSchema.safeParse({ recipient_email: "a@b.test", idempotency_key: "short" }).success).toBe(false);
    expect(sendInvoiceSchema.safeParse({ recipient_email: "a@b.test", idempotency_key: "12345678", message: "x".repeat(1001) }).success).toBe(false);
  });
});
