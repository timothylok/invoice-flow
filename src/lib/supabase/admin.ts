import "server-only";
import { createClient } from "@supabase/supabase-js";
import { supabaseEnv } from "./env";
import type { Database } from "@/types/database";

/**
 * Service-role client. It bypasses RLS, so it is used ONLY by the provider webhook, which has no signed-in user,
 * and only to call record_email_delivery_event. Never use it for anything that has a user session.
 */
export function createAdminClient() {
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!key) throw new Error("SUPABASE_SECRET_KEY is not set.");
  return createClient<Database>(supabaseEnv().url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
