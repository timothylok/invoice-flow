import Link from "next/link";
import { cn } from "@/lib/utils";

/** Invoices | Quotes switch at the top of both lists (the mobile bottom bar has no room for a fifth item). */
export function DocSwitch({ active }: { active: "invoices" | "quotes" }) {
  const tab = (key: "invoices" | "quotes", label: string) => (
    <Link
      href={`/${key}`}
      aria-current={active === key ? "page" : undefined}
      className={cn("flex h-9 flex-1 items-center justify-center rounded-md text-sm font-medium", active === key ? "bg-background shadow-sm" : "text-muted-foreground hover:text-foreground")}
    >
      {label}
    </Link>
  );
  return (
    <nav aria-label="Documents" className="mb-4 flex rounded-lg bg-muted p-1 sm:max-w-xs">
      {tab("invoices", "Invoices")}
      {tab("quotes", "Quotes")}
    </nav>
  );
}
