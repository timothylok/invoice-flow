import { describe, expect, it } from "vitest";
import { parsePeriod, resolvePeriod } from "@/features/dashboard/period";

describe("resolvePeriod", () => {
  it("financial year runs 1 Apr to 31 Mar and flips on 1 April", () => {
    expect(resolvePeriod("fy", "2027-03-31")).toMatchObject({ from: "2026-04-01", to: "2027-03-31" });
    expect(resolvePeriod("fy", "2027-04-01")).toMatchObject({ from: "2027-04-01", to: "2028-03-31" });
    expect(resolvePeriod("fy", "2026-12-21")).toMatchObject({ from: "2026-04-01", to: "2027-03-31" });
    expect(resolvePeriod("fy", "2026-01-01")).toMatchObject({ from: "2025-04-01", to: "2026-03-31" });
  });
  it("last financial year is the one before", () => {
    expect(resolvePeriod("last_fy", "2026-12-21")).toMatchObject({ from: "2025-04-01", to: "2026-03-31" });
    expect(resolvePeriod("last_fy", "2027-04-01")).toMatchObject({ from: "2026-04-01", to: "2027-03-31" });
  });
  it("this month covers the whole month, including leap February and December", () => {
    expect(resolvePeriod("month", "2028-02-10")).toMatchObject({ from: "2028-02-01", to: "2028-02-29" });
    expect(resolvePeriod("month", "2027-02-10")).toMatchObject({ from: "2027-02-01", to: "2027-02-28" });
    expect(resolvePeriod("month", "2026-12-21")).toMatchObject({ from: "2026-12-01", to: "2026-12-31" });
  });
  it("last 12 months is twelve calendar months ending this month", () => {
    expect(resolvePeriod("last12", "2026-12-21")).toMatchObject({ from: "2026-01-01", to: "2026-12-31" });
    expect(resolvePeriod("last12", "2027-01-05")).toMatchObject({ from: "2026-02-01", to: "2027-01-31" });
    expect(resolvePeriod("last12", "2027-05-31")).toMatchObject({ from: "2026-06-01", to: "2027-05-31" });
  });
  it("all time has no bounds, and unknown input falls back to the financial year", () => {
    expect(resolvePeriod("all", "2026-12-21")).toMatchObject({ from: null, to: null });
    expect(parsePeriod("nonsense")).toBe("fy");
    expect(parsePeriod(undefined)).toBe("fy");
    expect(parsePeriod("month")).toBe("month");
  });
});
