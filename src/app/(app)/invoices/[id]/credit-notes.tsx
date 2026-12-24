import { Download, FileText } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { formatDate } from "@/lib/dates";
import { formatMoney } from "@/lib/money";
import type { CreditNote } from "@/services/credit-note-service";

export function CreditNotes({ notes, currency }: { notes: CreditNote[]; currency: string }) {
  if (notes.length === 0) return null;
  return (
    <section aria-label="Credit notes" className="text-sm">
      <h2 className="mb-2 font-medium">Credit notes</h2>
      <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
        {notes.map((n) => (
          <li key={n.id} className="space-y-2 px-4 py-3">
            <div className="flex items-start justify-between gap-3">
              <span className="min-w-0 break-words">
                <strong>{n.credit_note_number}</strong>
                <span className="block text-muted-foreground">{formatDate(n.credit_date)}</span>
                <span className="block text-muted-foreground">{n.reason}</span>
              </span>
              <span className="shrink-0 font-medium">-{formatMoney(n.total_minor, currency)}</span>
            </div>
            <div className="flex gap-2">
              <a href={`/api/v1/credit-notes/${n.id}/pdf`} target="_blank" rel="noopener" className={buttonVariants({ variant: "outline", size: "sm" })}>
                <FileText aria-hidden /> View PDF
              </a>
              <a href={`/api/v1/credit-notes/${n.id}/pdf?download=1`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                <Download aria-hidden /> Download
              </a>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
