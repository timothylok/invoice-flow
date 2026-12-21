import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as business from "@/app/api/v1/business/route";
import * as customers from "@/app/api/v1/customers/route";
import * as customer from "@/app/api/v1/customers/[id]/route";
import * as items from "@/app/api/v1/items/route";
import * as item from "@/app/api/v1/items/[id]/route";
import { cleanupUsers, createUser, type TestUser } from "./helpers";

type Handler = (req: Request, ctx: { params: Promise<never> }) => Promise<Response>;

async function call(
  handler: unknown,
  token: string,
  opts: { method?: string; query?: string; body?: unknown; rawBody?: string; id?: string } = {},
) {
  const res = await (handler as Handler)(
    new Request(`http://localhost/api/v1/x${opts.query ?? ""}`, {
      method: opts.method ?? "GET",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    }),
    { params: Promise.resolve({ id: opts.id }) as Promise<never> },
  );
  return { status: res.status, json: (await res.json()) as { data?: any; meta?: any; error?: any } };
}

let a: TestUser;
let b: TestUser;
let ta: string;
let tb: string;

beforeAll(async () => {
  [a, b] = await Promise.all([createUser({ businessName: "Alpha" }), createUser({ businessName: "Beta" })]);
  ta = (await a.client.auth.getSession()).data.session!.access_token;
  tb = (await b.client.auth.getSession()).data.session!.access_token;
});
afterAll(cleanupUsers);

describe("PATCH /business", () => {
  it("updates profile and invoicing fields, normalising the website", async () => {
    const r = await call(business.PATCH, ta, {
      method: "PATCH",
      body: { name: "Alpha Plumbing", website: "alpha.example.com", email: " Hello@Alpha.Example ", default_payment_terms: 30, gst_rate_bp: 1500 },
    });
    expect(r.status).toBe(200);
    expect(r.json.data).toMatchObject({
      name: "Alpha Plumbing",
      website: "https://alpha.example.com",
      email: "hello@alpha.example",
      default_payment_terms: 30,
    });
  });

  it("requires a GST number when registering, and validates its format", async () => {
    const noNumber = await call(business.PATCH, ta, { method: "PATCH", body: { gst_registered: true } });
    expect(noNumber.status).toBe(422);
    expect(noNumber.json.error.details.gst_number).toMatch(/GST number/);

    const bad = await call(business.PATCH, ta, { method: "PATCH", body: { gst_registered: true, gst_number: "12" } });
    expect(bad.status).toBe(422);

    const ok = await call(business.PATCH, ta, { method: "PATCH", body: { gst_registered: true, gst_number: "123-456-789" } });
    expect(ok.status).toBe(200);
    expect(ok.json.data.gst_registered).toBe(true);

    // Patching another field keeps the stored number valid.
    const other = await call(business.PATCH, ta, { method: "PATCH", body: { phone: "021 555 0100" } });
    expect(other.status).toBe(200);

    // De-registering clears the number.
    const off = await call(business.PATCH, ta, { method: "PATCH", body: { gst_registered: false } });
    expect(off.json.data).toMatchObject({ gst_registered: false, gst_number: null });
  });

  it("rejects bad values and ignores fields the client must not set", async () => {
    for (const body of [{ currency: "XXX" }, { gst_rate_bp: 20000 }, { invoice_prefix: "<b>" }, { website: "javascript:alert(1)" }, { default_payment_terms: -1 }]) {
      expect((await call(business.PATCH, ta, { method: "PATCH", body })).status, JSON.stringify(body)).toBe(422);
    }
    const before = (await call(business.GET, ta)).json.data;
    const r = await call(business.PATCH, ta, { method: "PATCH", body: { next_invoice_number: 500, owner_id: b.id, id: b.businessId, name: "Still Alpha" } });
    expect(r.status).toBe(200);
    expect(r.json.data.next_invoice_number).toBe(before.next_invoice_number);
    expect(r.json.data.owner_id).toBe(a.id);
    expect(r.json.data.id).toBe(a.businessId);
  });

  it("returns 400 for malformed bodies", async () => {
    expect((await call(business.PATCH, ta, { method: "PATCH", rawBody: "{nope" })).status).toBe(400);
    expect((await call(business.PATCH, ta, { method: "PATCH", rawBody: "[1,2]" })).status).toBe(400);
  });

  it("each user sees only their own business", async () => {
    expect((await call(business.GET, tb)).json.data.name).toBe("Beta");
  });
});

