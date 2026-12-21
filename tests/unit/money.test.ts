import { describe, expect, it } from "vitest";
import { MAX_MINOR, formatMoney, minorToInput, parseMoneyInput } from "@/lib/money";

describe("parseMoneyInput", () => {
  it.each([
    ["150", 15000],
    ["150.5", 15050],
    ["150.50", 15050],
    ["0.5", 50],
    ["0.05", 5],
    ["0", 0],
    ["1,234.56", 123456],
    ["$150", 15000],
    ["$ 1,000.00", 100000],
    ["NZD 25", 2500],
    ["  12.30  ", 1230],
    ["0.1", 10],
  ])("parses %s", (input, expected) => {
    expect(parseMoneyInput(input)).toBe(expected);
  });

  it.each(["", " ", "abc", "-5", "1.234", "1..2", "1.", ".5", "1e3", "12 34", "NaN", "Infinity", "$"])(
    "rejects %j",
    (input) => {
      expect(parseMoneyInput(input)).toBeNull();
    },
  );

  it("enforces the maximum", () => {
    expect(parseMoneyInput("999999999.99")).toBe(MAX_MINOR);
    expect(parseMoneyInput("1000000000.00")).toBeNull();
    expect(parseMoneyInput("99999999999999999999")).toBeNull();
  });

  it("is exact where floats are not (19.99 -> 1999, 0.1 + 0.2 style inputs)", () => {
    expect(parseMoneyInput("19.99")).toBe(1999);
    expect(parseMoneyInput("1.15")).toBe(115);
    expect(parseMoneyInput("8.2")).toBe(820);
  });
});

describe("minorToInput", () => {
  it("round-trips with parseMoneyInput", () => {
    for (const n of [0, 1, 5, 10, 99, 100, 101, 15050, 123456789]) {
      expect(parseMoneyInput(minorToInput(n))).toBe(n);
    }
  });
});

describe("formatMoney", () => {
  it("formats NZD with grouping and two decimals", () => {
    expect(formatMoney(123456)).toBe("$1,234.56");
    expect(formatMoney(5)).toBe("$0.05");
    expect(formatMoney(0)).toBe("$0.00");
    expect(formatMoney(MAX_MINOR)).toBe("$999,999,999.99");
  });

  it("supports other currencies from the data model", () => {
    expect(formatMoney(1050, "USD")).toMatch(/US\$10\.50/);
    expect(formatMoney(1050, "EUR")).toMatch(/€10\.50/);
  });
});
