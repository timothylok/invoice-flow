import { ServiceError, throwDb } from "./errors";
import { getBusiness } from "./business-service";
import { ilikePattern } from "./search";
import { definedOnly } from "./util";
import type { CatalogueItem, Db, Page } from "./types";
import type { ItemInput, ItemPatch } from "@/lib/validation/item";

export type ItemListOptions = { q?: string; includeInactive?: boolean; page?: number; pageSize?: number };

export async function listItems(db: Db, opts: ItemListOptions = {}): Promise<Page<CatalogueItem>> {
  const page = opts.page ?? 1;
  const pageSize = opts.pageSize ?? 20;
  let query = db.from("catalogue_items").select("*", { count: "exact" });
  if (!opts.includeInactive) query = query.eq("active", true);
  if (opts.q?.trim()) {
    const p = ilikePattern(opts.q);
    if (p) query = query.or(`name.ilike.${p},description.ilike.${p}`);
  }
  const { data, error, count } = await query
    .order("name", { ascending: true })
    .order("id", { ascending: true })
    .range((page - 1) * pageSize, page * pageSize - 1);
  throwDb(error);
  return { rows: data ?? [], total: count ?? 0, page, pageSize };
}

export async function getItem(db: Db, id: string): Promise<CatalogueItem> {
  const { data, error } = await db.from("catalogue_items").select("*").eq("id", id).maybeSingle();
  throwDb(error);
  if (!data) throw new ServiceError("not_found", "Item not found.");
  return data;
}

export async function createItem(db: Db, input: ItemInput): Promise<CatalogueItem> {
  const business = await getBusiness(db);
  const { data, error } = await db
    .from("catalogue_items")
    .insert({ ...input, business_id: business.id })
    .select()
    .single();
  throwDb(error);
  return data;
}

export async function updateItem(db: Db, id: string, patch: ItemPatch): Promise<CatalogueItem> {
  const update = definedOnly(patch);
  if (Object.keys(update).length === 0) return getItem(db, id);
  const { data, error } = await db.from("catalogue_items").update(update).eq("id", id).select().maybeSingle();
  throwDb(error);
  if (!data) throw new ServiceError("not_found", "Item not found.");
  return data;
}
