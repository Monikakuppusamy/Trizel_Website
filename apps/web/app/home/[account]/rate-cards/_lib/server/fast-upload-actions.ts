'use server';

/**
 * TRZ-356 · the rate-card upload: the file is kept, every card is recorded and built, awaited, with a retry, and a
 * cut-off upload can be resumed. The work is runRateCardUpload (rate-card-upload-run.ts); this file is the two
 * actions that start and resume it, and the uploader-to-account resolution they share.
 *
 * Replaced: fastUploadRateCardsAction, which built two cards in the request and the rest in a promise nobody awaited.
 */
import { randomUUID } from 'node:crypto';

import { revalidatePath } from 'next/cache';

import { z } from 'zod';
import { SupabaseClient } from '@supabase/supabase-js';
import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import type { Database } from '~/lib/database.types';
import { createRateCardsInDatabase } from '../rate-card-upload';
import { createExchangeRateResolver } from './exchange-rate-resolver';
import { assertRateCardUploadAccess } from '~/lib/server/assert-access';
import {
  type BuildResult,
  type UploadContext,
  type UploadOutcome,
  UploadAlreadyRunningError,
  UploadContextMismatchError,
  UploadNotWritableError,
  runRateCardUpload,
} from './rate-card-upload-run';

const ValidationWarningSchema = z.object({
  rowIndex: z.number(),
  field: z.string(),
  value: z.string(),
  message: z.string(),
});

type ValidationWarning = z.infer<typeof ValidationWarningSchema>;

/**
 * Persist approval_metadata for rate cards that need review and/or had
 * duplicate charge lines summed during parsing (summed_charges). Done
 * per-rate-card so we can write per-card summed_charges alongside the shared
 * review fields without clobbering them. Called from both the sync and async
 * upload paths.
 *
 * RC-24: summed_charges replaces the old dedupe_skips field. Under PR #167's
 * logic we silently DROPPED second-currency entries; RC-24 corrects this so
 * genuine duplicates (same code + uom + currency) are summed and multi-
 * currency entries are preserved as distinct rows. summed_charges is
 * informational, not a "flagged for review" signal.
 */
async function persistRateCardApprovalMetadata(
  client: SupabaseClient<Database>,
  results: Array<{ success?: boolean; rateCardId?: string | null; summedCharges?: unknown[] }>,
  needsReview: boolean | undefined,
  validationWarnings: ValidationWarning[] | undefined,
) {
  for (const result of results) {
    if (!result.success || !result.rateCardId) continue;

    const hasSummedCharges = Array.isArray(result.summedCharges) && result.summedCharges.length > 0;
    if (!needsReview && !hasSummedCharges) continue;

    const metadata: Record<string, unknown> = {};
    if (needsReview) {
      metadata.needs_review = true;
      metadata.needs_review_reason = 'Validation warnings during upload';
      metadata.flagged_at = new Date().toISOString();
      metadata.validation_warnings = validationWarnings || [];
    }
    if (hasSummedCharges) {
      metadata.summed_charges = result.summedCharges;
      metadata.summed_charges_at = new Date().toISOString();
    }

    // Cast: approval_metadata is jsonb but the generated type narrows to Json,
    // and Record<string, unknown> doesn't widen to that union. Matches the
    // pattern used elsewhere in this file for the existing literal writes.
    await client
      .from('rate_cards')
      .update({ approval_metadata: metadata as never })
      .eq('id', result.rateCardId);
  }
}

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
const MAX_CARDS = 1000;

const StartUploadSchema = z.object({
  file: z.instanceof(File).refine((f) => f.size > 0 && f.size <= MAX_UPLOAD_BYTES, {
    message: 'File missing or larger than 10 MiB',
  }),
  // The cards as the preview built them, with the user's choices (base charges for percentage charges). They are
  // stored per item, so a resume builds exactly what the user confirmed.
  parsedRateCards: z.array(z.record(z.string(), z.unknown())).min(1).max(MAX_CARDS),
  accountSlug: z.string().min(1),
  needsReview: z.boolean().optional(),
  validationWarnings: z.array(ValidationWarningSchema).optional(),
});

const ResumeUploadSchema = z.object({
  uploadId: z.string().uuid(),
});

