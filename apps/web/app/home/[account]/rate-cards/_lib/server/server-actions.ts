'use server';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { parseCSVContent, groupRateCardData, createRateCardsInDatabase, submitRateCardsForApproval, fetchChargeCodeSegmentMap } from '../rate-card-upload';
import { createExchangeRateResolver } from './exchange-rate-resolver';
import { assertRateCardUploadAccess } from '~/lib/server/assert-access';
import { createRateCardNotificationService } from './notification-service';

const UploadRateCardSchema = z.object({
  fileContent: z.string(),
  fileName: z.string(),
  accountSlug: z.string(),
  submitForApproval: z.boolean().default(true),
  needsReview: z.boolean().default(false)
});

const UploadRateCardBatchSchema = z.object({
  parsedRateCards: z.array(z.any()), // Already parsed rate cards
  fileName: z.string(),
  accountSlug: z.string(),
  submitForApproval: z.boolean().default(false),
  needsReview: z.boolean().default(false)
});

export const uploadRateCardAction = enhanceAction(
  async function (data, user) {
    const debug = process.env.NODE_ENV === 'development';
    if (debug) {
      console.log('uploadRateCardAction:', {
        fileContentLength: data.fileContent?.length,
        fileName: data.fileName,
        needsReview: data.needsReview
      });
    }

    const client = getSupabaseServerClient();

    // Get account details
    const { data: account } = await client
      .from('accounts')
      .select('id, name')
      .eq('slug', data.accountSlug)
      .single();

    if (!account) {
      throw new Error('Account not found');
    }

    // TRZ-314: a member of the account, or one of its vendors, before the upload reaches the exchange-rate cache.
    await assertRateCardUploadAccess(account.id);

    // Get vendor account
    const { data: vendorAccount } = await client
      .from('accounts')
      .select('id, name')
      .eq('primary_owner_user_id', user.id)
      .eq('is_personal_account', true)
      .single();

    if (!vendorAccount) {
      throw new Error('Vendor account not found');
    }

    // Get vendor relationship
    const { data: vendorRelationship, error: vrError } = await client
      .from('vendor_relationships')
      .select('id, vendor_code, vendor_status')
      .eq('vendor_account_id', vendorAccount.id)
      .eq('shipper_account_id', account.id)
      .single();

    // Debug logging removed - too verbose for production

    if (!vendorRelationship) {
      throw new Error('Vendor relationship not found');
    }

    if (vendorRelationship.vendor_status !== 'active') {
      throw new Error('Vendor is not active');
    }

    try {
      // Parse CSV content
      const rows = parseCSVContent(data.fileContent);

      if (rows.length === 0) {
        throw new Error('No data found in the uploaded file');
      }

      // Pre-fetch charge code segments for accurate classification
      const chargeCodeSegmentMap = await fetchChargeCodeSegmentMap(client);

      // Group data by rate card
      const parsedRateCards = groupRateCardData(rows, chargeCodeSegmentMap);

      // Parsed rate cards

      if (parsedRateCards.length === 0) {
        throw new Error('No valid rate cards found in the uploaded file');
      }

      // Create rate cards in database

      let createResults;
      try {
        // Create rate cards in database
        createResults = await createRateCardsInDatabase(
          client,
          parsedRateCards,
          vendorRelationship.id,
          account.id,
          vendorAccount.id,
          null, // No partner relationship for vendor uploads
          createExchangeRateResolver(),
        );

        // Rate cards created successfully
      } catch (createError) {
        console.error('Error creating rate cards:', createError);
        throw createError;
      }

      // Get successfully created rate card IDs
      const successfulRateCardIds = createResults
        .filter(r => r.success && r.rateCardId)
        .map(r => r.rateCardId!);

      // If needsReview flag is set, update the rate cards with approval_metadata
      if (data.needsReview && successfulRateCardIds.length > 0) {
        await updateRateCardsNeedsReview(client, successfulRateCardIds);
      }

      let approvalResults: any[] = [];

      // Submit for approval if requested
      if (data.submitForApproval && successfulRateCardIds.length > 0) {
        approvalResults = await submitRateCardsForApproval(
          client as any,
          successfulRateCardIds,
          account.id
        );

        // Don't send notifications during CSV upload
        // Vendors must add approvers manually through the UI
        // This prevents the issue of notifications going to the entire team
      }

      return {
        success: true,
        results: {
          totalRateCards: parsedRateCards.length,
          successfulUploads: createResults.filter(r => r.success).length,
          failedUploads: createResults.filter(r => !r.success).length,
          submittedForApproval: approvalResults.filter(r => r.success).length,
          needsReview: data.needsReview,
          createResults,
          approvalResults
        }
      };
    } catch (error) {
      console.error('Upload error:', error);
      throw error;
    }
  },
  {
    auth: true,
    schema: UploadRateCardSchema,
  }
);

// Get vendor relationship status
export const getVendorRelationshipAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Get account
    const { data: account } = await client
      .from('accounts')
      .select('id')
      .eq('slug', data.accountSlug)
      .single();

    if (!account) {
      return { exists: false };
    }

    // Get vendor account
    const { data: vendorAccount } = await client
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', user.id)
      .eq('is_personal_account', true)
      .single();

    if (!vendorAccount) {
      return { exists: false };
    }

    // Get vendor relationship
    const { data: vendorRelationship } = await client
      .from('vendor_relationships')
      .select('id, vendor_code, vendor_status')
      .eq('vendor_account_id', vendorAccount.id)
      .eq('shipper_account_id', account.id)
      .single();

    return {
      exists: !!vendorRelationship,
      relationship: vendorRelationship
    };
  },
  {
    auth: true,
    schema: z.object({
      accountSlug: z.string()
    })
  }
);

