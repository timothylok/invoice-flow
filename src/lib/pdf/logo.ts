import "server-only";
import type { AppSupabase } from "@/lib/api/with-auth";
import { sniffLogo } from "@/lib/images";

/**
 * Fetches the business logo for the PDF through the caller's RLS-scoped client.
 * react-pdf renders only PNG and JPEG, so WebP (allowed for uploads) is skipped, as is any failure:
 * a missing logo must never stop an invoice from being produced.
 */
export async function loadLogoForPdf(db: AppSupabase, logoPath: string | null) {
  if (!logoPath) return null;
  try {
    const { data, error } = await db.storage.from("business-logos").download(logoPath);
    if (error || !data) return null;
    const bytes = Buffer.from(await data.arrayBuffer());
    const kind = sniffLogo(bytes);
    if (kind?.mime === "image/png") return { data: bytes, format: "png" as const };
    if (kind?.mime === "image/jpeg") return { data: bytes, format: "jpg" as const };
    return null;
  } catch {
    return null;
  }
}
