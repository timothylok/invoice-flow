import { createHmac, randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as invoices from "@/app/api/v1/invoices/route";
import * as invoiceIssue from "@/app/api/v1/invoices/[id]/issue/route";
import * as invoiceSend from "@/app/api/v1/invoices/[id]/send/route";
import * as invoiceEmails from "@/app/api/v1/invoices/[id]/emails/route";
import * as quotes from "@/app/api/v1/quotes/route";
import * as quoteIssue from "@/app/api/v1/quotes/[id]/issue/route";
import * as quoteSend from "@/app/api/v1/quotes/[id]/send/route";
import * as quoteEmails from "@/app/api/v1/quotes/[id]/emails/route";
import * as webhook from "@/app/api/v1/webhooks/resend/route";
import { admin, anonClient, cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

const SECRET = `whsec_${Buffer.from("integration-test-webhook-secret-key").toString("base64")}`;

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
async function call(handler: unknown, token: string, o: { method?: string; id?: string; body?: unknown; base: string }) {
  const res = await (handler as Handler)(
    new Request(`http://localhost/api/v1/${o.base}${o.id ? `/${o.id}` : ""}`, {
      method: o.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    }),
    { params: Promise.resolve({ id: o.id }) as Promise<never> },
  );
  return { status: res.status, json: (await res.json()) as { data?: any; error?: any } };
}

/** Posts a provider event to the webhook, signed unless told otherwise. */
async function hook(type: string, messageId: string, o: { id?: string; sign?: boolean; bounce?: object; timestamp?: number; body?: string } = {}) {
  const body = o.body ?? JSON.stringify({ type, created_at: new Date().toISOString(), data: { email_id: messageId, ...(o.bounce ? { bounce: o.bounce } : {}) } });
  const id = o.id ?? `msg_${randomUUID()}`;
  const timestamp = String(o.timestamp ?? Math.floor(Date.now() / 1000));
  const headers: Record<string, string> = { "content-type": "application/json" };
  if (o.sign !== false) {
    headers["svix-id"] = id;
    headers["svix-timestamp"] = timestamp;
    headers["svix-signature"] = `v1,${createHmac("sha256", Buffer.from(SECRET.replace("whsec_", ""), "base64")).update(`${id}.${timestamp}.${body}`).digest("base64")}`;
  }
  const res = await webhook.POST(new Request("http://localhost/api/v1/webhooks/resend", { method: "POST", headers, body }));
  return { status: res.status, json: (await res.json()) as { data?: { result: string }; error?: any }, id };
}

const saved = { provider: process.env.EMAIL_PROVIDER, secret: process.env.RESEND_WEBHOOK_SECRET };
let a: TestUser, b: TestUser, ta: string, tb: string;
let invoiceId: string, invoiceMsg: string, quoteId: string, quoteMsg: string;

const rowsFor = async (providerMessageId: string) => (await admin.from("email_delivery_events").select("*").eq("provider_message_id", providerMessageId)).data ?? [];

beforeAll(async () => {
  process.env.EMAIL_PROVIDER = "mock";
  process.env.RESEND_WEBHOOK_SECRET = SECRET;
  [a, b] = await Promise.all([createUser({ gst: true }), createUser({ gst: true })]);
  ta = (await a.client.auth.getSession()).data.session!.access_token;
  tb = (await b.client.auth.getSession()).data.session!.access_token;
  const cust = (await createCustomer(a)).id;

  const inv = await call(invoices.POST, ta, { base: "invoices", method: "POST", body: { customer_id: cust, issue_date: nzDate(), due_date: nzDate(14), items: [{ description: "Work", quantity: 1, unit_price_minor: 10000 }] } });
  invoiceId = inv.json.data.invoice.id;
  expect((await call(invoiceIssue.POST, ta, { base: "invoices", method: "POST", id: invoiceId })).status).toBe(200);
  expect((await call(invoiceSend.POST, ta, { base: "invoices", method: "POST", id: invoiceId, body: { recipient_email: "c@example.com", idempotency_key: "delivery-inv-key-1" } })).json.data.status).toBe("accepted");
  invoiceMsg = (await admin.from("invoice_email_events").select("provider_message_id").eq("invoice_id", invoiceId).single()).data!.provider_message_id!;

  const q = await call(quotes.POST, ta, { base: "quotes", method: "POST", body: { customer_id: cust, kind: "quote", issue_date: nzDate(), expiry_date: nzDate(14), items: [{ description: "Quote work", quantity: 1, unit_price_minor: 20000 }] } });
  quoteId = q.json.data.quote.id;
  expect((await call(quoteIssue.POST, ta, { base: "quotes", method: "POST", id: quoteId })).status).toBe(200);
  expect((await call(quoteSend.POST, ta, { base: "quotes", method: "POST", id: quoteId, body: { recipient_email: "c@example.com", idempotency_key: "delivery-quote-key-1" } })).json.data.status).toBe("accepted");
  quoteMsg = (await admin.from("quote_email_events").select("provider_message_id").eq("quote_id", quoteId).single()).data!.provider_message_id!;
});
afterAll(async () => {
  process.env.EMAIL_PROVIDER = saved.provider;
  process.env.RESEND_WEBHOOK_SECRET = saved.secret;
  await cleanupUsers();
});

describe("webhook authentication", () => {
  it("rejects unsigned, forged, tampered and stale requests and stores nothing", async () => {
    expect((await hook("email.delivered", invoiceMsg, { sign: false })).status).toBe(401);

    const body = JSON.stringify({ type: "email.delivered", created_at: new Date().toISOString(), data: { email_id: invoiceMsg } });
    const forged = await webhook.POST(
      new Request("http://localhost/x", { method: "POST", headers: { "svix-id": "msg_forged", "svix-timestamp": String(Math.floor(Date.now() / 1000)), "svix-signature": "v1,AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=" }, body }),
    );
    expect(forged.status).toBe(401);

    expect((await hook("email.delivered", invoiceMsg, { timestamp: Math.floor(Date.now() / 1000) - 3600 })).status).toBe(401);
    expect(await rowsFor(invoiceMsg)).toHaveLength(0);
  });
  it("is unavailable, and writes nothing, when no signing secret is configured", async () => {
    delete process.env.RESEND_WEBHOOK_SECRET;
    try {
      expect((await hook("email.delivered", invoiceMsg)).status).toBe(503);
    } finally {
      process.env.RESEND_WEBHOOK_SECRET = SECRET;
    }
    expect(await rowsFor(invoiceMsg)).toHaveLength(0);
  });
  it("rejects a signed body that is not JSON or not an event", async () => {
    expect((await hook("", "", { body: "not json" })).status).toBe(400);
    expect((await hook("", "", { body: JSON.stringify({ hello: "world" }) })).status).toBe(422);
  });
});

describe("recording events", () => {
  it("records a delivered event against the invoice send and is idempotent on replay", async () => {
    const first = await hook("email.delivered", invoiceMsg);
    expect(first.status).toBe(200);
    expect(first.json.data!.result).toBe("recorded");
    const replay = await hook("email.delivered", invoiceMsg, { id: first.id });
    expect(replay.status).toBe(200);
    expect(replay.json.data!.result).toBe("duplicate");
    expect(await rowsFor(invoiceMsg)).toHaveLength(1);

    const list = await call(invoiceEmails.GET, ta, { base: "invoices", id: invoiceId });
    expect(list.json.data[0]).toMatchObject({ status: "accepted", delivery: "delivered" });
  });
  it("shows the worst outcome whatever order events arrive in (bounce after delivered, late delayed)", async () => {
    await hook("email.bounced", invoiceMsg, { bounce: { type: "Permanent", subType: "General", message: "550 secret@example.com unknown" } });
    await hook("email.delivery_delayed", invoiceMsg);
    const list = await call(invoiceEmails.GET, ta, { base: "invoices", id: invoiceId });
    expect(list.json.data[0].delivery).toBe("bounced");
    const rows = await rowsFor(invoiceMsg);
    expect(rows.find((r) => r.kind === "bounced")!.detail).toBe("Permanent/General");
    expect(JSON.stringify(rows)).not.toContain("secret@example.com");
  });
  it("covers quote sends the same way", async () => {
    expect((await hook("email.delivery_delayed", quoteMsg)).json.data!.result).toBe("recorded");
    expect((await hook("email.delivered", quoteMsg)).json.data!.result).toBe("recorded");
    const list = await call(quoteEmails.GET, ta, { base: "quotes", id: quoteId });
    expect(list.json.data[0]).toMatchObject({ status: "accepted", delivery: "delivered" });
  });
  it("records failed and suppressed sends with only the provider code, and they outrank a delivered event", async () => {
    const supp = await hook("", quoteMsg, { body: JSON.stringify({ type: "email.suppressed", created_at: new Date().toISOString(), data: { email_id: quoteMsg, suppressed: { type: "OnAccountSuppressionList", message: "Suppressed sending to secret@example.com" } } }) });
    expect(supp.json.data!.result).toBe("recorded");
    const list = await call(quoteEmails.GET, ta, { base: "quotes", id: quoteId });
    expect(list.json.data[0].delivery).toBe("suppressed"); // the earlier delivered event does not hide it
    const rows = await rowsFor(quoteMsg);
    expect(rows.find((r) => r.kind === "suppressed")!.detail).toBe("OnAccountSuppressionList");
    expect(JSON.stringify(rows)).not.toContain("secret@example.com");

    const failed = await hook("", invoiceMsg, { body: JSON.stringify({ type: "email.failed", created_at: new Date().toISOString(), data: { email_id: invoiceMsg, failed: { reason: "reached_daily_quota" } } }) });
    expect(failed.json.data!.result).toBe("recorded");
    expect((await rowsFor(invoiceMsg)).find((r) => r.kind === "failed")!.detail).toBe("reached_daily_quota");
    // A bounce was already recorded for this invoice send, and still wins.
    expect((await call(invoiceEmails.GET, ta, { base: "invoices", id: invoiceId })).json.data[0].delivery).toBe("bounced");
  });
  it("stores nothing for a message that is not one of ours, and ignores untracked event types", async () => {
    const unknown = `re-unknown-${randomUUID()}`;
    expect((await hook("email.delivered", unknown)).json.data!.result).toBe("unmatched");
    expect(await rowsFor(unknown)).toHaveLength(0);
    expect((await hook("email.opened", invoiceMsg)).json.data!.result).toBe("ignored");
  });
});

describe("tenant isolation and privileges", () => {
  it("another business never sees the delivery state or rows", async () => {
    expect((await call(invoiceEmails.GET, tb, { base: "invoices", id: invoiceId })).json.data ?? []).toEqual([]);
    expect((await call(quoteEmails.GET, tb, { base: "quotes", id: quoteId })).json.data ?? []).toEqual([]);
    expect((await b.client.from("email_delivery_events").select("*")).data).toEqual([]);
    expect(((await a.client.from("email_delivery_events").select("*")).data ?? []).length).toBeGreaterThan(0);
  });
  it("users and anonymous callers cannot write rows or call the recording function", async () => {
    const args = { p_provider_event_id: "evt-x", p_provider_message_id: invoiceMsg, p_kind: "delivered", p_occurred_at: new Date().toISOString() };
    for (const client of [a.client, anonClient()]) {
      expect((await client.rpc("record_email_delivery_event", args)).error).not.toBeNull();
      expect((await client.from("email_delivery_events").insert({ business_id: a.businessId, invoice_email_event_id: randomUUID(), provider_event_id: "evt-y", provider_message_id: "m", kind: "delivered", occurred_at: new Date().toISOString() })).error).not.toBeNull();
      expect((await client.from("email_delivery_events").update({ kind: "delivered" }).eq("provider_message_id", invoiceMsg)).data ?? []).toEqual([]);
      expect((await client.from("email_delivery_events").delete().eq("provider_message_id", invoiceMsg)).data ?? []).toEqual([]);
    }
    // Rejected writes left the stored events untouched.
    expect((await rowsFor(invoiceMsg)).map((r) => r.kind).sort()).toEqual(["bounced", "delayed", "delivered", "failed"]);
    expect((await admin.rpc("record_email_delivery_event", args)).error).toBeNull();
  });
});
