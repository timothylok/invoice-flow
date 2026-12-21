import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GET as getBusiness } from "@/app/api/v1/business/route";
import { cleanupUsers, createUser, type TestUser } from "./helpers";

let a: TestUser;
let b: TestUser;
let tokenA: string;
let tokenB: string;

const call = (headers: Record<string, string>) =>
  getBusiness(new Request("http://localhost/api/v1/business", { headers }), { params: Promise.resolve({}) });

beforeAll(async () => {
  [a, b] = await Promise.all([createUser({ businessName: "Alpha Ltd" }), createUser({ businessName: "Beta Ltd" })]);
  tokenA = (await a.client.auth.getSession()).data.session!.access_token;
  tokenB = (await b.client.auth.getSession()).data.session!.access_token;
});
afterAll(cleanupUsers);

describe("bearer-token auth (mobile clients)", () => {
  it("returns the caller's own business", async () => {
    const res = await call({ authorization: `Bearer ${tokenA}` });
    expect(res.status).toBe(200);
    expect((await res.json()).data.name).toBe("Alpha Ltd");
    const resB = await call({ authorization: `Bearer ${tokenB}` });
    expect((await resB.json()).data.name).toBe("Beta Ltd");
  });

  it.each([
    ["garbage token", "Bearer not.a.token"],
    ["wrong scheme", "Basic abc"],
    ["empty bearer", "Bearer "],
    ["tampered token", ""],
  ])("rejects %s with a 401 envelope", async (name) => {
    const header = name === "tampered token" ? `Bearer ${tokenA.slice(0, -4)}AAAA` : name === "garbage token" ? "Bearer not.a.token" : name === "wrong scheme" ? "Basic abc" : "Bearer ";
    const res = await call({ authorization: header });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ error: { code: "unauthorized", message: "Sign in to continue." } });
  });

  it("the publishable key alone is not a user identity", async () => {
    const res = await call({ authorization: `Bearer ${process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY}` });
    expect(res.status).toBe(401);
  });
});
