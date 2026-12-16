import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '~/lib/database.types';

/**
 * Phase 50 — Audit-trail helpers for editable invoice detail fields (D-05).
 *
 * Centralizes: (a) shallow diff between two row shapes, (b) per-field audit
 * writes flagged `is_user_correction=true`, (c) read-side derivation of the
 * latest per-field correction metadata used by the corrected-field badge.
 *
 * ---------------------------------------------------------------------------
 * I-01 — Makerkit invariant note
 * ---------------------------------------------------------------------------
 * In this codebase, for PERSONAL accounts the value of `public.accounts.id`
 * EQUALS the value of `auth.users.id` (set by the `kit.setup_new_user`
 * trigger — see `schemas/03-accounts.sql`). This is why we can read
 * `accounts.email WHERE id = invoice_audit_trail.user_id` to recover the
 * editing user's email WITHOUT joining to the RLS-protected `auth.users`
 * table. Team-account ids do NOT equal user ids — but every authenticated
 * user has exactly one personal account whose id IS the user id, so the
 * join is well-defined for any `user_id` value written by an authenticated
 * request.
 * ---------------------------------------------------------------------------
 */

// ---------------------------------------------------------------------------
// Public types
// ---------------------------------------------------------------------------

export interface FieldChange {
  field: string;
  oldValue: unknown;
  newValue: unknown;
}

export interface CorrectionMeta {
  userId: string | null;
  userEmail: string | null;
  timestamp: string;
}

/**
 * W-03 — Map type is the SERVER-INTERNAL shape (used inside helpers and
 * server actions). Maps are NOT serializable by React Server Components, so
 * this type must NEVER cross the server→client boundary.
 */
export type CorrectedFieldsMap = Map<string, CorrectionMeta>;

/**
 * W-03 — Record type is the WIRE FORMAT that crosses the server→client
 * boundary. Server components and server actions must convert via
 * `correctedFieldsToRecord(map)` before passing to client components.
 * Component props (plans 50-06, 50-07) consume this type, not the Map.
 */
export type CorrectedFieldsRecord = Record<string, CorrectionMeta>;

// ---------------------------------------------------------------------------
// W-03 serializer
// ---------------------------------------------------------------------------

/**
 * Convert a server-internal `CorrectedFieldsMap` into the wire-format
 * `CorrectedFieldsRecord`. Server Components MUST call this before passing
 * corrected-field data to any client component. Returns `{}` for an empty
 * map.
 */
export function correctedFieldsToRecord(
  map: CorrectedFieldsMap,
): CorrectedFieldsRecord {
  const record: CorrectedFieldsRecord = {};
  for (const [field, meta] of map) {
    record[field] = meta;
  }
  return record;
}

// ---------------------------------------------------------------------------
// diffFields — shallow diff
// ---------------------------------------------------------------------------

/**
 * Shallow diff between a row currently in the DB and a partial update.
 * Returns one `FieldChange` per field where:
 *   - the field name appears in the `fields` allow-list, AND
 *   - the new value is NOT `undefined` (partial-update semantics — callers
 *     can omit fields they do not want to update), AND
 *   - the old and new values differ (strict-inequality).
 *
 * The `fields` allow-list prevents accidental audits on internal columns
 * (e.g. `id`, `created_at`) — callers must explicitly enumerate which
 * fields are user-editable.
 */
export function diffFields<T extends Record<string, unknown>>(
  oldObj: T,
  newObj: Partial<T>,
  fields: Array<keyof T>,
): FieldChange[] {
  const changes: FieldChange[] = [];
  for (const field of fields) {
    const newVal = newObj[field];
    if (newVal === undefined) continue;
    const oldVal = oldObj[field];
    if (oldVal !== newVal) {
      changes.push({
        field: String(field),
        oldValue: oldVal ?? null,
        newValue: newVal ?? null,
      });
    }
  }
  return changes;
}

// ---------------------------------------------------------------------------
// writeUserCorrectionAudit — per-field audit write
// ---------------------------------------------------------------------------

/**
 * Phase 50 (D-05) — Write one row PER changed field to
 * `public.invoice_audit_trail`. Every row is flagged
 * `is_user_correction=true` so the corrected-field badge (plans 50-05 /
 * 50-07) can derive which fields were user-corrected.
 *
 * No-op when `changes` is empty (avoids a wasted round-trip on saves that
 * end up touching nothing).
 *
 * NOTE: the `is_user_correction` column is added by Plan 50-01 and the
 * migration is applied by the user during Wave 2 (Plan 50-09). Until that
 * migration runs, the generated `Database` types will not contain this
 * column and TypeScript will reject this insert payload — that is expected
 * and documented in the Plan 50-09 acceptance criteria.
 */
