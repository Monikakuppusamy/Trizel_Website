import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * TRZ-356 · build every card of a recorded rate-card upload, with a retry, and record each card's outcome.
 *
 * An upload is a row in public.rate_card_uploads and one row per card in public.rate_card_upload_items
 * (20261116130000_rate_card_uploads.sql). runRateCardUpload builds, one at a time and awaited, every item that has
 * not succeeded, so the first run and a resume are the same call:
 *
 *   * each item gets a fixed business id, uploadCardBusinessId(item.id). Before every attempt, and after a failed one,
 *     any card with that id is removed (its lanes and charges go with it by cascade), so a card half-built by a run that
 *     was cut off is cleared and built again, never duplicated; the (account_id, rate_card_id) unique key backs that up;
 *   * a failed attempt is retried up to MAX_ATTEMPTS_PER_RUN times in a run, with a short pause; the last error is kept;
 *   * the upload ends completed (every card built), partial (some built, some failed) or failed (none built), and the
 *     counts are written, so an upload is never silently partial.
 *
 * A run that is cut off (a timeout, a restart) leaves its upload in `processing` with the cards it did not finish
 * still pending. Once that upload has not moved for STALE_AFTER_MS, a resume takes it over; a fresher one is refused
 * as still running, so two runs do not build the same cards at once.
 *
 * The accounts a build acts on are never read from the upload row. The row's `context` is written by whoever inserted
 * it, so a run works the account, vendor and partner ids out again for the person running it (deps.resolveContext),
 * builds with those, and refuses an upload whose stored ids are not the same (UploadContextMismatchError). Only the
 * review flags are taken from the stored context.
 *
 * The client is the signed-in user's own, so row level security applies to every read and write here. The two upload
 * tables are newer than the generated database types (the regeneration is TRZ-313), so they are read through an
 * untyped view of the client, narrowed to the row shapes below.
 */

export const MAX_ATTEMPTS_PER_RUN = 3;
export const STALE_AFTER_MS = 2 * 60 * 1000;

export type UploadStatus = 'pending' | 'processing' | 'completed' | 'partial' | 'failed';
export type ItemStatus = 'pending' | 'processing' | 'succeeded' | 'failed';

export interface UploadContext {
  vendorRelationshipId: string;
  vendorAccountId: string | null;
  partnerRelationshipId: string | null;
  needsReview?: boolean;
  validationWarnings?: unknown[];
}

interface UploadRow {
  id: string;
  account_id: string;
  status: UploadStatus;
  context: UploadContext;
  updated_at: string;
}

interface ItemRow {
  id: string;
  card_index: number;
  card_name: string;
  payload: Record<string, unknown>;
  status: ItemStatus;
  attempts: number;
}

export interface BuildResult {
  success: boolean;
  rateCardId?: string | null;
  error?: string;
  warnings?: string[];
  summedCharges?: unknown[];
}

/** The party ids a build acts on, as opposed to the review flags that ride along in the stored context. */
const PARTY_KEYS = ['vendorRelationshipId', 'vendorAccountId', 'partnerRelationshipId'] as const;

export interface UploadRunDeps {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the upload tables predate the generated types (TRZ-313); rows are narrowed above
  client: SupabaseClient<any, 'public', any>;
  /**
   * The account, vendor and partner ids a build by the person running this call may act on, worked out from the
   * database and that person's own session, never from the upload row. Throws when they have no right to upload there.
   */
  resolveContext: (accountId: string) => Promise<UploadContext>;
  /** Build one card into account `accountId`. Must not throw for a card that fails; it may throw for anything else. */
  buildCard: (card: Record<string, unknown>, accountId: string, context: UploadContext) => Promise<BuildResult>;
  /** Called once a card is built, e.g. to record its review flags. Errors are kept as a warning, not a failure. */
  afterCardBuilt?: (result: BuildResult, context: UploadContext) => Promise<void>;
  sleep?: (ms: number) => Promise<void>;
  now?: () => number;
}

