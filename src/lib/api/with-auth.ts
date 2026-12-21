import "server-only";
import { createClient as createSupabaseClient, type SupabaseClient } from "@supabase/supabase-js";
import { createClient as createCookieClient } from "@/lib/supabase/server";
import { supabaseEnv } from "@/lib/supabase/env";
import type { Database } from "@/types/database";
import { fail, fromError } from "./response";

export type AppSupabase = SupabaseClient<Database>;

export type AuthContext = {
  /** RLS-scoped client acting as the caller. Never the service/secret key. */
  supabase: AppSupabase;
  userId: string;
};

/**
 * Resolves the caller from either:
 *  - `Authorization: Bearer <access_token>` (native/mobile clients), verified server-side
 *    with Supabase Auth, or
 *  - the Supabase session cookies (web).
 * Returns null when unauthenticated.
 */
export async function resolveAuth(request: Request): Promise<AuthContext | null> {
  const header = request.headers.get("authorization");
  if (header) {
    const match = /^Bearer\s+(\S+)$/i.exec(header);
    if (!match) return null;
    const { url, publishableKey } = supabaseEnv();
    const supabase = createSupabaseClient<Database>(url, publishableKey, {
      global: { headers: { Authorization: `Bearer ${match[1]}` } },
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
    const { data, error } = await supabase.auth.getUser(match[1]);
    if (error || !data.user) return null;
    return { supabase, userId: data.user.id };
  }

  const supabase = await createCookieClient();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims?.sub;
  return sub ? { supabase, userId: sub } : null;
}

type Handler<P> = (request: Request, auth: AuthContext, ctx: { params: Promise<P> }) => Promise<Response>;

/** Wraps a route handler so it always runs as an authenticated, RLS-scoped caller. */
export function withAuth<P = Record<string, never>>(handler: Handler<P>) {
  return async (request: Request, ctx: { params: Promise<P> }): Promise<Response> => {
    const auth = await resolveAuth(request);
    if (!auth) return fail("unauthorized", "Sign in to continue.");
    try {
      return await handler(request, auth, ctx);
    } catch (e) {
      return fromError(e);
    }
  };
}