export async function writeUserCorrectionAudit(
  client: SupabaseClient<Database>,
  params: {
    invoiceId: string;
    tableName: string;
    recordId: string;
    userId: string;
    changes: FieldChange[];
  },
): Promise<void> {
  if (params.changes.length === 0) return;

  const rows = params.changes.map((c) => ({
    invoice_id: params.invoiceId,
    table_name: params.tableName,
    record_id: params.recordId,
    action: 'UPDATE',
    changed_data: {
      field: c.field,
      old_value: c.oldValue,
      new_value: c.newValue,
    },
    user_id: params.userId,
    is_user_correction: true,
  }));

  const { error } = await client
    .from('invoice_audit_trail')
    .insert(rows as never);
  if (error) {
    throw new Error(`Failed to write audit trail: ${error.message}`);
  }
}

// ---------------------------------------------------------------------------
// getCorrectedFieldsForInvoice — read-side derivation
// ---------------------------------------------------------------------------

/**
 * Phase 50 (D-09) — Derive per-field correction metadata from
 * `invoice_audit_trail`. Used by `corrected-field-badge.tsx` to know which
 * fields display the pencil icon and what tooltip text to render on hover.
 *
 * Handles BOTH audit-trail shapes:
 *  1. NEW per-field shape (Phase 50 writes via `writeUserCorrectionAudit`):
 *     `{ field: string, old_value: unknown, new_value: unknown }`
 *  2. LEGACY shape from `line-item-actions.ts` audit inserts:
 *     `{ old: { ...fields }, new: { ...fields } }`
 *
 * For the legacy shape, every key in the `new` object becomes a separate
 * corrected-field entry (so editing a line item's `description`, `quantity`
 * etc. in a single legacy audit row produces multiple Map entries).
 *
 * Rows are queried timestamp-descending, so the FIRST occurrence of a field
 * is always its LATEST correction — `map.has(field)` short-circuits older
 * entries.
 *
 * Returns the server-internal `CorrectedFieldsMap`. Callers passing this to
 * Client Components MUST serialize via `correctedFieldsToRecord()` (W-03).
 */
export async function getCorrectedFieldsForInvoice(
  client: SupabaseClient<Database>,
  invoiceId: string,
): Promise<CorrectedFieldsMap> {
  const map: CorrectedFieldsMap = new Map();

  const { data, error } = await client
    .from('invoice_audit_trail')
    .select('changed_data, timestamp, user_id')
    .eq('invoice_id', invoiceId)
    .eq('is_user_correction', true as never)
    .order('timestamp', { ascending: false });

  if (error || !data) return map;

  for (const row of data) {
    const changed = (row as { changed_data: unknown }).changed_data as
      | Record<string, unknown>
      | null;
    if (!changed) continue;

    const userId = (row as { user_id: string | null }).user_id ?? null;
    const timestamp = (row as { timestamp: string }).timestamp;
    const meta: CorrectionMeta = { userId, userEmail: null, timestamp };

    // NEW per-field shape (Phase 50 writes)
    if (typeof changed.field === 'string') {
      if (!map.has(changed.field)) {
        map.set(changed.field, meta);
      }
      continue;
    }

    // LEGACY {old, new} shape — extract field names from `new` keys
    const newObj = changed.new;
    if (newObj && typeof newObj === 'object' && !Array.isArray(newObj)) {
      for (const key of Object.keys(newObj as Record<string, unknown>)) {
        if (!map.has(key)) {
          map.set(key, meta);
        }
      }
    }
  }

  // Second pass: hydrate userEmail with a single batched query against
  // public.accounts. Per I-01 (see file header), `accounts.id` == `auth.users.id`
  // for personal accounts, which is the relationship we rely on here.
  const userIds = Array.from(
    new Set(
      Array.from(map.values())
        .map((m) => m.userId)
        .filter((u): u is string => u !== null),
    ),
  );

  if (userIds.length > 0) {
    const { data: users } = await client
      .from('accounts')
      .select('id, email')
      .in('id', userIds);
    if (users) {
      const emailById = new Map(
        users.map((u) => [u.id, u.email] as const),
      );
      for (const [field, meta] of map) {
        if (meta.userId) {
          map.set(field, {
            ...meta,
            userEmail: emailById.get(meta.userId) ?? null,
          });
        }
      }
    }
  }

  return map;
}
