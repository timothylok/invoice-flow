import { afterAll, beforeAll, describe, expect, it } from "vitest";
import * as dashboardRoute from "@/app/api/v1/dashboard/route";
import { anonClient, cleanupUsers, createCustomer, createUser, nzDate, type TestUser } from "./helpers";

let u: TestUser, other: TestUser, token: string, otherToken: string;

const save = async (issue: number, due: number, total: number) => {
  const cust = (await createCustomer(u, `Cust ${Math.random()}`)).id;
  const { data, error } = await u.client.rpc("save_draft_invoice", { p_invoice_id: null as unknown as string, p_customer_id: cust, p_issue_date: nzDate(issue), p_due_date: nzDate(due), p_discount_bp: 0, p_notes: "", p_payment_instructions: "", p_items: [{ description: "x", quantity: 1, unit_price_minor: total }] });
  expect(error).toBeNull();
  return data!.id as string;
};
const issue = async (id: string) => expect((await u.client.rpc("issue_invoice", { p_invoice_id: id })).error).toBeNull();
const pay = async (id: string, amount: number, daysAgo = 0) =>
  expect((await u.client.rpc("record_payment", { p_invoice_id: id, p_amount_minor: amount, p_payment_date: nzDate(-daysAgo), p_payment_method: "cash" })).error).toBeNull();

const metrics = async (t: string, query = "") => {
  const res = await (dashboardRoute.GET as unknown as (r: Request, c: object) => Promise<Response>)(new Request(`http://localhost/api/v1/dashboard${query}`, { headers: { authorization: `Bearer ${t}` } }), {});
  return { status: res.status, json: (await res.json()) as { data?: Record<string, number>; meta?: Record<string, unknown> } };
};
const rpc = async (from: string | null, to: string | null) => {
  const { data, error } = await u.client.rpc("dashboard_metrics", { p_from: from as unknown as string, p_to: to as unknown as string });
  expect(error).toBeNull();
  return Object.fromEntries(Object.entries(data![0]).map(([k, v]) => [k, Number(v)]));
};

beforeAll(async () => {
  [u, other] = await Promise.all([createUser(), createUser()]);
  token = (await u.client.auth.getSession()).data.session!.access_token;
  otherToken = (await other.client.auth.getSession()).data.session!.access_token;

  const inv1 = await save(-400, -390, 10000); // old, overdue, part-paid long ago
  const inv2 = await save(-10, 10, 20000); // in period, not due
  const inv3 = await save(-5, -1, 30000); // in period, overdue (due yesterday)
  const inv4 = await save(-3, 5, 40000); // cancelled
  await save(-2, 5, 99999); // stays a draft
  for (const id of [inv1, inv2, inv3, inv4]) await issue(id);
  await pay(inv1, 2500, 200);
  await pay(inv2, 5000);
  await pay(inv3, 10000);
  expect((await u.client.rpc("cancel_invoice", { p_invoice_id: inv4 })).error).toBeNull();
});
afterAll(cleanupUsers);

describe("dashboard metrics", () => {
  it("sums the period by issue/payment date and balances as of today; ignores drafts and cancelled", async () => {
    expect(await rpc(nzDate(-30), nzDate(0))).toEqual({
      invoiced_minor: 50000, invoiced_count: 2, // inv2 + inv3 (inv1 is too old, inv4 cancelled, draft ignored)
      received_minor: 15000, // 5000 + 10000 today; the old 2500 is outside the period
      outstanding_minor: 42500, outstanding_count: 3, // 7500 + 15000 + 20000, whatever the period
      overdue_minor: 27500, overdue_count: 2, // inv1 + inv3; due-in-future inv2 is not overdue
    });
  });

  it("all time has no bounds, and outstanding/overdue do not change with the period", async () => {
    const all = await rpc(null, null);
    expect(all).toMatchObject({ invoiced_minor: 60000, invoiced_count: 3, received_minor: 17500, outstanding_minor: 42500, overdue_minor: 27500 });
    const none = await rpc(nzDate(-3000), nzDate(-2999));
    expect(none).toMatchObject({ invoiced_minor: 0, received_minor: 0, outstanding_minor: 42500, overdue_minor: 27500 });
  });

  it("the period boundaries are inclusive", async () => {
    expect((await rpc(nzDate(-5), nzDate(-5))).invoiced_minor).toBe(30000); // inv3 issued exactly 5 days ago
    expect((await rpc(nzDate(-4), nzDate(0))).invoiced_minor).toBe(0);
  });

  it("is served by the API, and one tenant never sees another's numbers", async () => {
    const mine = await metrics(token, "?period=all");
    expect(mine.status).toBe(200);
    expect(mine.json.data).toMatchObject({ invoiced_minor: 60000, received_minor: 17500, outstanding_minor: 42500, overdue_minor: 27500 });
    expect(mine.json.meta).toMatchObject({ period: "all", from: null, to: null });
    const theirs = await metrics(otherToken, "?period=all");
    expect(theirs.json.data).toEqual({ invoiced_minor: 0, invoiced_count: 0, received_minor: 0, outstanding_minor: 0, outstanding_count: 0, overdue_minor: 0, overdue_count: 0 });
    expect((await metrics(token, "?period=bogus")).json.meta).toMatchObject({ period: "fy" });
    expect((await metrics("bad")).status).toBe(401);
    expect((await anonClient().rpc("dashboard_metrics", {})).error).not.toBeNull(); // signed-out callers cannot execute it
  });
});
