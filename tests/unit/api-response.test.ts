// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { fail, fromDbError, ok } from "@/lib/api/response";

describe("api envelope", () => {
  it("wraps success in { data }", async () => {
    const res = ok({ a: 1 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: { a: 1 } });
  });

  it("wraps failures in { error: { code, message } } with the right status", async () => {
    const res = fail("unauthorized", "Sign in to continue.");
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: "unauthorized", message: "Sign in to continue." } });
  });
});

describe("fromDbError", () => {
  it("maps known SQL errors to HTTP statuses", async () => {
    expect(fromDbError({ message: "invoice_not_found" }).status).toBe(404);
    expect(fromDbError({ message: "invoice_locked" }).status).toBe(409);
    expect(fromDbError({ message: "payment_exceeds_balance" }).status).toBe(422);
    expect(fromDbError({ message: "rate_limited" }).status).toBe(429);
    expect(fromDbError({ message: "x", code: "42501" }).status).toBe(403);
  });

  it("never leaks unknown database messages", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const res = fromDbError({ message: 'relation "secret_table" does not exist', code: "42P01" });
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("secret_table");
    spy.mockRestore();
  });
});
