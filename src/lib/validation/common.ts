import { z } from "zod";

/** Trimmed optional text; "" and null both become null; undefined stays undefined (= untouched on PATCH). */
export const optionalText = (max: number) =>
  z
    .union([z.string(), z.null()])
    .optional()
    .transform((v) => (v == null ? v : v.trim() === "" ? null : v.trim()))
    .pipe(z.string().max(max, `Use ${max} characters or fewer.`).nullable().optional());

export const optionalEmail = z
  .union([z.string(), z.null()])
  .optional()
  .transform((v) => (v == null ? v : v.trim() === "" ? null : v.trim().toLowerCase()))
  .pipe(z.email("Enter a valid email address.").max(254).nullable().optional());

export const requiredText = (max: number, message = "This field is required.") =>
  z.string().trim().min(1, message).max(max, `Use ${max} characters or fewer.`);

export const uuidSchema = z.uuid();

export const paginationSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});
