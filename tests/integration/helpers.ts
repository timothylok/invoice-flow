import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const publishableKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;
const secretKey = process.env.SUPABASE_SECRET_KEY!;

if (!url || !publishableKey || !secretKey) {
  throw new Error("Integration tests need local Supabase env (.env.local). Run `npx supabase start`.");
}
if (!/127\.0\.0\.1|localhost/.test(url)) {
  throw new Error(`Refusing to run integration tests against non-local Supabase: ${url}`);
}

const noSession = { auth: { persistSession: false, autoRefreshToken: false } };

/** Test-only: creates users and cleans up. Never used by app request paths. */
export const admin = createClient(url, secretKey, noSession);

export function anonClient(): SupabaseClient {
  return createClient(url, publishableKey, noSession);
}

export type TestUser = {
  id: string;
  email: string;
  client: SupabaseClient;
  businessId: string;
};

const PASSWORD = "correct-horse-battery";
const created: string[] = [];

export async function createUser(opts: { businessName?: string; gst?: boolean } = {}): Promise<TestUser> {
  const email = `t_${randomUUID().slice(0, 8)}@test.invoiceflow.local`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { business_name: opts.businessName ?? "Test Business" },
  });
  if (error || !data.user) throw error ?? new Error("createUser failed");
  created.push(data.user.id);

  const client = createClient(url, publishableKey, noSession);
  const signIn = await client.auth.signInWithPassword({ email, password: PASSWORD });
  if (signIn.error) throw signIn.error;

  const { data: biz, error: bizErr } = await client.from("businesses").select("id").single();
  if (bizErr) throw bizErr;

  if (opts.gst !== undefined) {
    const { error: e } = await client
      .from("businesses")
      .update({ gst_registered: opts.gst, gst_number: opts.gst ? "123-456-789" : null })
      .eq("id", biz.id);
    if (e) throw e;
  }
  return { id: data.user.id, email, client, businessId: biz.id };
}

export async function cleanupUsers() {
  await Promise.all(created.splice(0).map((id) => admin.auth.admin.deleteUser(id)));
}

export async function createCustomer(u: TestUser, name = "Acme Ltd") {
  const { data, error } = await u.client
    .from("customers")
    .insert({ business_id: u.businessId, name, email: "acme@example.com" })
    .select()
    .single();
  if (error) throw error;
  return data as { id: string };
}

type DraftOpts = {
  items?: { description: string; quantity: number; unit_price_minor: number }[];
  discount_bp?: number;
  tax_rate_bp?: number;
  issue_date?: string;
  due_date?: string;
  customerId?: string;
};

export async function createDraft(u: TestUser, opts: DraftOpts = {}) {
  const customerId = opts.customerId ?? (await createCustomer(u)).id;
  const { data: inv, error } = await u.client
    .from("invoices")
    .insert({
      business_id: u.businessId,
      customer_id: customerId,
      discount_bp: opts.discount_bp ?? 0,
      tax_rate_bp: opts.tax_rate_bp ?? 1500,
      ...(opts.issue_date ? { issue_date: opts.issue_date } : {}),
      ...(opts.due_date ? { due_date: opts.due_date } : {}),
    })
    .select()
    .single();
  if (error) throw error;
  const items = opts.items ?? [{ description: "Consulting", quantity: 1, unit_price_minor: 10000 }];
  const { error: itemsErr } = await u.client
    .from("invoice_items")
    .insert(items.map((it, i) => ({ ...it, invoice_id: inv.id, sort_order: i })));
  if (itemsErr) throw itemsErr;
  return inv as { id: string };
}

export async function issue(u: TestUser, invoiceId: string) {
  return u.client.rpc("issue_invoice", { p_invoice_id: invoiceId });
}

export function nzDate(offsetDays = 0): string {
  const d = new Date(Date.now() + offsetDays * 86_400_000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Pacific/Auckland" }).format(d);
}
