/** "INV-" + 42 -> "INV-000042". Allocation itself happens in SQL (issue_invoice). */
export function formatInvoiceNumber(prefix: string, n: number): string {
  return `${prefix}${String(n).padStart(6, "0")}`;
}
