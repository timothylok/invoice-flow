/**
 * Makes user text safe to embed in a PostgREST `or(...)` filter with ilike:
 * strips the characters that structure the filter (, ( ) and quotes) and escapes LIKE wildcards.
 * Returns null when nothing searchable remains.
 */
export function ilikePattern(q: string): string | null {
  const cleaned = q.trim().slice(0, 100).replace(/[,()"'\\]/g, " ").replace(/[%_]/g, (c) => `\\${c}`);
  const t = cleaned.trim();
  // Nothing searchable left (e.g. only punctuation): no filter, rather than "%%".
  return t === "" ? null : `%${t}%`;
}
