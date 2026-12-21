export type LogoKind = { mime: "image/png" | "image/jpeg" | "image/webp" };

export const MAX_LOGO_BYTES = 1_048_576;

/** Identifies an allowed raster image from its leading bytes (never trust the client's content type). SVG is deliberately unsupported. */
export function sniffLogo(bytes: Uint8Array): LogoKind | null {
  const startsWith = (sig: number[], offset = 0) => sig.every((b, i) => bytes[offset + i] === b);
  if (bytes.length >= 8 && startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return { mime: "image/png" };
  if (bytes.length >= 3 && startsWith([0xff, 0xd8, 0xff])) return { mime: "image/jpeg" };
  if (bytes.length >= 12 && startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) {
    return { mime: "image/webp" };
  }
  return null;
}
