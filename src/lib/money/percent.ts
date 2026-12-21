/** "15" -> 1500, "15.5" -> 1550, "7.25%" -> 725. Null when invalid or outside 0-100%. */
export function parsePercentInput(input: string): number | null {
  const m = /^(\d+)(?:\.(\d{1,2}))?$/.exec(input.trim().replace(/%$/, "").trim());
  if (!m) return null;
  const bp = Number(m[1]) * 100 + Number((m[2] ?? "").padEnd(2, "0") || "0");
  return bp <= 10000 ? bp : null;
}

/** 1500 -> "15", 1550 -> "15.5", 725 -> "7.25" (for pre-filling inputs). */
export function bpToPercentInput(bp: number): string {
  const whole = Math.floor(bp / 100);
  const frac = String(bp % 100).padStart(2, "0").replace(/0+$/, "");
  return frac ? `${whole}.${frac}` : String(whole);
}
