import { fromError } from "@/lib/api/response";
import { parseIdParam } from "@/lib/api/request";
import { withAuth } from "@/lib/api/with-auth";
import { buildCreditNotePdf, creditNotePdfFilename } from "@/services/credit-note-service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/v1/credit-notes/:id/pdf renders on demand (never stored). `?download=1` forces a download. */
export const GET = withAuth<{ id: string }>(async (request, { supabase }, { params }) => {
  const id = parseIdParam((await params).id);
  if (!id.ok) return id.response;
  try {
    const { vm, pdf } = await buildCreditNotePdf(supabase, id.value);
    const download = new URL(request.url).searchParams.get("download") === "1";
    return new Response(new Uint8Array(pdf), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `${download ? "attachment" : "inline"}; filename="${creditNotePdfFilename(vm.number ?? "credit-note")}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (e) {
    return fromError(e);
  }
});
