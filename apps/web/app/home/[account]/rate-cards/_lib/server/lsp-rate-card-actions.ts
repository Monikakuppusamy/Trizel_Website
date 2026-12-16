'use server';

import { filterUuid } from '~/lib/postgrest-filter';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { parseCSVContent, groupRateCardData, createRateCardsInDatabase, fetchChargeCodeSegmentMap } from '../rate-card-upload';
import { createExchangeRateResolver } from './exchange-rate-resolver';
import { generateBulkRateCardId } from '../rate-card-id-generator';
import { assignFailureMessage, customerRateCardCopyFields } from './lsp-rate-card-copy';
import { assertAccountAccess } from '~/lib/server/assert-access';

const UploadLSPRateCardSchema = z.object({
  accountSlug: z.string(),
  fileContent: z.string(),
  fileName: z.string(),
  submitForApproval: z.boolean().optional(),
  needsReview: z.boolean().optional(),
});

const UploadLSPRateCardBatchSchema = z.object({
  accountSlug: z.string(),
  parsedRateCards: z.array(z.any()), // Already parsed rate cards
  fileName: z.string(),
  submitForApproval: z.boolean().optional(),
  needsReview: z.boolean().optional(),
});

/**
 * Helper function to update rate cards with needs_review flag
 * Stores the flag in approval_metadata JSONB column
 */
async function updateRateCardsNeedsReview(
  client: ReturnType<typeof getSupabaseServerClient>,
  rateCardIds: string[]
) {
  const rateCardsTable = client.from('rate_cards') as any;
  const { error } = await rateCardsTable
    .update({
      approval_metadata: {
        needs_review: true,
        needs_review_reason: 'Validation warnings during upload',
        flagged_at: new Date().toISOString()
      }
    })
    .in('id', rateCardIds);

  if (error) {
    console.error('Error updating rate cards with needs_review flag:', error);
    // Don't throw - this is a non-critical update
  }
}

/**
 * Upload rate cards for LSP accounts
 * LSPs can upload rate cards without needing a vendor relationship
 */
export const uploadLSPRateCardAction = enhanceAction(
  async function (data, _user) {
    // LSP rate card upload

    const client = getSupabaseServerClient();

    // Get LSP account
    const { data: lspAccount } = await client
      .from('accounts')
      .select('id, name, slug, account_type')
      .eq('slug', data.accountSlug)
      .single();

    if (!lspAccount) {
      throw new Error('Account not found');
    }

    if (lspAccount.account_type !== 'lsp') {
      throw new Error('This action is only for LSP accounts');
    }

    // Verify user has access to this LSP account (TRZ-314: a role on it, asked of the caller's own session)
    await assertAccountAccess(lspAccount.id);

    try {
      // Parse CSV content
      const rows = parseCSVContent(data.fileContent);

      if (rows.length === 0) {
        throw new Error('No data found in the uploaded file');
      }

      // Pre-fetch charge code segments for accurate classification
      const chargeCodeSegmentMap = await fetchChargeCodeSegmentMap(client as any);

      // Group data by rate card
      const parsedRateCards = groupRateCardData(rows, chargeCodeSegmentMap);

      if (parsedRateCards.length === 0) {
        throw new Error('No valid rate cards found in the uploaded file');
      }

      // Process parsed rate cards

      // For LSP uploads, we use the LSP account as both shipper and vendor
      // and pass a dummy vendor relationship ID since LSPs don't need it
      const createResults = await createRateCardsInDatabase(
        client as any,
        parsedRateCards,
        'lsp-upload', // Special marker for LSP uploads (no vendor relationship)
        lspAccount.id, // LSP account as shipper
        lspAccount.id, // LSP account as vendor
        null, // No partner relationship for LSP uploads
        createExchangeRateResolver(),
      );

      // Get successfully created rate card IDs
      const successfulRateCardIds = createResults
        .filter(r => r.success && r.rateCardId)
        .map(r => r.rateCardId!);

      // If needsReview flag is set, update the rate cards with approval_metadata
      if (data.needsReview && successfulRateCardIds.length > 0) {
        await updateRateCardsNeedsReview(client as any, successfulRateCardIds);
      }

      return {
        success: true,
        results: {
          totalRateCards: parsedRateCards.length,
          successfulUploads: createResults.filter(r => r.success).length,
          failedUploads: createResults.filter(r => !r.success).length,
          needsReview: data.needsReview,
          createResults
        }
      };
    } catch (error) {
      console.error('LSP upload error:', error);
      throw error;
    }
  },
  {
    auth: true,
    schema: UploadLSPRateCardSchema,
  }
);

