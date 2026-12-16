/**
 * The currency used when neither a user nor their organisation has chosen one.
 *
 * Lives here rather than in resolve-base-currency.ts because that module is
 * `server-only` and this constant is also needed by client components (the
 * rate-card display-currency context). Keep it as the single definition —
 * resolve-base-currency re-exports it so server callers have one import.
 */
export const DEFAULT_BASE_CURRENCY = 'AUD';