describe("customers API", () => {
  let id: string;

  it("creates, reads and edits a customer; blank optional fields become null", async () => {
    const created = await call(customers.POST, ta, {
      method: "POST",
      body: { name: "  Hine Ltd ", email: "ACCOUNTS@Hine.example", phone: "", billing_address: "1 Queen St\nAuckland" },
    });
    expect(created.status).toBe(201);
    id = created.json.data.id;
    expect(created.json.data).toMatchObject({ name: "Hine Ltd", email: "accounts@hine.example", phone: null, business_id: a.businessId });

    const patched = await call(customer.PATCH, ta, { method: "PATCH", id, body: { company_name: "Hine Holdings", phone: "09 123 4567" } });
    expect(patched.json.data).toMatchObject({ company_name: "Hine Holdings", phone: "09 123 4567", name: "Hine Ltd" });

    const cleared = await call(customer.PATCH, ta, { method: "PATCH", id, body: { phone: null } });
    expect(cleared.json.data.phone).toBeNull();
  });

  it("validates input", async () => {
    expect((await call(customers.POST, ta, { method: "POST", body: { name: "" } })).status).toBe(422);
    expect((await call(customers.POST, ta, { method: "POST", body: { name: "x", email: "nope" } })).status).toBe(422);
    expect((await call(customers.POST, ta, { method: "POST", body: {} })).status).toBe(422);
    const r = await call(customers.POST, ta, { method: "POST", body: { name: "x".repeat(201) } });
    expect(r.status).toBe(422);
    expect(r.json.error.details[0].path).toBe("name");
  });

  it("cannot be created into someone else's business via body", async () => {
    const r = await call(customers.POST, tb, { method: "POST", body: { name: "Sneaky", business_id: a.businessId } });
    expect(r.status).toBe(201);
    expect(r.json.data.business_id).toBe(b.businessId);
  });

  it("is invisible and immutable to other users", async () => {
    expect((await call(customer.GET, tb, { id })).status).toBe(404);
    expect((await call(customer.PATCH, tb, { method: "PATCH", id, body: { name: "pwned" } })).status).toBe(404);
    expect((await call(customer.PATCH, tb, { method: "PATCH", id, body: { archived: true } })).status).toBe(404);
    expect((await call(customer.GET, ta, { id })).json.data.name).toBe("Hine Ltd");
    const list = await call(customers.GET, tb);
    expect(list.json.data.map((c: { id: string }) => c.id)).not.toContain(id);
  });

  it("returns 404 for ids that are not UUIDs", async () => {
    expect((await call(customer.GET, ta, { id: "not-a-uuid" })).status).toBe(404);
    expect((await call(customer.GET, ta, { id: "' or 1=1 --" })).status).toBe(404);
  });

  it("searches by name, company and email, case-insensitively", async () => {
    for (const q of ["hine", "HOLDINGS", "accounts@hine"]) {
      const r = await call(customers.GET, ta, { query: `?q=${encodeURIComponent(q)}` });
      expect(r.json.data.map((c: { id: string }) => c.id), q).toContain(id);
    }
    const none = await call(customers.GET, ta, { query: "?q=zzzz" });
    expect(none.json.data).toEqual([]);
    expect(none.json.meta.total).toBe(0);
  });

  it("treats search text as data, not filter syntax or wildcards", async () => {
    for (const q of ["a,name.eq.Hine Ltd", "x),(name.ilike.%", "%", "_", '"quoted"', "'; drop table customers; --"]) {
      const r = await call(customers.GET, ta, { query: `?q=${encodeURIComponent(q)}` });
      expect(r.status, q).toBe(200);
      expect(r.json.data.map((c: { id: string }) => c.id), q).not.toContain(id);
    }
  });

  it("a search with nothing searchable left is simply unfiltered (still only own rows)", async () => {
    const r = await call(customers.GET, tb, { query: `?q=${encodeURIComponent("\\")}` });
    expect(r.status).toBe(200);
    expect(r.json.data.map((c: { id: string }) => c.id)).not.toContain(id);
  });

  it("archives and restores; archived customers are hidden unless requested", async () => {
    const archived = await call(customer.PATCH, ta, { method: "PATCH", id, body: { archived: true } });
    expect(archived.json.data.archived_at).not.toBeNull();
    expect((await call(customers.GET, ta)).json.data.map((c: { id: string }) => c.id)).not.toContain(id);
    expect((await call(customers.GET, ta, { query: "?archived=true" })).json.data.map((c: { id: string }) => c.id)).toContain(id);
    const restored = await call(customer.PATCH, ta, { method: "PATCH", id, body: { archived: false } });
    expect(restored.json.data.archived_at).toBeNull();
    expect((await call(customers.GET, ta)).json.data.map((c: { id: string }) => c.id)).toContain(id);
  });

  it("paginates with stable ordering and metadata", async () => {
    const u = await createUser();
    const t = (await u.client.auth.getSession()).data.session!.access_token;
    for (const n of ["Charlie", "Alice", "Bob", "Dave", "Erin"]) {
      await call(customers.POST, t, { method: "POST", body: { name: n } });
    }
    const p1 = await call(customers.GET, t, { query: "?page=1&pageSize=2" });
    const p2 = await call(customers.GET, t, { query: "?page=2&pageSize=2" });
    const p3 = await call(customers.GET, t, { query: "?page=3&pageSize=2" });
    expect(p1.json.data.map((c: { name: string }) => c.name)).toEqual(["Alice", "Bob"]);
    expect(p2.json.data.map((c: { name: string }) => c.name)).toEqual(["Charlie", "Dave"]);
    expect(p3.json.data.map((c: { name: string }) => c.name)).toEqual(["Erin"]);
    expect(p1.json.meta).toEqual({ page: 1, pageSize: 2, total: 5, totalPages: 3 });
    // Out-of-range / junk paging falls back to safe defaults instead of erroring.
    expect((await call(customers.GET, t, { query: "?page=-4&pageSize=100000" })).status).toBe(200);
  });
});