/**
 * Upload rate cards batch for LSP accounts
 * Processes pre-parsed rate cards to avoid timeout issues
 */
export const uploadLSPRateCardBatchAction = enhanceAction(
  async function (data, _user) {
    // LSP batch upload

    const client = getSupabaseServerClient();

    // Get LSP account
    const { data: lspAccount } = await client
      .from('accounts')
      .select('id, name, slug, account_type')
      .eq('slug', data.accountSlug)
      .single();

    if (!lspAccount) {
      throw new Error('Account not found');
    }

    if (lspAccount.account_type !== 'lsp') {
      throw new Error('This action is only for LSP accounts');
    }

    // Verify user has access to this LSP account (TRZ-314: a role on it, asked of the caller's own session)
    await assertAccountAccess(lspAccount.id);

    try {
      const parsedRateCards = data.parsedRateCards;

      if (parsedRateCards.length === 0) {
        throw new Error('No valid rate cards in batch');
      }

      // Process batch of rate cards

      // For LSP uploads, we use the LSP account as both shipper and vendor
      // and pass a dummy vendor relationship ID since LSPs don't need it
      const createResults = await createRateCardsInDatabase(
        client as any,
        parsedRateCards,
        'lsp-upload', // Special marker for LSP uploads (no vendor relationship)
        lspAccount.id, // LSP account as shipper
        lspAccount.id, // LSP account as vendor
        null, // No partner relationship for LSP uploads
        createExchangeRateResolver(),
      );

      // Get successfully created rate card IDs
      const successfulRateCardIds = createResults
        .filter(r => r.success && r.rateCardId)
        .map(r => r.rateCardId!);

      // If needsReview flag is set, update the rate cards with approval_metadata
      if (data.needsReview && successfulRateCardIds.length > 0) {
        await updateRateCardsNeedsReview(client as any, successfulRateCardIds);
      }

      return {
        success: true,
        results: {
          totalRateCards: parsedRateCards.length,
          successfulUploads: createResults.filter(r => r.success).length,
          failedUploads: createResults.filter(r => !r.success).length,
          needsReview: data.needsReview,
          createResults
        }
      };
    } catch (error) {
      console.error('LSP batch error:', error);
      throw error;
    }
  },
  {
    auth: true,
    schema: UploadLSPRateCardBatchSchema,
  }
);

// Old createLSPRateCards function removed - now using createRateCardsInDatabase from rate-card-upload.ts
// which properly handles all foreign key lookups and charge code mappings

const AssignRateCardsToCustomersSchema = z.object({
  rateCardIds: z.array(z.string()).min(1),
  customerIds: z.array(z.string()).min(1),
  lspAccountId: z.string(),
});

/**
 * Assign rate cards to multiple customers
 * Creates a copy of each rate card for each customer
 */
export const assignRateCardsToCustomersAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Verify user has access to LSP account
    const { data: membership } = await client
      .from('accounts_memberships')
      .select('account_role')
      .eq('account_id', data.lspAccountId)
      .eq('user_id', user.id)
      .single();

    if (!membership) {
      throw new Error('You do not have access to this account');
    }

    // Get LSP account name for vendor_name field
    const { data: lspAccount } = await client
      .from('accounts')
      .select('name')
      .eq('id', data.lspAccountId)
      .single();

    const lspAccountName = lspAccount?.name || 'LSP';

    try {
      let successCount = 0;
      let errorCount = 0;
      const results = [];

      // For each rate card
      for (const rateCardId of data.rateCardIds) {
        // Get the original rate card
        const { data: originalRateCard, error: fetchError } = await client
          .from('rate_cards')
          .select('*')
          .eq('id', rateCardId)
          .single();

        if (!originalRateCard) {
          errorCount++;
          results.push({
            rateCardId,
            success: false,
            error: 'Rate card not found'
          });
          continue;
        }

        // Validate rate card can be assigned (check needs_review and approval status)
        const { data: validation } = await client
          .rpc('validate_rate_card_for_assignment', {
            p_rate_card_id: rateCardId
          });

        if (validation && !(validation as any).valid) {
          errorCount++;
          results.push({
            rateCardId,
            rateCardName: originalRateCard.rate_card_name,
            success: false,
            error: (validation as any).error,
            errorCode: (validation as any).error_code
          });
          continue;
        }

        // Get lane pairs and charges for the original rate card
        const { data: lanePairs, error: lanePairsError } = await client
          .from('rate_card_lane_pairs')
          .select(`
            *,
            charges: rate_card_charges(*)
          `)
          .eq('rate_card_id', rateCardId);

        if (lanePairsError) {
          console.error('Error fetching lane pairs:', lanePairsError);
        }

        // Assign to each customer
        for (const customerId of data.customerIds) {
          try {
            // First, determine the customer's account ID
            // The customerId passed could be either a user ID or an account ID
            let customerAccountId = customerId;
            let customerAccountName = 'Unknown Customer';

            // Check if this is a user ID with a personal account
            const { data: customerAccount } = await client
              .from('accounts')
              .select('id, name, is_personal_account')
              .eq('primary_owner_user_id', customerId)
              .single();

            if (customerAccount) {
              // Use the customer's personal account ID
              customerAccountId = customerAccount.id;
              customerAccountName = customerAccount.name;
            } else {
              // Check if the customerId is already an account ID
              const { data: directAccount } = await client
                .from('accounts')
                .select('id, name')
                .eq('id', customerId)
                .single();

              if (directAccount) {
                customerAccountName = directAccount.name;
                // Customer ID is already an account ID
              }
            }

            // Generate new rate card ID
            const newRateCardId = await generateBulkRateCardId({
              type: 'LSP',
              accountSlug: originalRateCard.rate_card_id.split('-')[1]!, // Extract account code
            });

            // Create new rate card for this customer. The copy takes the card's data columns and starts the
            // approval columns fresh as a draft (see customerRateCardCopyFields): the insert guard on
            // rate_cards refuses approval_type, rejected_at and rejection_reason carried from the original.
            const { data: newRateCard, error: rateCardError } = await client
              .from('rate_cards')
              .insert({
                ...customerRateCardCopyFields(originalRateCard as Record<string, unknown>),
                rate_card_id: newRateCardId,
                account_id: customerAccountId, // Assign to customer account (not user ID)
                vendor_account_id: data.lspAccountId, // LSP is vendor
                vendor_name: lspAccountName, // Set vendor name for easier display
                parent_rate_card_id: rateCardId, // Link to original rate card
                created_by: user.id,
                updated_by: user.id,
              })
              .select()
              .single();

            if (rateCardError) throw rateCardError;

            // Create assignment record
            const { error: assignmentError } = await client
              .from('rate_card_customer_assignments')
              .insert({
                rate_card_id: newRateCard.id,
                customer_account_id: customerAccountId,
                assigned_by: user.id,
              });

            if (assignmentError) {
              console.error('Assignment record creation failed:', assignmentError);
              throw assignmentError;
            }

            // Copy lane pairs and charges
            if (lanePairs && lanePairs.length > 0) {
              for (const lanePair of lanePairs) {
                // Extract only the fields we need to copy
                const {
                  id: lanePairId,
                  created_at: lpCreatedAt,
                  updated_at: lpUpdatedAt,
                  charges,
                  ...lanePairData
                } = lanePair;

                const { data: newLanePair, error: lanePairError } = await client
                  .from('rate_card_lane_pairs')
                  .insert({
                    ...lanePairData,
                    rate_card_id: newRateCard.id,
                    account_id: data.lspAccountId, // Use LSP account ID for lane pairs
                    created_by: user.id,
                    updated_by: user.id,
                  })
                  .select()
                  .single();

                if (lanePairError) {
                  // Log detailed error for debugging
                  console.error('Error copying lane pair:', {
                    error: lanePairError,
                    errorCode: lanePairError.code,
                    errorMessage: lanePairError.message,
                    errorDetails: lanePairError.details,
                    errorHint: lanePairError.hint,
                    rateCardId: newRateCard.id,
                    vendorAccountId: data.lspAccountId,
                    lanePairOrigin: lanePairData.port_of_loading_code,
                    lanePairDestination: lanePairData.port_of_discharge_code
                  });
                  continue;
                }

                // Copy charges for this lane pair
                if (lanePair.charges && lanePair.charges.length > 0 && newLanePair) {
                  const chargesToInsert = lanePair.charges.map((charge: any) => {
                    const {
                      id: chargeId,
                      created_at: chargeCreatedAt,
                      updated_at: chargeUpdatedAt,
                      lane_pair_id,
                      ...chargeData
                    } = charge;

                    return {
                      ...chargeData,
                      lane_pair_id: newLanePair.id,
                      account_id: data.lspAccountId, // LSP owns charges they create
                      created_by: user.id,
                      updated_by: user.id,
                      // Explicitly preserve template linking
                      charge_template_id: charge.charge_template_id || null,
                      is_template_linked: charge.is_template_linked || false,
                    };
                  });

                  const { error: chargesError } = await client
                    .from('rate_card_charges')
                    .insert(chargesToInsert);

                  if (chargesError) {
                    console.error('Error copying charges:', {
                      error: chargesError,
                      errorCode: chargesError.code,
                      errorMessage: chargesError.message,
                      lanePairId: newLanePair.id,
                      chargesCount: chargesToInsert.length
                    });
                  }
                }
              }
            }

            successCount++;
            results.push({
              rateCardId,
              customerId: customerAccountId, // Return the actual account ID used
              newRateCardId: newRateCard.id,
              success: true
            });

          } catch (error: any) {
            console.error('Error assigning rate card to customer:', {
              rateCardId,
              customerId,
              error: error.message,
              errorCode: error.code
            });
            errorCount++;
            results.push({
              rateCardId,
              customerId,
              success: false,
              // A card of another vendor account is refused by the database (42501): say why in words.
              error: assignFailureMessage(error, originalRateCard.vendor_account_id, data.lspAccountId)
            });
          }
        }
      }

      return {
        success: true,
        successCount,
        errorCount,
        totalAssignments: data.rateCardIds.length * data.customerIds.length,
        results
      };

    } catch (error) {
      console.error('Rate card assignment error:', error);

      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to assign rate cards',
        successCount: 0,
        errorCount: data.rateCardIds.length * data.customerIds.length,
        totalAssignments: data.rateCardIds.length * data.customerIds.length,
        results: []
      };
    }
  },
  {
    auth: true,
    schema: AssignRateCardsToCustomersSchema,
  }
);

