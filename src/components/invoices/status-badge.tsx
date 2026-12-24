import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

import type { DisplayStatus } from "@/features/invoices/domain";

export type { DisplayStatus };

const LABELS: Record<DisplayStatus, string> = {
  draft: "Draft",
  issued: "Issued",
  sent: "Sent",
  partially_paid: "Partially paid",
  paid: "Paid",
  overdue: "Overdue",
  cancelled: "Cancelled",
  credited: "Credited",
  credit_owed: "Credit owed",
};

const STYLES: Record<DisplayStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  issued: "bg-sky-100 text-sky-800",
  sent: "bg-blue-100 text-blue-800",
  partially_paid: "bg-amber-100 text-amber-900",
  paid: "bg-emerald-100 text-emerald-800",
  overdue: "bg-red-100 text-red-800",
  cancelled: "bg-muted text-muted-foreground line-through",
  credited: "bg-muted text-foreground",
  credit_owed: "bg-violet-100 text-violet-900",
};

export function statusLabel(s: DisplayStatus) {
  return LABELS[s];
}

export function StatusBadge({ status }: { status: DisplayStatus }) {
  return (
    <Badge variant="secondary" className={cn("border-0 font-medium", STYLES[status])}>
      {LABELS[status]}
    </Badge>
  );
}