/**
 * Helper function to update rate cards with needs_review flag
 * Stores the flag in approval_metadata JSONB column
 */
async function updateRateCardsNeedsReview(
  client: any,
  rateCardIds: string[]
) {
  const { error } = await client
    .from('rate_cards')
    .update({
      approval_metadata: {
        needs_review: true,
        needs_review_reason: 'Validation warnings during upload',
        flagged_at: new Date().toISOString()
      }
    } as any)
    .in('id', rateCardIds);

  if (error) {
    console.error('Error updating rate cards with needs_review flag:', error);
    // Don't throw - this is a non-critical update
  }
}

// Batch upload action that accepts pre-parsed rate cards
export const uploadRateCardBatchAction = enhanceAction(
  async function (data, user) {
    const debug = process.env.NODE_ENV === 'development';
    if (debug) {
      console.log('uploadRateCardBatchAction:', {
        count: data.parsedRateCards?.length,
        fileName: data.fileName,
        needsReview: data.needsReview
      });
    }

    const client = getSupabaseServerClient();

    // Get account details
    const { data: account } = await client
      .from('accounts')
      .select('id, name')
      .eq('slug', data.accountSlug)
      .single();

    if (!account) {
      throw new Error('Account not found');
    }

    // TRZ-314: a member of the account, or one of its vendors, before the upload reaches the exchange-rate cache.
    await assertRateCardUploadAccess(account.id);

    // Get vendor account (personal account of the uploading user)
    const { data: vendorAccount } = await client
      .from('accounts')
      .select('id, name')
      .eq('primary_owner_user_id', user.id)
      .eq('is_personal_account', true)
      .single();

    if (!vendorAccount) {
      throw new Error('Vendor account not found');
    }

    // If the user is a direct team member of the shipper account, skip the
    // vendor_relationships requirement and use the shipper account directly.
    // This mirrors the LSP upload path which only checks accounts_memberships.
    const { data: shipperMembership } = await client
      .from('accounts_memberships')
      .select('account_role')
      .eq('account_id', account.id)
      .eq('user_id', user.id)
      .maybeSingle();

    let vendorRelationship: {
      id: string;
      vendor_code: string | null;
      vendor_status: string | null;
    } | null = null;

    if (shipperMembership) {
      // Team member of the shipper — no vendor relationship needed.
      // Use the 'lsp-upload' sentinel so createRateCardsInDatabase handles
      // the no-vendor-relationship case the same way as the LSP path.
      vendorRelationship = {
        id: 'lsp-upload',
        vendor_code: null,
        vendor_status: 'active',
      };
    } else {
      // Fall back to the existing vendor_relationships lookup for vendor users
      const { data: vr } = await client
        .from('vendor_relationships')
        .select('id, vendor_code, vendor_status')
        .eq('vendor_account_id', vendorAccount.id)
        .eq('shipper_account_id', account.id)
        .single();

      if (!vr) {
        throw new Error('Vendor relationship not found');
      }

      if (vr.vendor_status !== 'active') {
        throw new Error('Vendor is not active');
      }

      vendorRelationship = vr;
    }

    try {
      const parsedRateCards = data.parsedRateCards;

      if (parsedRateCards.length === 0) {
        throw new Error('No valid rate cards in batch');
      }

      // Create batch of rate cards

      let createResults;
      try {
        // Create rate cards in database
        createResults = await createRateCardsInDatabase(
          client,
          parsedRateCards,
          vendorRelationship.id,
          account.id,
          vendorAccount.id,
          null, // No partner relationship for vendor uploads
          createExchangeRateResolver(),
        );

        // Rate cards created successfully
      } catch (createError) {
        console.error('Error creating rate cards:', createError);
        throw createError;
      }

      // Get successfully created rate card IDs
      const successfulRateCardIds = createResults
        .filter(r => r.success && r.rateCardId)
        .map(r => r.rateCardId!);

      // If needsReview flag is set, update the rate cards with approval_metadata
      if (data.needsReview && successfulRateCardIds.length > 0) {
        await updateRateCardsNeedsReview(client, successfulRateCardIds);
      }

      let approvalResults: any[] = [];

      // Submit for approval if requested
      if (data.submitForApproval && successfulRateCardIds.length > 0) {
        approvalResults = await submitRateCardsForApproval(
          client as any,
          successfulRateCardIds,
          account.id
        );
      }

      return {
        success: true,
        results: {
          totalRateCards: parsedRateCards.length,
          successfulUploads: createResults.filter(r => r.success).length,
          failedUploads: createResults.filter(r => !r.success).length,
          submittedForApproval: approvalResults.filter(r => r.success).length,
          needsReview: data.needsReview,
          createResults,
          approvalResults
        }
      };
    } catch (error) {
      console.error('Batch upload error:', error);
      throw error;
    }
  },
  {
    auth: true,
    schema: UploadRateCardBatchSchema,
  }
);
