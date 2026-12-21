import { nzToday, addDays } from "@/lib/dates";
import { getBusiness } from "@/services/business-service";
import { listCustomers } from "@/services/customer-service";
import { listItems } from "@/services/item-service";
import type { Db } from "@/services/types";

/** Everything the editor needs that doesn't depend on a particular invoice. */
export async function loadEditorData(db: Db, opts: { keepCustomerId?: string } = {}) {
  const [business, customers, items] = await Promise.all([
    getBusiness(db),
    listCustomers(db, { pageSize: 100 }),
    listItems(db, { pageSize: 100 }),
  ]);
  let rows = customers.rows;
  // An existing draft may point at a customer archived since: keep them selectable for that draft.
  if (opts.keepCustomerId && !rows.some((c) => c.id === opts.keepCustomerId)) {
    const { data } = await db.from("customers").select("*").eq("id", opts.keepCustomerId).maybeSingle();
    if (data) rows = [data, ...rows];
  }
  const today = nzToday();
  return {
    business,
    today,
    defaultDue: addDays(today, business.default_payment_terms),
    defaultExpiry: addDays(today, business.default_quote_validity_days),
    customers: rows.map((c) => ({ id: c.id, name: c.name, company_name: c.company_name, email: c.email, phone: c.phone, billing_address: c.billing_address })),
    items: items.rows.map((i) => ({ id: i.id, name: i.name, description: i.description, unit_price_minor: i.unit_price_minor })),
    gst: { registered: business.gst_registered, rateBp: business.gst_rate_bp },
  };
}
