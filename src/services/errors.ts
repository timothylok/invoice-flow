/** Thrown by services for caller mistakes; route handlers/actions turn it into 4xx / field errors. */
export class ServiceError extends Error {
  constructor(
    public readonly code: "not_found" | "validation_failed" | "conflict" | "unavailable",
    message: string,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
    this.name = "ServiceError";
  }
}

/** Raised for unexpected database failures; carries the PostgREST code/message for fromDbError. */
export class DbError extends Error {
  constructor(
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = "DbError";
  }
}

export function throwDb(error: { message: string; code?: string } | null): asserts error is null {
  if (error) throw new DbError(error.message, error.code);
}
