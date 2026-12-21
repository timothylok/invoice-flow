import type { ZodType, z } from "zod";
import { fail, validationFailed } from "./response";
import { paginationSchema, uuidSchema } from "@/lib/validation/common";

type Parsed<T> = { ok: true; value: T } | { ok: false; response: Response };

/** Reads a JSON object body (max ~100 KB) and validates it. */
export async function parseJsonBody<S extends ZodType>(request: Request, schema: S): Promise<Parsed<z.infer<S>>> {
  const text = await request.text();
  if (text.length > 100_000) return { ok: false, response: fail("bad_request", "The request body is too large.") };
  let raw: unknown;
  try {
    raw = text ? JSON.parse(text) : undefined;
  } catch {
    return { ok: false, response: fail("bad_request", "The request body is not valid JSON.") };
  }
  if (raw === null || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, response: fail("bad_request", "Send a JSON object.") };
  }
  const r = schema.safeParse(raw);
  return r.success ? { ok: true, value: r.data } : { ok: false, response: validationFailed(r.error) };
}

export function parsePagination(request: Request) {
  const sp = new URL(request.url).searchParams;
  const r = paginationSchema.safeParse({
    page: sp.get("page") ?? undefined,
    pageSize: sp.get("pageSize") ?? undefined,
  });
  return r.success ? r.data : { page: 1, pageSize: 20 };
}

/** Route params that aren't UUIDs can't exist: answer 404 instead of leaking a database error. */
export function parseIdParam(id: string): Parsed<string> {
  const r = uuidSchema.safeParse(id);
  return r.success ? { ok: true, value: r.data } : { ok: false, response: fail("not_found", "Not found.") };
}

export function pageMeta(p: { page: number; pageSize: number; total: number }) {
  return { page: p.page, pageSize: p.pageSize, total: p.total, totalPages: Math.max(1, Math.ceil(p.total / p.pageSize)) };
}
