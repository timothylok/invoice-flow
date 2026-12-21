import { describe, expect, it } from "vitest";
import { bpToPercentInput, parsePercentInput } from "@/lib/money/percent";

describe("percent input", () => {
  it.each([["15", 1500], ["15.5", 1550], ["7.25%", 725], ["0", 0], ["100", 10000], [" 12 % ", 1200]])("parses %s", (s, bp) => {
    expect(parsePercentInput(s)).toBe(bp);
  });
  it.each(["", "abc", "-1", "100.01", "101", "1.234", "1e2", "%"])("rejects %j", (s) => {
    expect(parsePercentInput(s)).toBeNull();
  });
  it("round-trips", () => {
    for (const bp of [0, 1, 50, 725, 1500, 1550, 10000]) expect(parsePercentInput(bpToPercentInput(bp))).toBe(bp);
  });
});
