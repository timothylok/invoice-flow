import { z } from "zod";
import { MAX_MINOR } from "@/lib/money";
import { optionalText, requiredText } from "./common";

export const UNIT_TYPES = ["each", "hour", "day", "week", "month", "job", "item", "kg", "m", "m2"] as const;

export const itemInputSchema = z.object({
  name: requiredText(200, "Enter an item name."),
  description: optionalText(1000),
  unit_price_minor: z
    .number("Enter a price like 150 or 150.00.")
    .int("Enter a price like 150 or 150.00.")
    .min(0, "The price cannot be negative.")
    .max(MAX_MINOR, "That price is too large."),
  unit_type: z.enum(UNIT_TYPES, "Choose a unit.").default("each"),
  active: z.boolean().default(true),
});

export const itemPatchSchema = itemInputSchema.partial();

export type ItemInput = z.infer<typeof itemInputSchema>;
export type ItemPatch = z.infer<typeof itemPatchSchema>;
