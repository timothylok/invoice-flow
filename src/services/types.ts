import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database, Tables } from "@/types/database";

export type Db = SupabaseClient<Database>;
export type Business = Tables<"businesses">;
export type Customer = Tables<"customers">;
export type CatalogueItem = Tables<"catalogue_items">;

export type Page<T> = { rows: T[]; total: number; page: number; pageSize: number };
