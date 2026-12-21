import { Badge } from "@/components/ui/badge";
import type { QuoteDisplayStatus } from "@/features/quotes/domain";
import { cn } from "@/lib/utils";

const LABELS: Record<QuoteDisplayStatus, string> = {
  draft: "Draft",
  issued: "Ready to send",
  sent: "Sent",
  accepted: "Accepted",
  declined: "Declined",
  expired: "Expired",
  converted: "Invoiced",
};

const STYLES: Record<QuoteDisplayStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  issued: "bg-sky-100 text-sky-800",
  sent: "bg-blue-100 text-blue-800",
  accepted: "bg-emerald-100 text-emerald-800",
  declined: "bg-red-100 text-red-800",
  expired: "bg-amber-100 text-amber-900",
  converted: "bg-violet-100 text-violet-800",
};

export function quoteStatusLabel(s: QuoteDisplayStatus) {
  return LABELS[s];
}

export function QuoteStatusBadge({ status }: { status: QuoteDisplayStatus }) {
  return (
    <Badge variant="secondary" className={cn("border-0 font-medium", STYLES[status])}>
      {LABELS[status]}
    </Badge>
  );
}
