import { ServiceError, throwDb } from "./errors";
import { getBusiness } from "./business-service";
import { ilikePattern } from "./search";
import { definedOnly } from "./util";
import type { Customer, Db, Page } from "./types";
import type { CustomerInput, CustomerPatch } from "@/lib/validation/customer";

export type CustomerListOptions = { q?: string; includeArchived?: boolean; page?: number; pageSize?: number };

export async function listCustomers(db: Db, opts: CustomerListOptions = {}): Promise<Page<Customer>> {
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 20;
  let query = db.from("customers").select("*", { count: "exact" });
  if (!opts.includeArchived) query = query.is("archived_at", null);
  if (opts.q?.trim()) {
    const p = ilikePattern(opts.q);
    if (p) query = query.or(`name.ilike.${p},company_name.ilike.${p},email.ilike.${p}`);
  }
  const { data, error, count } = await query
    .order("name", { ascending: true })
    .order("id", { ascending: true })
    .range((page - 1) * pageSize, page * pageSize - 1);
  throwDb(error);
  return { rows: data ?? [], total: count ?? 0, page, pageSize };
}

export async function getCustomer(db: Db, id: string): Promise<Customer> {
  const { data, error } = await db.from("customers").select("*").eq("id", id).maybeSingle();
  throwDb(error);
  if (!data) throw new ServiceError("not_found", "Customer not found.");
  return data;
}

export async function createCustomer(db: Db, input: CustomerInput): Promise<Customer> {
  const business = await getBusiness(db);
  const { data, error } = await db
    .from("customers")
    .insert({ ...input, business_id: business.id })
    .select()
    .single();
  throwDb(error);
  return data;
}

export async function updateCustomer(db: Db, id: string, patch: CustomerPatch): Promise<Customer> {
  const update = definedOnly(patch);
  if (Object.keys(update).length === 0) return getCustomer(db, id);
  const { data, error } = await db.from("customers").update(update).eq("id", id).select().maybeSingle();
  throwDb(error);
  if (!data) throw new ServiceError("not_found", "Customer not found.");
  return data;
}

/** Archive instead of delete: customers referenced by invoices must stay. */
export async function setCustomerArchived(db: Db, id: string, archived: boolean): Promise<Customer> {
  const { data, error } = await db
    .from("customers")
    .update({ archived_at: archived ? new Date().toISOString() : null })
    .eq("id", id)
    .select()
    .maybeSingle();
  throwDb(error);
  if (!data) throw new ServiceError("not_found", "Customer not found.");
  return data;
}
