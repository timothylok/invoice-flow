import type { InvoiceViewModel } from "@/features/invoices/domain";
import { cleanHeaderText } from "./resend";

export function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** Plain text plus an escaped HTML twin. Bank details stay in the PDF, not the email body. */
export function renderInvoiceEmail(vm: InvoiceViewModel, personalMessage: string | null) {
  const seller = cleanHeaderText(vm.seller.name);
  const subject = `Invoice ${vm.number ?? ""} from ${seller}`.replace(/\s+/g, " ").trim();
  const lines = [
    `Hi ${vm.buyer.name},`,
    "",
    ...(personalMessage ? [personalMessage.trim(), ""] : []),
    `Please find invoice ${vm.number ?? ""} attached.`,
    `${vm.amountDueLabel ?? "Amount due"}: ${vm.amountDue}`,
    `Due date: ${vm.dueDate}`,
    "",
    `Thanks,`,
    vm.seller.name,
  ];
  const text = lines.join("\n");
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1c1917">` +
    `<p>Hi ${escapeHtml(vm.buyer.name)},</p>` +
    (personalMessage ? `<p style="white-space:pre-line">${escapeHtml(personalMessage.trim())}</p>` : "") +
    `<p>Please find invoice <strong>${escapeHtml(vm.number ?? "")}</strong> attached.</p>` +
    `<p>${escapeHtml(vm.amountDueLabel ?? "Amount due")}: <strong>${escapeHtml(vm.amountDue)}</strong><br>Due date: ${escapeHtml(vm.dueDate)}</p>` +
    `<p>Thanks,<br>${escapeHtml(vm.seller.name)}</p></div>`;
  return { subject, text, html };
}

/** Quote/estimate email: same escaping rules as invoices; no payment request. */
export function renderQuoteEmail(vm: InvoiceViewModel, personalMessage: string | null) {
  const seller = cleanHeaderText(vm.seller.name);
  const doc = vm.title.toLowerCase();
  const total = vm.totals.find((t) => t.key === "total")?.value ?? "";
  const subject = `${vm.title} ${vm.number ?? ""} from ${seller}`.replace(/\s+/g, " ").trim();
  const lines = [
    `Hi ${vm.buyer.name},`,
    "",
    ...(personalMessage ? [personalMessage.trim(), ""] : []),
    `Please find ${doc} ${vm.number ?? ""} attached.`,
    `Total: ${total}`,
    `Valid until: ${vm.dueDate}`,
    "",
    `Reply to this email to accept or ask questions.`,
    "",
    `Thanks,`,
    vm.seller.name,
  ];
  const text = lines.join("\n");
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.5;color:#1c1917">` +
    `<p>Hi ${escapeHtml(vm.buyer.name)},</p>` +
    (personalMessage ? `<p style="white-space:pre-line">${escapeHtml(personalMessage.trim())}</p>` : "") +
    `<p>Please find ${escapeHtml(doc)} <strong>${escapeHtml(vm.number ?? "")}</strong> attached.</p>` +
    `<p>Total: <strong>${escapeHtml(total)}</strong><br>Valid until: ${escapeHtml(vm.dueDate)}</p>` +
    `<p>Reply to this email to accept or ask questions.</p>` +
    `<p>Thanks,<br>${escapeHtml(vm.seller.name)}</p></div>`;
  return { subject, text, html };
}
