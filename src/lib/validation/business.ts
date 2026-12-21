import { z } from "zod";
import { optionalEmail, optionalText, requiredText } from "./common";

export const CURRENCIES = ["NZD", "AUD", "USD", "GBP", "EUR", "CAD", "SGD"] as const;

/** IRD/GST numbers are 8 or 9 digits, usually written 12-345-678. Format only; the IRD checksum is not verified. */
export const gstNumberSchema = z
  .string()
  .trim()
  .refine((v) => /^\d{8,9}$/.test(v.replace(/[-\s]/g, "")), "Enter your 8 or 9 digit GST number.");

const website = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => {
    if (v == null) return v;
    const t = v.trim();
    if (t === "") return null;
    return /^https?:\/\//i.test(t) ? t : `https://${t}`;
  })
  .pipe(
    z
      .url("Enter a valid web address.")
      .max(300)
      .refine((u) => /^https?:\/\//i.test(u), "Enter a valid web address.")
      .nullable()
      .optional(),
  );

const profileShape = {
  name: requiredText(200, "Enter your business name."),
  contact_person: optionalText(200),
  email: optionalEmail,
  phone: optionalText(50),
  address: optionalText(500),
  website,
  gst_registered: z.boolean(),
  gst_number: optionalText(30),
};

const invoicingShape = {
  currency: z.enum(CURRENCIES, "Choose a currency."),
  gst_rate_bp: z.number("Enter a GST rate like 15.").int().min(0).max(10000, "The rate cannot exceed 100%."),
  bank_account_name: optionalText(200),
  bank_account_number: optionalText(40),
  payment_instructions: optionalText(1000),
  invoice_prefix: z
    .string()
    .trim()
    .max(10, "Use 10 characters or fewer.")
    .regex(/^[A-Za-z0-9\-_/]*$/, "Use letters, numbers, - _ or / only."),
  default_payment_terms: z
    .number("Enter a whole number of days.")
    .int("Enter a whole number of days.")
    .min(0, "Terms cannot be negative.")
    .max(365, "Terms cannot exceed 365 days."),
  quote_prefix: z
    .string()
    .trim()
    .max(10, "Use 10 characters or fewer.")
    .regex(/^[A-Za-z0-9\-_/]*$/, "Use letters, numbers, - _ or / only."),
  default_quote_validity_days: z
    .number("Enter a whole number of days.")
    .int("Enter a whole number of days.")
    .min(1, "Quotes must be valid for at least 1 day.")
    .max(365, "Validity cannot exceed 365 days."),
};

function gstNumberRule<T extends { gst_registered?: boolean; gst_number?: string | null }>(v: T, ctx: z.RefinementCtx) {
  if (v.gst_registered && !v.gst_number) {
    ctx.addIssue({ code: "custom", path: ["gst_number"], message: "Enter your GST number to be GST registered." });
  } else if (v.gst_number) {
    const r = gstNumberSchema.safeParse(v.gst_number);
    if (!r.success) ctx.addIssue({ code: "custom", path: ["gst_number"], message: r.error.issues[0].message });
  }
}

export const businessProfileSchema = z.object(profileShape).superRefine(gstNumberRule);
export const invoicingSettingsSchema = z.object(invoicingShape);

function gstNumberFormatRule(v: { gst_number?: string | null }, ctx: z.RefinementCtx) {
  if (v.gst_number) {
    const r = gstNumberSchema.safeParse(v.gst_number);
    if (!r.success) ctx.addIssue({ code: "custom", path: ["gst_number"], message: r.error.issues[0].message });
  }
}

/**
 * PATCH /api/v1/business: any subset of both groups. "Registered requires a number" depends on
 * the stored row, so business-service checks it after merging; only the format is checked here.
 */
export const businessPatchSchema = z
  .object({ ...profileShape, ...invoicingShape })
  .partial()
  .superRefine(gstNumberFormatRule);

export type BusinessProfileInput = z.infer<typeof businessProfileSchema>;
export type InvoicingSettingsInput = z.infer<typeof invoicingSettingsSchema>;
export type BusinessPatch = z.infer<typeof businessPatchSchema>;
