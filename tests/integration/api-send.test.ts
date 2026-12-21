import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import * as invoices from "@/app/api/v1/invoices/route";
import * as issueRoute from "@/app/api/v1/invoices/[id]/issue/route";
import * as cancelRoute from "@/app/api/v1/invoices/[id]/cancel/route";
import * as pdfRoute from "@/app/api/v1/invoices/[id]/pdf/route";
import * as sendRoute from "@/app/api/v1/invoices/[id]/send/route";
import * as emailsRoute from "@/app/api/v1/invoices/[id]/emails/route";
import { admin, cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;
function raw(handler: unknown, token: string, o: { method?: string; id?: string; query?: string; body?: unknown } = {}) {
  return (handler as Handler)(
    new Request(`http://localhost/api/v1/invoices${o.id ? `/${o.id}` : ""}${o.query ?? ""}`, {
      method: o.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: o.body === undefined ? undefined : JSON.stringify(o.body),
    }),
    { params: Promise.resolve({ id: o.id }) as Promise<never> },
  );
}
async function call(handler: unknown, token: string, o: Parameters<typeof raw>[2] = {}) {
  const res = await raw(handler, token, o);
  return { status: res.status, json: (await res.json()) as { data?: any; error?: any } };
}

let a: TestUser, b: TestUser, ta: string, tb: string, custA: string;
const savedEnv = { ...process.env };
beforeAll(async () => {
  [a, b] = await Promise.all([createUser({ gst: true, businessName: "Whangārei Plumbing" }), createUser({ gst: true })]);
  ta = (await a.client.auth.getSession()).data.session!.access_token;
  tb = (await b.client.auth.getSession()).data.session!.access_token;
  custA = (await createCustomer(a, "Tāne Customer")).id;
});
afterAll(cleanupUsers);
afterEach(() => {
  process.env.EMAIL_PROVIDER = "mock";
});
beforeAll(() => {
  process.env.EMAIL_PROVIDER = "mock";
});
afterAll(() => {
  process.env.EMAIL_PROVIDER = savedEnv.EMAIL_PROVIDER;
});

async function draft(token = ta, customer = custA) {
  const r = await call(invoices.POST, token, { method: "POST", body: { customer_id: customer, issue_date: nzDate(), due_date: nzDate(14), items: [{ description: "Māori carving", quantity: 2, unit_price_minor: 10000 }] } });
  expect(r.status).toBe(201);
  return r.json.data.invoice.id as string;
}
async function issued(token = ta, customer = custA) {
  const id = await draft(token, customer);
  expect((await call(issueRoute.POST, token, { method: "POST", id })).status).toBe(200);
  return id;
}
const send = (token: string, id: string, body: object) => call(sendRoute.POST, token, { method: "POST", id, body });
const events = async (id: string) => (await admin.from("invoice_email_events").select("*").eq("invoice_id", id)).data ?? [];
const deliveryStatus = async (id: string) => (await admin.from("invoices").select("delivery_status").eq("id", id).single()).data!.delivery_status;

describe("PDF", () => {
  it("renders an issued invoice as a PDF with the embedded Unicode font, inline or as a download", async () => {
    const id = await issued();
    const res = await raw(pdfRoute.GET, ta, { id });
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("application/pdf");
    expect(res.headers.get("content-disposition")).toMatch(/^inline; filename="INV-\d+\.pdf"$/);
    expect(res.headers.get("cache-control")).toContain("no-store");
    const bytes = Buffer.from(await res.arrayBuffer());
    expect(bytes.subarray(0, 5).toString()).toBe("%PDF-");
    // Helvetica would drop macrons; this font name appearing proves the Unicode font was embedded.
    expect(bytes.toString("latin1")).toContain("GoogleSansFlex");
    const dl = await raw(pdfRoute.GET, ta, { id, query: "?download=1" });
    expect(dl.headers.get("content-disposition")).toMatch(/^attachment;/);
  });

  it("refuses drafts and hides other tenants' invoices", async () => {
    expect((await call(pdfRoute.GET, ta, { id: await draft() })).status).toBe(409);
    const id = await issued();
    expect((await call(pdfRoute.GET, tb, { id })).status).toBe(404);
    expect((await call(pdfRoute.GET, ta, { id: "not-a-uuid" })).status).toBe(404);
  });
});

describe("send", () => {
  it("sends once, records the outcome, and marks the invoice as accepted", async () => {
    const id = await issued();
    const key = "key-" + crypto.randomUUID();
    const r = await send(ta, id, { recipient_email: "Client@Example.test", message: "Cheers", idempotency_key: key });
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({ status: "accepted", duplicate: false });
    const evs = await events(id);
    expect(evs).toHaveLength(1);
    expect(evs[0]).toMatchObject({ recipient_email: "client@example.test", status: "accepted", business_id: a.businessId });
    expect(evs[0].provider_message_id).toMatch(/^mock-/);
    expect(await deliveryStatus(id)).toBe("accepted");
  });

  it("a repeated key (double-click, retry after a dropped response) sends nothing more", async () => {
    const id = await issued();
    const key = "key-" + crypto.randomUUID();
    const first = await send(ta, id, { recipient_email: "c@example.test", idempotency_key: key });
    const again = await send(ta, id, { recipient_email: "c@example.test", idempotency_key: key });
    expect(first.json.data.duplicate).toBe(false);
    expect(again.json.data).toMatchObject({ duplicate: true, status: "accepted", event_id: first.json.data.event_id });
    expect(await events(id)).toHaveLength(1);
  });

  it("concurrent sends with one key produce exactly one send", async () => {
    const id = await issued();
    const key = "key-" + crypto.randomUUID();
    const rs = await Promise.all(Array.from({ length: 6 }, () => send(ta, id, { recipient_email: "c@example.test", idempotency_key: key })));
    expect(rs.every((r) => r.status === 200)).toBe(true);
    expect(rs.filter((r) => r.json.data.duplicate === false)).toHaveLength(1);
    expect(await events(id)).toHaveLength(1);
  });

  it("records a failed send; the same key does not retry, a new key does", async () => {
    const id = await issued();
    const key = "key-" + crypto.randomUUID();
    const bad = await send(ta, id, { recipient_email: "fail@example.test", idempotency_key: key });
    expect(bad.json.data).toMatchObject({ status: "failed", duplicate: false });
    expect(await deliveryStatus(id)).toBe("failed");
    const replay = await send(ta, id, { recipient_email: "fail@example.test", idempotency_key: key });
    expect(replay.json.data).toMatchObject({ status: "failed", duplicate: true });
    expect(await events(id)).toHaveLength(1);
    const good = await send(ta, id, { recipient_email: "ok@example.test", idempotency_key: "key-" + crypto.randomUUID() });
    expect(good.json.data.status).toBe("accepted");
    expect(await deliveryStatus(id)).toBe("accepted");
    const evs = await events(id);
    expect(evs.map((e) => e.status).sort()).toEqual(["accepted", "failed"]);
    expect(evs.find((e) => e.status === "failed")!.error_message).toMatch(/refused/);
  });

  it("only issued invoices can be sent", async () => {
    const d = await send(ta, await draft(), { recipient_email: "c@example.test", idempotency_key: "key-" + crypto.randomUUID() });
    expect(d.status).toBe(409);
    const id = await issued();
    await call(cancelRoute.POST, ta, { method: "POST", id });
    const c = await send(ta, id, { recipient_email: "c@example.test", idempotency_key: "key-" + crypto.randomUUID() });
    expect(c.status).toBe(409);
    expect(await events(id)).toHaveLength(0);
  });

  it("validates the recipient and key", async () => {
    const id = await issued();
    expect((await send(ta, id, { recipient_email: "nope", idempotency_key: "key-12345678" })).status).toBe(422);
    expect((await send(ta, id, { recipient_email: "a@b.test", idempotency_key: "x" })).status).toBe(422);
    expect(await events(id)).toHaveLength(0);
  });

  it("is a 503 with nothing recorded while email is not configured", async () => {
    const id = await issued();
    process.env.EMAIL_PROVIDER = "disabled";
    const r = await send(ta, id, { recipient_email: "c@example.test", idempotency_key: "key-" + crypto.randomUUID() });
    expect(r.status).toBe(503);
    expect(await events(id)).toHaveLength(0);
    expect(await deliveryStatus(id)).toBe("not_sent");
  });

  it("rate limits a business to 20 sends an hour", async () => {
    const u = await createUser({ gst: true });
    const tu = (await u.client.auth.getSession()).data.session!.access_token;
    const cust = (await createCustomer(u, "Rate Co")).id;
    const id = await issued(tu, cust);
    for (let i = 0; i < 20; i++) {
      expect((await send(tu, id, { recipient_email: "c@example.test", idempotency_key: `rate-key-${i}-${crypto.randomUUID()}` })).status).toBe(200);
    }
    const over = await send(tu, id, { recipient_email: "c@example.test", idempotency_key: "rate-key-over-" + crypto.randomUUID() });
    expect(over.status).toBe(429);
    expect(await events(id)).toHaveLength(20);
  });
});

describe("tenant isolation and auth", () => {
  it("another user can neither send, list emails, nor see events", async () => {
    const id = await issued();
    await send(ta, id, { recipient_email: "c@example.test", idempotency_key: "key-" + crypto.randomUUID() });
    const r = await send(tb, id, { recipient_email: "c@example.test", idempotency_key: "key-" + crypto.randomUUID() });
    expect(r.status).toBe(404);
    expect((await call(emailsRoute.GET, tb, { id })).status).toBe(404);
    const mine = await call(emailsRoute.GET, ta, { id });
    expect(mine.status).toBe(200);
    expect(mine.json.data).toHaveLength(1);
    expect(await events(id)).toHaveLength(1);
  });

  it("an invalid token is rejected on every new route", async () => {
    const id = await issued();
    expect((await call(pdfRoute.GET, "bad", { id })).status).toBe(401);
    expect((await call(sendRoute.POST, "bad", { method: "POST", id, body: {} })).status).toBe(401);
    expect((await call(emailsRoute.GET, "bad", { id })).status).toBe(401);
  });
});