export type RateCardUploadResult =
  | { success: true; outcome: UploadOutcome }
  | { success: false; message: string; uploadId?: string };

type Client = SupabaseClient<Database>;

/**
 * Which account the cards are written to, and how the uploader is related to it. The rules are the ones the upload
 * has always used: a vendor uploading into a shipper through its LSP team or personal account, a partner into an LSP,
 * or a member into its own account.
 */
async function resolveUploadContext(
  client: Client,
  user: { id: string },
  accountSlug: string,
): Promise<{ accountId: string; context: UploadContext }> {
  const { data: account } = await client
    .from('accounts')
    .select('id, name, account_type')
    .eq('slug', accountSlug)
    .single();

  if (!account) {
    throw new Error('Account not found');
  }

    // For vendor uploads, get vendor relationship
    let vendorRelationshipId = null;
    let vendorAccountId = null;
    let partnerRelationshipId = null;
    
    if (account.account_type === 'shipper') {
      // Step 1: Fetch the user's personal account
      const { data: personalAccount } = await client
        .from('accounts')
        .select('id')
        .eq('primary_owner_user_id', user.id)
        .eq('is_personal_account', true)
        .single();

      if (!personalAccount) {
        throw new Error('Personal account not found');
      }

      // Step 2: Fetch the user's LSP account (personal account id is the
      // primary_owner_user_id of the LSP team account)
      const { data: lspAccount } = await client
        .from('accounts')
        .select('id')
        .eq('primary_owner_user_id', personalAccount.id)
        .eq('is_personal_account', false)
        .limit(1)
        .maybeSingle();

      if (lspAccount) {
        // Step 3: Look up vendor_relationship using the LSP account id
        const { data: vendorRelationship } = await client
          .from('vendor_relationships')
          .select('id')
          .eq('vendor_account_id', lspAccount.id)
          .eq('shipper_account_id', account.id)
          .maybeSingle();

        if (vendorRelationship) {
          // Step 4a: LSP account + vendor relationship found
          vendorAccountId = lspAccount.id;
          vendorRelationshipId = vendorRelationship.id;
        } else {
          // Step 4b: LSP account found but no vendor_relationship —
          // check if user is a direct member of the shipper account
          const { data: shipperMembership } = await client
            .from('accounts_memberships')
            .select('account_role')
            .eq('account_id', account.id)
            .eq('user_id', user.id)
            .maybeSingle();

          if (shipperMembership) {
            vendorAccountId = lspAccount.id;
            vendorRelationshipId = 'lsp-upload';
          } else {
            throw new Error('No vendor relationship found for this shipper');
          }
        }
      } else {
        // Step 4c: No LSP team account. Before giving up, check if the user's
        // PERSONAL account itself is registered as a vendor for this shipper
        // via an active vendor_relationship — this is the valid single-user
        // vendor-manager scenario (one user handling one shipper with no LSP
        // team in between). Without this lookup the upload attributes the
        // rate card to the 'lsp-upload' sentinel with a null
        // vendor_relationship_id, which makes the rate card invisible to the
        // vendor-view list query on the rate cards page.
        const { data: personalVendorRel } = await client
          .from('vendor_relationships')
          .select('id')
          .eq('vendor_account_id', personalAccount.id)
          .eq('shipper_account_id', account.id)
          .eq('vendor_status', 'active')
          .maybeSingle();

        if (personalVendorRel) {
          // Step 4c-i: Personal account is itself an active vendor for this
          // shipper. Use the real vendor_relationship_id so the rate card
          // shows up for the vendor-view list.
          vendorAccountId = personalAccount.id;
          vendorRelationshipId = personalVendorRel.id;
        } else {
          // Step 4c-ii: No personal-account vendor_relationship either —
          // last-resort fallback for users who are direct shipper members
          // without a vendor_relationship (unusual).
          const { data: shipperMembership } = await client
            .from('accounts_memberships')
            .select('account_role')
            .eq('account_id', account.id)
            .eq('user_id', user.id)
            .maybeSingle();

          if (shipperMembership) {
            vendorAccountId = personalAccount.id;
            vendorRelationshipId = 'lsp-upload';
          } else {
            throw new Error('Unable to resolve vendor account for this shipper');
          }
        }
      }
    } else if (account.account_type === 'lsp') {
      // Check if user is a partner in this LSP account
      const { data: userMembership } = await client
        .from('accounts_memberships')
        .select('account_role')
        .eq('account_id', account.id)
        .eq('user_id', user.id)
        .single();

      if (userMembership?.account_role === 'partner') {
        // Partner upload logic
        const { data: partnerRel } = await client
          .from('partner_relationships')
          .select('id')
          .eq('primary_lsp_account_id', account.id)
          .eq('partner_user_id', user.id)
          .single();
        
        if (partnerRel) {
          vendorRelationshipId = `partner-${partnerRel.id}`;
          partnerRelationshipId = partnerRel.id;
          vendorAccountId = null; // Partners don't use vendor_account_id
        } else {
          throw new Error('Partner relationship not found');
        }
      } else {
        // Regular LSP upload logic
        vendorRelationshipId = 'lsp-upload';
        vendorAccountId = account.id;
      }
    }
    
    if (!vendorRelationshipId) {
      throw new Error('Unable to determine vendor relationship');
    }
    
  return {
    accountId: account.id,
    context: {
      vendorRelationshipId,
      vendorAccountId: vendorAccountId ?? account.id,
      partnerRelationshipId,
    },
  };
}