// Schema for assigning rate cards with markup
const AssignRateCardsWithMarkupSchema = z.object({
  rateCardIds: z.array(z.string()),
  customerIds: z.array(z.string()),
  lspAccountId: z.string(),
  bulkMarkup: z.object({
    type: z.enum(['percentage', 'fixed']),
    value: z.number(),
  }).optional(),
  chargeOverrides: z.instanceof(Map).optional(),
});

/**
 * Assign rate cards to customers with markup (for partner rate cards)
 * This action applies charge-level markup when assigning partner rate cards
 */
export const assignRateCardsToCustomersWithMarkupAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Verify user has access to LSP account
    const { data: membership } = await client
      .from('accounts_memberships')
      .select('account_role')
      .eq('account_id', data.lspAccountId)
      .eq('user_id', user.id)
      .single();

    if (!membership) {
      throw new Error('You do not have access to this account');
    }

    // TRZ-562: the markup is written on the customer's copy after it is created, and only the LSP's rate_cards.manage
    // holders and owner seats may change a card the LSP holds. Asked before any copy is made, with the function the update
    // policy uses, so a seat outside the party is refused here and does not leave a copy without its markup behind.
    const { data: mayEdit, error: mayEditError } = await client.rpc('rate_card_party_may_edit', {
      p_account: data.lspAccountId,
    });

    if (mayEditError || !mayEdit) {
      throw new Error('You do not have permission to assign rate cards with a markup for this account');
    }

    // Get LSP account name
    const { data: lspAccount } = await client
      .from('accounts')
      .select('name')
      .eq('id', data.lspAccountId)
      .single();

    const lspAccountName = lspAccount?.name || 'LSP';

    try {
      let successCount = 0;
      let errorCount = 0;
      const results = [];

      for (const rateCardId of data.rateCardIds) {
        // Get the original rate card
        const { data: originalRateCard, error: fetchError } = await client
          .from('rate_cards')
          .select('*')
          .eq('id', rateCardId)
          .single();

        if (!originalRateCard) {
          errorCount++;
          results.push({
            rateCardId,
            success: false,
            error: 'Rate card not found'
          });
          continue;
        }

        // Check if this is a partner rate card
        if (originalRateCard.partner_relationship_id) {
          // Use the new database function for partner rate cards
          for (const customerId of data.customerIds) {
            try {
              // Call the database function to assign partner rate card
              const { data: assignResult, error: assignError } = await client
                .rpc('assign_partner_rate_card_to_customer', {
                  p_rate_card_id: rateCardId,
                  p_customer_account_id: customerId,
                  p_lsp_account_id: data.lspAccountId,
                  p_assigned_by: user.id
                });

              if (assignError) {
                throw assignError;
              }

              if ((assignResult as any)?.success) {
                // Apply markup to charges if specified
                if (data.chargeOverrides || data.bulkMarkup) {
                  const newRateCardId = (assignResult as any).rate_card_id;

                  // First, get the original charges to map IDs to charge codes
                  const { data: originalLanePairs } = await client
                    .from('rate_card_lane_pairs')
                    .select('id, rate_card_charges(id, charge_code, charge_amount)')
                    .eq('rate_card_id', rateCardId);

                  // Create a map of original charge ID to charge data
                  const originalChargeMap = new Map();
                  for (const lp of originalLanePairs || []) {
                    for (const charge of lp.rate_card_charges || []) {
                      originalChargeMap.set(charge.id, {
                        charge_code: charge.charge_code,
                        amount: charge.charge_amount
                      });
                    }
                  }

                  // Get all charges for the new rate card
                  const { data: lanePairs } = await client
                    .from('rate_card_lane_pairs')
                    .select('id, rate_card_charges(*)')
                    .eq('rate_card_id', newRateCardId);

                  // Apply markup to each charge
                  for (const lanePair of lanePairs || []) {
                    for (const charge of lanePair.rate_card_charges || []) {
                      let finalAmount = Number(charge.charge_amount);
                      const originalAmount = Number(charge.charge_amount);

                      // Find matching charge override
                      let overrideApplied = false;
                      if (data.chargeOverrides) {
                        // chargeOverrides Map is keyed by original charge ID
                        // We need to find which original charge this new charge corresponds to
                        // by matching charge_code
                        for (const [originalChargeId, override] of data.chargeOverrides.entries()) {
                          const originalCharge = originalChargeMap.get(originalChargeId);
                          if (originalCharge && originalCharge.charge_code === charge.charge_code) {
                            finalAmount = (override as any).finalAmount;
                            overrideApplied = true;
                            break;
                          }
                        }
                      }

                      // If no specific override, apply bulk markup
                      if (!overrideApplied && data.bulkMarkup) {
                        if (data.bulkMarkup.type === 'percentage') {
                          finalAmount = originalAmount * (1 + data.bulkMarkup.value / 100);
                        } else if (data.bulkMarkup.type === 'fixed') {
                          finalAmount = originalAmount + data.bulkMarkup.value;
                        }
                      }

                      // Update the charge with markup
                      if (finalAmount !== charge.charge_amount) {
                        const updateResult = await client
                          .from('rate_card_charges')
                          .update({
                            charge_amount: finalAmount,
                            // Store original in template_snapshot if needed
                            template_snapshot: {
                              original_amount: originalAmount,
                              markup_applied: true,
                              markup_type: data.bulkMarkup?.type || 'custom',
                              markup_value: data.bulkMarkup?.value || 0
                            }
                          })
                          .eq('id', charge.id);

                        if (updateResult.error) {
                          console.error('Failed to update charge with markup:', updateResult.error);
                        }
                      }
                    }
                  }

                  // Store markup metadata
                  const { data: marked, error: markupError } = await client
                    .from('rate_cards')
                    .update({
                      public_data: {
                        markup: {
                          source_rate_card_id: rateCardId,
                          bulk_markup: data.bulkMarkup,
                          applied_at: new Date().toISOString(),
                          applied_by: user.id
                        }
                      }
                    } as any)
                    .eq('id', newRateCardId)
                    .select('id');

                  // A seat outside the card's party matches no row (TRZ-562): the copy exists without its markup, so
                  // this card is not counted as assigned.
                  if (markupError || !marked || marked.length === 0) {
                    throw new Error(markupError?.message ?? 'You do not have permission to change this rate card');
                  }
                }

                successCount++;
                results.push({
                  rateCardId,
                  customerId,
                  newRateCardId: (assignResult as any).rate_card_id,
                  success: true
                });
              } else {
                throw new Error((assignResult as any)?.error || 'Failed to assign partner rate card');
              }
            } catch (error: any) {
              errorCount++;
              results.push({
                rateCardId,
                customerId,
                success: false,
                error: error.message || 'Failed to assign partner rate card'
              });
            }
          }
          continue; // Skip the regular assignment logic for partner cards
        }

        // Get lane pairs and charges
        const { data: lanePairs } = await client
          .from('rate_card_lane_pairs')
          .select(`
            *,
            charges: rate_card_charges(*)
          `)
          .eq('rate_card_id', rateCardId);

        // Assign to each customer with markup
        for (const customerId of data.customerIds) {
          try {
            // Determine customer account ID
            let customerAccountId = customerId;

            const { data: customerAccount } = await client
              .from('accounts')
              .select('id, name')
              .or(`id.eq.${filterUuid(customerId)},primary_owner_user_id.eq.${filterUuid(customerId)}`)
              .single();

            if (customerAccount) {
              customerAccountId = customerAccount.id;
            }

            // Generate new rate card ID
            const newRateCardId = await generateBulkRateCardId({
              type: 'LSP',
              accountSlug: originalRateCard.rate_card_id.split('-')[1]!,
            });

            // Create new rate card for this customer. The copy takes the card's data columns and starts the
            // approval columns fresh as a draft (see customerRateCardCopyFields): the insert guard on
            // rate_cards refuses approval_type, rejected_at and rejection_reason carried from the original.
            const { data: newRateCard, error: rateCardError } = await client
              .from('rate_cards')
              .insert({
                ...customerRateCardCopyFields(originalRateCard as Record<string, unknown>),
                rate_card_id: newRateCardId,
                account_id: customerAccountId,
                vendor_account_id: data.lspAccountId,
                vendor_name: lspAccountName,
                parent_rate_card_id: null, // Don't set parent to avoid versioning
                source_rate_card_id: rateCardId, // Track source instead
                created_by: user.id,
                updated_by: user.id,
              })
              .select()
              .single();

            if (rateCardError) throw rateCardError;

            // Create assignment record
            await client
              .from('rate_card_customer_assignments')
              .insert({
                rate_card_id: newRateCard.id,
                customer_account_id: customerAccountId,
                assigned_by: user.id,
              });

            // Copy lane pairs and charges with markup
            if (lanePairs && lanePairs.length > 0) {
              for (const lanePair of lanePairs) {
                const {
                  id: lanePairId,
                  created_at: lpCreatedAt,
                  updated_at: lpUpdatedAt,
                  charges,
                  ...lanePairData
                } = lanePair;

                const { data: newLanePair, error: lanePairError } = await client
                  .from('rate_card_lane_pairs')
                  .insert({
                    ...lanePairData,
                    rate_card_id: newRateCard.id,
                    account_id: data.lspAccountId, // LSP owns lane pairs
                    created_by: user.id,
                    updated_by: user.id,
                  })
                  .select()
                  .single();

                if (lanePairError) {
                  console.error('Error copying lane pair with markup:', {
                    error: lanePairError,
                    errorCode: lanePairError.code,
                    errorMessage: lanePairError.message,
                    rateCardId: newRateCard.id,
                    lspAccountId: data.lspAccountId
                  });
                  continue;
                }

                if (newLanePair && charges && charges.length > 0) {
                  // Apply markup to charges
                  for (const charge of charges) {
                    // Get markup for this charge
                    const chargeAny = charge as any;
                    let finalAmount = chargeAny.amount ?? charge.charge_amount;

                    if (data.chargeOverrides && data.chargeOverrides.has(charge.id)) {
                      // Use specific override for this charge
                      const override = data.chargeOverrides.get(charge.id);
                      if (override) {
                        finalAmount = (override as any).finalAmount;
                      }
                    } else if (data.bulkMarkup) {
                      // Apply bulk markup
                      if (data.bulkMarkup.type === 'percentage') {
                        finalAmount = (chargeAny.amount ?? charge.charge_amount) * (1 + data.bulkMarkup.value / 100);
                      } else if (data.bulkMarkup.type === 'fixed') {
                        finalAmount = (chargeAny.amount ?? charge.charge_amount) + data.bulkMarkup.value;
                      }
                    }

                    const {
                      id: chargeId,
                      created_at: chargeCreatedAt,
                      updated_at: chargeUpdatedAt,
                      ...chargeData
                    } = charge as any;

                    const { error: chargeInsertError } = await client
                      .from('rate_card_charges')
                      .insert({
                        ...chargeData,
                        lane_pair_id: newLanePair.id,
                        account_id: data.lspAccountId, // LSP owns charges
                        amount: finalAmount, // Use marked up amount
                        original_amount: chargeAny.amount ?? charge.charge_amount, // Store original for reference
                        created_by: user.id,
                        updated_by: user.id,
                      });

                    if (chargeInsertError) {
                      console.error('Error copying charge with markup:', {
                        error: chargeInsertError,
                        errorCode: chargeInsertError.code,
                        errorMessage: chargeInsertError.message,
                        lanePairId: newLanePair.id
                      });
                    }
                  }
                }
              }
            }

            // Store markup history in public_data
            if (data.chargeOverrides || data.bulkMarkup) {
              const markupData = {
                source_rate_card_id: rateCardId,
                target_rate_card_id: newRateCard.id,
                customer_account_id: customerAccountId,
                bulk_markup_percentage: data.bulkMarkup?.type === 'percentage' ? data.bulkMarkup.value : null,
                bulk_markup_type: data.bulkMarkup?.type,
                charge_markups: data.chargeOverrides ?
                  Array.from(data.chargeOverrides.entries()).map(([id, markup]) => ({
                    chargeId: id,
                    ...(markup as any)
                  })) : null,
                created_by: user.id,
                created_at: new Date().toISOString(),
              };

              const { data: marked, error: markupError } = await client
                .from('rate_cards')
                .update({
                  public_data: {
                    markup: markupData
                  }
                } as any)
                .eq('id', newRateCard.id)
                .select('id');

              // A seat outside the card's party matches no row (TRZ-562): not counted as assigned.
              if (markupError || !marked || marked.length === 0) {
                throw new Error(markupError?.message ?? 'You do not have permission to change this rate card');
              }
            }

            successCount++;
            results.push({
              rateCardId,
              customerId: customerAccountId,
              newRateCardId: newRateCard.id,
              success: true
            });

          } catch (error: any) {
            console.error('Error assigning rate card with markup:', {
              rateCardId,
              customerId,
              error: error.message,
              errorCode: error.code
            });
            errorCount++;
            results.push({
              rateCardId,
              customerId,
              success: false,
              error: error.message
            });
          }
        }
      }

      return {
        success: true,
        successCount,
        errorCount,
        totalAssignments: data.rateCardIds.length * data.customerIds.length,
        results
      };

    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to assign rate cards with markup',
        successCount: 0,
        errorCount: data.rateCardIds.length * data.customerIds.length,
        results: []
      };
    }
  },
  {
    auth: true,
    schema: AssignRateCardsWithMarkupSchema,
  }
);

