/**
 * TRZ-WEB-OPS · ops desktop configuration keys + the ASM-10 LR number formatter.
 *
 * Registered into the ConfigService at runtime (`new ConfigService(load, OPS_CONFIG_KEYS)`), the
 * extension path the service exists for, so the built-in registry in configService.ts stays untouched
 * by this lane. Every value here is a tenant decision, never a compiled-in constant:
 *
 *   lr.number_format                     ASM-10 swap point (docs/14): {branch}/{yy}/{seq6} until
 *                                        BLIS samples arrive (AT-OPS-016). Read with getRequired: an LR
 *                                        number is a document identifier, so an unconfigured tenant
 *                                        fails loudly rather than numbering off a default.
 *   job.number_format                    TRZ-271 · the master-level job number (1A-LR-023, OQ-018). The
 *                                        format agreed on 7 Nov 2026 is a placeholder, JOB/{yy}/{seq6},
 *                                        until Broekman's convention arrives (OQ-014). Unlike the LR
 *                                        format it has a working default: the DATABASE issues the
 *                                        number as a master is inserted (dom139), so a tenant without
 *                                        the row is numbered off the same default rather than refused.
 *   ops.exceptions.weight_variance_pct   airline-confirmed vs CFS (airport) weight, percent, above which
 *                                        the LR is an exception on the board
 *   ops.exceptions.pod_pending_hours     hours after delivery without a POD before it is an exception
 *   ops.exceptions.booking_waiting_hours hours a requested booking may wait before it is flagged
 *
 * BOUNDARY · Q-04..Q-12 NOT ENCODED. Thresholds are operator preferences, not client answers.
 * The formatter mirrors public.format_lr_number (032) so the desktop can show what the next number
 * will look like; the number itself is only ever issued by public.next_lr_number inside the command.
 */
import { InvalidConfigValueError, type ConfigKeyDefinition } from './configService';

export const LR_NUMBER_FORMAT_KEY = 'lr.number_format';
// TENANT-NEUTRAL, since migration 096. This was 'BLIS/{branch}/{yy}/{seq6}': BLIS is Broekman's
// own LR series, and a product default carrying one client's prefix hands it to every other tenant.
// Broekman's value is that tenant's row (scripts/seed-demo-ops.sql); the seeded default for a new
// tenant is this one (public.seed_default_ops_config, migration 096). ASM-10 is unchanged - the
// FORMAT is still assumed and still blocked on AT-OPS-016 - but it is now one tenant's assumption.
// No document is ever numbered off this value: every caller reads the key with getRequired.
export const LR_NUMBER_FORMAT_DEFAULT = '{branch}/{yy}/{seq6}';
export const JOB_NUMBER_FORMAT_KEY = 'job.number_format';
// The same string as the default in public.trz_master_shipment_job_number and public.next_job_number (dom139).
export const JOB_NUMBER_FORMAT_DEFAULT = 'JOB/{yy}/{seq6}';
export const WEIGHT_VARIANCE_PCT_KEY = 'ops.exceptions.weight_variance_pct';
export const POD_PENDING_HOURS_KEY = 'ops.exceptions.pod_pending_hours';
export const BOOKING_WAITING_HOURS_KEY = 'ops.exceptions.booking_waiting_hours';

/** A format must carry a sequence placeholder; everything else is literal or one of the named tokens. */
export function parseLrNumberFormat(raw: unknown): string {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new InvalidConfigValueError(LR_NUMBER_FORMAT_KEY, 'expected a non-empty string');
  }
  if (!raw.includes('{seq6}') && !raw.includes('{seq}')) {
    throw new InvalidConfigValueError(LR_NUMBER_FORMAT_KEY, 'needs a {seq6} or {seq} placeholder');
  }
  return raw;
}

export interface LrNumberParts {
  readonly branch: string;
  readonly yy: string;
  readonly seq: number;
}

/** Same substitution rules as public.format_lr_number (032): {branch} {yy} {seq6} {seq}. */
export function formatLrNumber(format: string, parts: LrNumberParts): string {
  return format
    .replaceAll('{branch}', parts.branch)
    .replaceAll('{yy}', parts.yy)
    .replaceAll('{seq6}', String(parts.seq).padStart(6, '0'))
    .replaceAll('{seq}', String(parts.seq));
}

/** A job number format must carry a sequence placeholder, as public.next_job_number (dom139) requires. */
export function parseJobNumberFormat(raw: unknown): string {
  if (typeof raw !== 'string' || raw.trim() === '') {
    throw new InvalidConfigValueError(JOB_NUMBER_FORMAT_KEY, 'expected a non-empty string');
  }
  if (!raw.includes('{seq6}') && !raw.includes('{seq}')) {
    throw new InvalidConfigValueError(JOB_NUMBER_FORMAT_KEY, 'needs a {seq6} or {seq} placeholder');
  }
  return raw;
}

/** Same substitution rules as public.format_job_number (dom139): {yy} {seq6} {seq}. For showing what a number will look like; the number itself is only issued by the database. */
export function formatJobNumber(format: string, parts: { readonly yy: string; readonly seq: number }): string {
  return format
    .replaceAll('{yy}', parts.yy)
    .replaceAll('{seq6}', String(parts.seq).padStart(6, '0'))
    .replaceAll('{seq}', String(parts.seq));
}

const positiveNumber = (key: string, max?: number) => (raw: unknown): number => {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw <= 0) {
    throw new InvalidConfigValueError(key, `expected a number > 0, got ${JSON.stringify(raw)}`);
  }
  if (max !== undefined && raw > max) throw new InvalidConfigValueError(key, `expected <= ${max}, got ${raw}`);
  return raw;
};

export const OPS_CONFIG_KEYS: ReadonlyArray<ConfigKeyDefinition<unknown>> = [
  {
    key: LR_NUMBER_FORMAT_KEY,
    scope: 'tenant',
    defaultValue: LR_NUMBER_FORMAT_DEFAULT,
    parse: parseLrNumberFormat,
    description: 'ASM-10 · LR number format. Tokens: {branch} (origin airport code), {yy}, {seq6}, {seq}. Swap when BLIS samples arrive.',
  } satisfies ConfigKeyDefinition<string>,
  {
    key: JOB_NUMBER_FORMAT_KEY,
    scope: 'tenant',
    defaultValue: JOB_NUMBER_FORMAT_DEFAULT,
    parse: parseJobNumberFormat,
    description: 'TRZ-271 · job number format for master shipments, the reference vendors quote. Tokens: {yy}, {seq6}, {seq}. Placeholder until the client confirms its convention (OQ-014).',
  } satisfies ConfigKeyDefinition<string>,
  {
    key: WEIGHT_VARIANCE_PCT_KEY,
    scope: 'tenant',
    defaultValue: 5,
    parse: positiveNumber(WEIGHT_VARIANCE_PCT_KEY, 100),
    description: 'Board exception when |airline weight - CFS weight| / CFS weight exceeds this percent.',
  } satisfies ConfigKeyDefinition<number>,
  {
    key: POD_PENDING_HOURS_KEY,
    scope: 'tenant',
    defaultValue: 48,
    parse: positiveNumber(POD_PENDING_HOURS_KEY),
    description: 'Board exception when an LR is delivered this many hours without a POD received.',
  } satisfies ConfigKeyDefinition<number>,
  {
    key: BOOKING_WAITING_HOURS_KEY,
    scope: 'tenant',
    defaultValue: 4,
    parse: positiveNumber(BOOKING_WAITING_HOURS_KEY),
    description: 'A requested booking older than this many hours is flagged as waiting too long.',
  } satisfies ConfigKeyDefinition<number>,
];