export interface UploadOutcome {
  uploadId: string;
  status: UploadStatus;
  total: number;
  succeeded: number;
  failed: number;
  items: { index: number; name: string; status: ItemStatus; error: string | null }[];
  warnings: string[];
}

export class UploadContextMismatchError extends Error {
  constructor() {
    super('This upload was started under different vendor details than yours, so it cannot be built from here. Ask the person who started it to resume it.');
  }
}

/** An update of the upload row matched no row: the person running it may no longer write this upload (its seat or vendor relationship ended). */
export class UploadNotWritableError extends Error {
  constructor() {
    super('This upload can no longer be updated from your account, so its progress was not recorded. Ask someone with access to the account to check it.');
  }
}

export class UploadAlreadyRunningError extends Error {
  constructor() {
    super('This upload is still being processed. Try again in a couple of minutes if it does not finish.');
  }
}

/** The party ids of two contexts agree; an absent partner id and a null one are the same. */
function samePartyIds(stored: UploadContext | null | undefined, fresh: UploadContext): boolean {
  if (!stored || typeof stored !== 'object') return false;
  return PARTY_KEYS.every((key) => (stored[key] ?? null) === (fresh[key] ?? null));
}

/** The fixed rate_cards.rate_card_id of the card an upload item builds. */
export function uploadCardBusinessId(itemId: string): string {
  return `RCU-${itemId}`;
}

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (error && typeof error === 'object' && 'message' in error) return String((error as { message: unknown }).message);
  return String(error);
}

async function must<T>(promise: PromiseLike<{ data: T; error: unknown }>, what: string): Promise<T> {
  const { data, error } = await promise;
  if (error) throw new Error(`${what}: ${errorText(error)}`);
  return data;
}

/**
 * Update one upload row and require that it matched: row level security answers an UPDATE it does not allow with zero rows and no error,
 * so without the check a person whose access has ended would be told the write succeeded.
 */
async function mustUpdateUpload(
  client: UploadRunDeps['client'],
  uploadId: string,
  fields: Record<string, unknown>,
  what: string,
): Promise<void> {
  const rows = await must<{ id: string }[] | null>(client.from('rate_card_uploads').update(fields).eq('id', uploadId).select('id'), what);
  if (!rows || rows.length === 0) throw new UploadNotWritableError();
}