/**
 * The run's dependencies for the signed-in user's client: work out which accounts a build may act on from that user's
 * own session, build one card, then record its review flags. The stored upload context is never the source of the ids.
 */
function runDeps(client: Client, user: { id: string }) {
  return {
    resolveContext: async (accountId: string): Promise<UploadContext> => {
      const { data: account } = await client.from('accounts').select('slug').eq('id', accountId).maybeSingle();
      if (!account?.slug) throw new Error('Account not found');
      const resolved = await resolveUploadContext(client, user, account.slug);
      if (resolved.accountId !== accountId) throw new Error('Account not found');
      return resolved.context;
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the upload tables predate the generated types (TRZ-313)
    client: client as unknown as SupabaseClient<any, 'public', any>,
    buildCard: async (card: Record<string, unknown>, accountId: string, context: UploadContext): Promise<BuildResult> => {
      const [result] = await createRateCardsInDatabase(
        client,
        // The card is the parsed shape the preview built; createRateCardsInDatabase reads it as such.
        [card] as unknown as Parameters<typeof createRateCardsInDatabase>[1],
        context.vendorRelationshipId,
        accountId,
        context.vendorAccountId,
        context.partnerRelationshipId,
        createExchangeRateResolver(),
      );
      return result ?? { success: false, error: 'The card builder returned no result' };
    },
    afterCardBuilt: (result: BuildResult, context: UploadContext) =>
      persistRateCardApprovalMetadata(
        client,
        [result],
        context.needsReview,
        context.validationWarnings as ValidationWarning[] | undefined,
      ),
  };
}

function safeFileName(name: string): string {
  const cleaned = name.replace(/[^A-Za-z0-9._-]+/g, '_').replace(/^\.+/, '');
  return (cleaned || 'rate-cards.csv').slice(0, 120);
}

/**
 * Keep the file, record the upload and one item per card, then build every card. Returns the outcome per card, so
 * the page shows exactly what was built and what was not. If the request is cut off, the upload stays recorded as
 * processing and resumeRateCardUploadAction finishes it.
 */
export const startRateCardUploadAction = enhanceAction(
  async (data, user): Promise<RateCardUploadResult> => {
    const logger = await getLogger();
    const client = getSupabaseServerClient();
    const ctx = { name: 'rate-card-upload.start', userId: user.id, accountSlug: data.accountSlug };

    let accountId: string;
    let context: UploadContext;
    try {
      ({ accountId, context } = await resolveUploadContext(client, user, data.accountSlug));
      // TRZ-314: a member of the account, or one of its vendors, before the build reaches the exchange-rate cache.
      await assertRateCardUploadAccess(accountId);
    } catch (error) {
      return { success: false, message: error instanceof Error ? error.message : 'You cannot upload rate cards here' };
    }
    context = { ...context, needsReview: data.needsReview, validationWarnings: data.validationWarnings };

    const uploadId = randomUUID();
    const filePath = `${accountId}/${uploadId}/${safeFileName(data.file.name)}`;
    const db = client as unknown as SupabaseClient<any, 'public', any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- TRZ-313

    const stored = await client.storage
      .from('rate-card-uploads')
      .upload(filePath, data.file, { contentType: data.file.type || 'text/csv', upsert: false });
    if (stored.error) {
      logger.error({ ...ctx, error: stored.error }, 'Could not keep the uploaded file');
      return { success: false, message: 'The file could not be saved. Nothing was uploaded; please try again.' };
    }

    const created = await db.from('rate_card_uploads').insert({
      id: uploadId,
      account_id: accountId,
      uploaded_by: user.id,
      file_name: data.file.name.slice(0, 255),
      file_path: filePath,
      status: 'pending',
      context,
      total_cards: data.parsedRateCards.length,
    });
    if (created.error) {
      logger.error({ ...ctx, error: created.error }, 'Could not record the upload');
      await client.storage.from('rate-card-uploads').remove([filePath]);
      return { success: false, message: 'The upload could not be recorded. Nothing was uploaded; please try again.' };
    }

    const items = data.parsedRateCards.map((card, index) => ({
      upload_id: uploadId,
      card_index: index,
      card_name: String(card.rateCardName ?? `Card ${index + 1}`).slice(0, 255),
      payload: card,
    }));
    const recorded = await db.from('rate_card_upload_items').insert(items);
    if (recorded.error) {
      logger.error({ ...ctx, error: recorded.error }, 'Could not record the upload cards');
      await db.from('rate_card_uploads').update({ status: 'failed', last_error: 'The cards could not be recorded' }).eq('id', uploadId);
      return { success: false, message: 'The cards could not be recorded. Nothing was built; please try again.', uploadId };
    }

    try {
      const outcome = await runRateCardUpload(uploadId, runDeps(client, user));
      logger.info({ ...ctx, uploadId, status: outcome.status, succeeded: outcome.succeeded, failed: outcome.failed }, 'Rate-card upload finished');
      revalidatePath(`/home/${data.accountSlug}/rate-cards`);
      return { success: true, outcome };
    } catch (error) {
      logger.error({ ...ctx, uploadId, error }, 'Rate-card upload stopped before it finished');
      if (error instanceof UploadNotWritableError) return { success: false, uploadId, message: error.message };
      return {
        success: false,
        uploadId,
        message: 'The upload stopped before every card was built. It is saved: resume it from the list of recent uploads.',
      };
    }
  },
  { auth: true, schema: StartUploadSchema },
);

/** Build the cards of an upload that were not built: one cut off, or with failed cards worth another try. */
export const resumeRateCardUploadAction = enhanceAction(
  async ({ uploadId }, user): Promise<RateCardUploadResult> => {
    const logger = await getLogger();
    const client = getSupabaseServerClient();
    // TRZ-314: the caller's own session reads the upload, and may upload into its account, before anything is built.
    // rate_card_uploads is not in the generated types yet, so it is read through the same untyped handle as in start.
    const db = client as unknown as SupabaseClient<any, 'public', any>; // eslint-disable-line @typescript-eslint/no-explicit-any -- TRZ-313
    try {
      const { data: upload } = await db.from('rate_card_uploads').select('account_id').eq('id', uploadId).maybeSingle<{ account_id: string }>();
      if (!upload) return { success: false, uploadId, message: 'Upload not found' };
      await assertRateCardUploadAccess(upload.account_id);
    } catch (error) {
      return { success: false, uploadId, message: error instanceof Error ? error.message : 'You cannot resume this upload' };
    }
    try {
      const outcome = await runRateCardUpload(uploadId, runDeps(client, user));
      return { success: true, outcome };
    } catch (error) {
      if (error instanceof UploadAlreadyRunningError || error instanceof UploadContextMismatchError || error instanceof UploadNotWritableError) return { success: false, uploadId, message: error.message };
      logger.error({ name: 'rate-card-upload.resume', userId: user.id, uploadId, error }, 'Could not resume a rate-card upload');
      return { success: false, uploadId, message: error instanceof Error ? error.message : 'The upload could not be resumed' };
    }
  },
  { auth: true, schema: ResumeUploadSchema },
);
