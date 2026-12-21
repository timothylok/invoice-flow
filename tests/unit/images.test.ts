import { describe, expect, it } from "vitest";
import { sniffLogo } from "@/lib/images";

const bytes = (...n: number[]) => new Uint8Array(n);
const ascii = (s: string) => Array.from(s).map((c) => c.charCodeAt(0));

describe("sniffLogo", () => {
  it("recognises PNG, JPEG and WebP by signature", () => {
    expect(sniffLogo(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))?.mime).toBe("image/png");
    expect(sniffLogo(bytes(0xff, 0xd8, 0xff, 0xe0))?.mime).toBe("image/jpeg");
    expect(sniffLogo(bytes(...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WEBP")))?.mime).toBe("image/webp");
  });

  it("rejects SVG, HTML, scripts, empty and truncated data", () => {
    expect(sniffLogo(new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'/>"))).toBeNull();
    expect(sniffLogo(new TextEncoder().encode("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffLogo(new Uint8Array())).toBeNull();
    expect(sniffLogo(bytes(0x89, 0x50))).toBeNull();
  });

  it("rejects a RIFF container that is not WebP (e.g. WAV)", () => {
    expect(sniffLogo(bytes(...ascii("RIFF"), 1, 2, 3, 4, ...ascii("WAVE")))).toBeNull();
  });
});
