/** Over this (in minor units, GST-inclusive total) a customer identifier is expected on the invoice. */
export const IDENTIFIER_THRESHOLD_MINOR = 100_000;

/**
 * IRD guidance for supplies over $1,000 expects the buyer's name plus one identifier (address,
 * email or phone). We only prompt: issuing is never blocked, and this is not tax advice.
 */
export function needsCustomerIdentifier(
  totalMinor: number,
  customer: { email?: string | null; phone?: string | null; billing_address?: string | null } | undefined,
): boolean {
  if (!customer || totalMinor <= IDENTIFIER_THRESHOLD_MINOR) return false;
  return !(customer.email?.trim() || customer.phone?.trim() || customer.billing_address?.trim());
}
