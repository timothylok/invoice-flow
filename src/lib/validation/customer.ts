import { z } from "zod";
import { optionalEmail, optionalText, requiredText } from "./common";

export const customerInputSchema = z.object({
  name: requiredText(200, "Enter the customer's name."),
  company_name: optionalText(200),
  email: optionalEmail,
  phone: optionalText(50),
  billing_address: optionalText(500),
  notes: optionalText(2000),
});

export const customerPatchSchema = customerInputSchema.partial();

export type CustomerInput = z.infer<typeof customerInputSchema>;
export type CustomerPatch = z.infer<typeof customerPatchSchema>;