/** Build every card of upload `uploadId` that has not succeeded. The first run and a resume are both this call. */
export async function runRateCardUpload(uploadId: string, deps: UploadRunDeps): Promise<UploadOutcome> {
  const { client } = deps;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const now = deps.now ?? Date.now;
  const stamp = () => new Date(now()).toISOString();

  const upload = await must<UploadRow | null>(
    client.from('rate_card_uploads').select('id, account_id, status, context, updated_at').eq('id', uploadId).maybeSingle(),
    'Could not read the upload',
  );
  if (!upload) throw new Error('Upload not found');

  if (upload.status === 'processing' && now() - new Date(upload.updated_at).getTime() < STALE_AFTER_MS) {
    throw new UploadAlreadyRunningError();
  }

  // Before anything is written: the ids the build acts on come from the caller's own resolution, and the stored ones
  // must agree with it. The review flags are the only part of the stored context that is used.
  const resolved = await deps.resolveContext(upload.account_id);
  if (!samePartyIds(upload.context, resolved)) throw new UploadContextMismatchError();
  const context: UploadContext = {
    ...resolved,
    needsReview: upload.context.needsReview === true,
    validationWarnings: Array.isArray(upload.context.validationWarnings) ? upload.context.validationWarnings : undefined,
  };

  const touchUpload = (fields: Record<string, unknown> = {}) =>
    mustUpdateUpload(client, uploadId, { updated_at: stamp(), ...fields }, 'Could not update the upload');

  await touchUpload({ status: 'processing', last_error: null, completed_at: null });

  const items = (await must<ItemRow[] | null>(
    client
      .from('rate_card_upload_items')
      .select('id, card_index, card_name, payload, status, attempts')
      .eq('upload_id', uploadId)
      .neq('status', 'succeeded')
      .order('card_index', { ascending: true }),
    'Could not read the upload cards',
  )) ?? [];

  const warnings: string[] = [];
  const removePartialCard = (itemId: string) =>
    must(
      client.from('rate_cards').delete().eq('account_id', upload.account_id).eq('rate_card_id', uploadCardBusinessId(itemId)),
      'Could not clear a half-built card',
    );

  for (const item of items) {
    let attempts = item.attempts;
    let lastError = 'Not attempted';

    for (let attempt = 1; attempt <= MAX_ATTEMPTS_PER_RUN; attempt++) {
      attempts += 1;
      await must(
        client.from('rate_card_upload_items').update({ status: 'processing', attempts, updated_at: stamp() }).eq('id', item.id),
        'Could not mark a card as processing',
      );
      await touchUpload();

      let result: BuildResult;
      try {
        await removePartialCard(item.id);
        result = await deps.buildCard(
          { ...item.payload, rateCardBusinessId: uploadCardBusinessId(item.id) },
          upload.account_id,
          context,
        );
      } catch (error) {
        result = { success: false, error: errorText(error) };
      }

      if (result.success && result.rateCardId) {
        await must(
          client
            .from('rate_card_upload_items')
            .update({ status: 'succeeded', rate_card_id: result.rateCardId, last_error: null, updated_at: stamp() })
            .eq('id', item.id),
          'Could not record a built card',
        );
        for (const w of result.warnings ?? []) warnings.push(`${item.card_name}: ${w}`);
        if (deps.afterCardBuilt) {
          try {
            await deps.afterCardBuilt(result, context);
          } catch (error) {
            warnings.push(`${item.card_name}: the card was built, but its review flags were not saved (${errorText(error)})`);
          }
        }
        lastError = '';
        break;
      }

      lastError = result.error ?? 'The card could not be built';
      try {
        await removePartialCard(item.id);
      } catch (error) {
        lastError = `${lastError}; and its half-built card could not be cleared (${errorText(error)})`;
      }

      if (attempt < MAX_ATTEMPTS_PER_RUN) await sleep(500 * attempt);
    }

    if (lastError) {
      await must(
        client
          .from('rate_card_upload_items')
          .update({ status: 'failed', last_error: lastError, updated_at: stamp() })
          .eq('id', item.id),
        'Could not record a failed card',
      );
    }
  }

  return finishUpload(uploadId, deps, warnings);
}

/** Count the cards and write the upload's outcome. */
async function finishUpload(uploadId: string, deps: UploadRunDeps, warnings: string[]): Promise<UploadOutcome> {
  const { client } = deps;
  const now = deps.now ?? Date.now;
  const all = (await must<{ card_index: number; card_name: string; status: ItemStatus; last_error: string | null }[] | null>(
    client
      .from('rate_card_upload_items')
      .select('card_index, card_name, status, last_error')
      .eq('upload_id', uploadId)
      .order('card_index', { ascending: true }),
    'Could not count the upload cards',
  )) ?? [];

  const succeeded = all.filter((i) => i.status === 'succeeded').length;
  const failed = all.filter((i) => i.status === 'failed').length;
  const status: UploadStatus =
    succeeded === all.length ? 'completed' : succeeded === 0 && failed === all.length ? 'failed' : failed > 0 ? 'partial' : 'processing';

  await mustUpdateUpload(
    client,
    uploadId,
    {
      status,
      total_cards: all.length,
      succeeded_cards: succeeded,
      failed_cards: failed,
      last_error: failed > 0 ? `${failed} of ${all.length} cards could not be built` : null,
      updated_at: new Date(now()).toISOString(),
      completed_at: status === 'processing' ? null : new Date(now()).toISOString(),
    },
    'Could not record the upload outcome',
  );

  return {
    uploadId,
    status,
    total: all.length,
    succeeded,
    failed,
    items: all.map((i) => ({ index: i.card_index, name: i.card_name, status: i.status, error: i.last_error })),
    warnings,
  };
}