const ApplyChangesToAssignedRateCardsSchema = z.object({
  parentRateCardId: z.string(),
  lspAccountId: z.string(),
  changeType: z.enum(['lane_pairs', 'charges', 'all']),
  specificLanePairId: z.string().optional(),
});

/**
 * Apply changes to all rate cards assigned from a parent rate card
 * This enables centralized updates for LSP rate cards
 */
export const applyChangesToAssignedRateCardsAction = enhanceAction(
  async function (data, user) {
    const client = getSupabaseServerClient();

    // Verify user has access to LSP account
    const { data: membership } = await client
      .from('accounts_memberships')
      .select('account_role')
      .eq('account_id', data.lspAccountId)
      .eq('user_id', user.id)
      .single();

    if (!membership) {
      throw new Error('You do not have access to this account');
    }

    // TRZ-562: only the LSP's rate_cards.manage holders and owner seats may change the cards it assigned. Asked before
    // anything is deleted or copied, with the same function the update policy uses, so a seat outside the party is
    // refused here and not half way through a card.
    const { data: mayEdit, error: mayEditError } = await client.rpc('rate_card_party_may_edit', {
      p_account: data.lspAccountId,
    });

    if (mayEditError || !mayEdit) {
      throw new Error('You do not have permission to change the rate cards this account assigned');
    }

    // Find all rate cards that were assigned from this parent
      const { data: assignedRateCards } = await client
        .from('rate_cards')
        .select('id, account_id, rate_card_name')
        .eq('parent_rate_card_id', data.parentRateCardId)
        .neq('account_id', data.lspAccountId); // Exclude the original

      if (!assignedRateCards || assignedRateCards.length === 0) {
        return {
          success: true,
          message: 'No assigned rate cards found to update',
          updatedCount: 0
        };
      }

      // Get the latest data from the parent rate card
      const { data: parentRateCard } = await client
        .from('rate_cards')
        .select(`
          *,
          lane_pairs: rate_card_lane_pairs(
            *,
            charges: rate_card_charges(*)
          )
        `)
        .eq('id', data.parentRateCardId)
        .single();

      if (!parentRateCard) {
        throw new Error('Parent rate card not found');
      }

      let successCount = 0;
      let errorCount = 0;
      const results = [];

      // Update each assigned rate card
      for (const assignedCard of assignedRateCards) {
        try {
          if (data.changeType === 'all' || data.changeType === 'lane_pairs') {
            // Delete existing lane pairs and charges
            const { data: existingLanePairs } = await client
              .from('rate_card_lane_pairs')
              .select('id')
              .eq('rate_card_id', assignedCard.id);

            if (existingLanePairs && existingLanePairs.length > 0) {
              // Delete charges first
              await client
                .from('rate_card_charges')
                .delete()
                .in('lane_pair_id', existingLanePairs.map(lp => lp.id));

              // Then delete lane pairs
              await client
                .from('rate_card_lane_pairs')
                .delete()
                .eq('rate_card_id', assignedCard.id);
            }

            // Copy updated lane pairs and charges
            if (parentRateCard.lane_pairs && parentRateCard.lane_pairs.length > 0) {
              for (const lanePair of parentRateCard.lane_pairs) {
                const {
                  id,
                  created_at,
                  updated_at,
                  charges,
                  ...lanePairData
                } = lanePair;

                const { data: newLanePair } = await client
                  .from('rate_card_lane_pairs')
                  .insert({
                    ...lanePairData,
                    rate_card_id: assignedCard.id,
                    account_id: data.lspAccountId, // LSP owns lane pairs they create
                    created_by: user.id,
                    updated_by: user.id,
                  })
                  .select()
                  .single();

                // Copy charges
                if (lanePair.charges && lanePair.charges.length > 0 && newLanePair) {
                  const chargesToInsert = lanePair.charges.map((charge: any) => {
                    const {
                      id,
                      created_at,
                      updated_at,
                      lane_pair_id,
                      ...chargeData
                    } = charge;

                    return {
                      ...chargeData,
                      lane_pair_id: newLanePair.id,
                      account_id: data.lspAccountId, // LSP owns charges they create
                      created_by: user.id,
                      updated_by: user.id,
                      // Explicitly preserve template linking
                      charge_template_id: charge.charge_template_id || null,
                      is_template_linked: charge.is_template_linked || false,
                    };
                  });

                  await client
                    .from('rate_card_charges')
                    .insert(chargesToInsert);
                }
              }
            }
          }

          // Update the rate card metadata
          const { data: updatedCard, error: cardError } = await client
            .from('rate_cards')
            .update({
              rate_card_name: parentRateCard.rate_card_name,
              base_currency: parentRateCard.base_currency,
              transport_mode_id: parentRateCard.transport_mode_id,
              comments: parentRateCard.comments,
              effective_from: parentRateCard.effective_from,
              effective_to: parentRateCard.effective_to,
              updated_by: user.id,
              last_modified: new Date().toISOString(),
            })
            .eq('id', assignedCard.id)
            .select('id');

          // A card the update did not change is not a success (TRZ-562).
          if (cardError || !updatedCard || updatedCard.length === 0) {
            throw new Error(cardError?.message ?? 'You do not have permission to change this rate card');
          }

          successCount++;
          results.push({
            rateCardId: assignedCard.id,
            rateCardName: assignedCard.rate_card_name,
            success: true
          });

        } catch (error: any) {
          errorCount++;
          results.push({
            rateCardId: assignedCard.id,
            rateCardName: assignedCard.rate_card_name,
            success: false,
            error: error.message
          });
        }
      }

      return {
        success: true,
        updatedCount: successCount,
        errorCount,
        totalAssigned: assignedRateCards.length,
        results
      };

  },
  {
    auth: true,
    schema: ApplyChangesToAssignedRateCardsSchema,
  }
);
