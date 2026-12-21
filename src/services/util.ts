/** Drops `undefined` keys so a PATCH only touches fields the caller actually sent. */
export function definedOnly<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T;
}