describe("items API", () => {
  let id: string;

  it("creates an item with an integer minor-unit price", async () => {
    const r = await call(items.POST, ta, { method: "POST", body: { name: "Consulting", unit_price_minor: 15000, unit_type: "hour" } });
    expect(r.status).toBe(201);
    id = r.json.data.id;
    expect(r.json.data).toMatchObject({ unit_price_minor: 15000, unit_type: "hour", active: true, business_id: a.businessId });
  });

  it("rejects prices that are negative, fractional, huge, or strings", async () => {
    for (const unit_price_minor of [-1, 10.5, 1e12, "150", null]) {
      const r = await call(items.POST, ta, { method: "POST", body: { name: "x", unit_price_minor } });
      expect(r.status, String(unit_price_minor)).toBe(422);
    }
    expect((await call(items.POST, ta, { method: "POST", body: { name: "x", unit_price_minor: 1, unit_type: "parsec" } })).status).toBe(422);
  });

  it("patches, deactivates and filters inactive items", async () => {
    const p = await call(item.PATCH, ta, { method: "PATCH", id, body: { unit_price_minor: 16000, active: false } });
    expect(p.json.data).toMatchObject({ unit_price_minor: 16000, active: false });
    expect((await call(items.GET, ta)).json.data.map((i: { id: string }) => i.id)).not.toContain(id);
    expect((await call(items.GET, ta, { query: "?inactive=true" })).json.data.map((i: { id: string }) => i.id)).toContain(id);
  });

  it("is invisible and immutable to other users", async () => {
    expect((await call(item.GET, tb, { id })).status).toBe(404);
    expect((await call(item.PATCH, tb, { method: "PATCH", id, body: { unit_price_minor: 1 } })).status).toBe(404);
    expect((await call(item.GET, ta, { id })).json.data.unit_price_minor).toBe(16000);
  });
});
