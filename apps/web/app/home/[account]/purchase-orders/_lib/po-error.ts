/**
 * Build a fully-serializable description of an unknown thrown value for logging.
 *
 * pino logs a thrown Error / PostgrestError as `{}` because their fields
 * (message, stack, and PostgREST's code/details/hint) are NON-enumerable, so a
 * naive `logger.error({ error })` captures nothing. This copies own properties
 * INCLUDING non-enumerable ones so the real cause (e.g. Postgres error code)
 * actually lands in the logs.
 */
export function describeError(error: unknown): Record<string, unknown> {
  if (error === null || typeof error !== 'object') {
    return { value: String(error) };
  }

  const out: Record<string, unknown> = {};

  if (error instanceof Error) {
    out.name = error.name;
    out.message = error.message;
    out.stack = error.stack;
  }

  for (const key of Object.getOwnPropertyNames(error)) {
    try {
      out[key] = (error as Record<string, unknown>)[key];
    } catch {
      // ignore property getters that throw
    }
  }

  return out;
}
