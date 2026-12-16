import 'server-only';

// ----------------------------------------------------------------
// Shipment email ingestion — configurable limits.
//
// Env-driven so they can be tuned per environment without a code change
// (the user asked for configurable limits we can raise later).
// ----------------------------------------------------------------

function positiveIntFromEnv(name: string, fallback: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const SHIPMENT_EMAIL_LIMITS = {
  /** Max size of a single attachment we will download + parse. */
  maxAttachmentBytes: positiveIntFromEnv(
    'SHIPMENT_EMAIL_MAX_ATTACHMENT_BYTES',
    5 * 1024 * 1024,
  ),
  /** Max data rows (excluding the header) accepted from one attachment. */
  maxRows: positiveIntFromEnv('SHIPMENT_EMAIL_MAX_ROWS', 2000),
  /** How many shipment emails one cron run processes. */
  batchSize: positiveIntFromEnv('SHIPMENT_EMAIL_BATCH_SIZE', 10),
} as const;
