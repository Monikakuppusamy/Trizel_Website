'use server';

import { filterUuid } from '~/lib/postgrest-filter';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { type LanePairFilter, findRateCardIdsByLaneFilters } from './rate-card-lane-filter';
import { revalidatePath } from 'next/cache';
import { RateCardApprovalEmailService } from './rate-card-approval-email.service';
import { handleRateCardApproval } from './rate-card-approval-handler';
import { getCachedAccountType } from './get-cached-account-type';

// The token of the LIVE approval row of one approver on one rate card: status pending, not expired, and
// the newest (highest sequence, then newest) when a card that was submitted again holds more than one
// round for the same email. The decided rows of earlier rounds are kept as history and never match. Read
// with the admin client because the token column is not readable with a signed-in session. Returns null,
// with a log line, when there is no such row (for example the link has expired and needs reissuing): the
// caller skips that approver's email instead of failing the whole action.
async function getLiveApprovalToken(rateCardId: string, approverEmail: string): Promise<string | null> {
  const { getSupabaseServerAdminClient } = await import('@kit/supabase/server-admin-client');

  const { data, error } = await getSupabaseServerAdminClient()
    .from('rate_card_approvals')
    .select('approval_token')
    .eq('rate_card_id', rateCardId)
    .eq('approver_email', approverEmail)
    .eq('approval_status', 'pending')
    .gt('token_expires_at', new Date().toISOString())
    .order('approval_sequence', { ascending: false })
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    console.error('Could not read the live approval for rate card', rateCardId, error.message);
    return null;
  }

  if (!data?.approval_token) {
    console.warn('No live pending approval to email for rate card', rateCardId);
    return null;
  }

  return data.approval_token;
}

// Get vendor relationship for current user's LSP account
export async function getVendorRelationship(shipperAccountId: string) {
  const client = getSupabaseServerClient();

  // Get current user's account
  const { data: userAccount } = await client
    .from('user_account_workspace')
    .select('account_id:id')
    .single() as { data: { account_id: string } | null };

  if (!userAccount) {
    return null;
  }

  // Check if there's a vendor relationship
  const { data: vendorRelationship } = await client
    .from('vendor_relationships')
    .select('*')
    .eq('shipper_account_id', shipperAccountId)
    .eq('vendor_account_id', userAccount.account_id)
    .single();

  return vendorRelationship;
}

// Submit rate card for approval
const SubmitRateCardSchema = z.object({
  rate_card_id: z.string().uuid(),
  approvers: z.array(z.object({
    email: z.string().email(),
    name: z.string(),
    role: z.string(),
    sequence: z.number(),
    is_final: z.boolean()
  }))
});

// Update rate card approvers
const UpdateRateCardApproversSchema = z.object({
  rate_card_id: z.string().uuid(),
  approvers: z.array(z.object({
    email: z.string().email(),
    name: z.string(),
    role: z.string(),
    sequence: z.number(),
    is_final: z.boolean()
  }))
});

export const submitRateCardForApprovalAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    try {
      // Get rate card details for email
      const { data: rateCard, error: rateCardError } = await client
        .from('rate_cards')
        .select(`
          id,
          rate_card_name,
          effective_from,
          effective_to,
          account_id,
          vendor_account_id,
          vendor_relationship_id,
          partner_relationship_id,
          vendor_name,
          parent_rate_card_id,
          vendor_relationship:vendor_relationship_id (
            vendor_name,
            vendor_account:vendor_account_id (
              id,
              name,
              email
            ),
            shipper_account:shipper_account_id (
              id,
              name,
              slug
            )
          ),
          partner_relationship:partner_relationship_id (
            id,
            partner_code,
            partner_user_id,
            primary_lsp_account_id,
            status
          )
        `)
        .eq('id', data.rate_card_id)
        .single();

      if (rateCardError) {
        console.error('Error fetching rate card:', rateCardError);
        throw new Error('Failed to fetch rate card details');
      }

      if (!rateCard) {
        throw new Error('Rate card not found');
      }


      // Handle partner rate cards
      if (rateCard.partner_relationship) {

        // Get partner user account details (this has the partner name)
        const { data: partnerAccount } = await client
          .from('accounts')
          .select('id, name, email')
          .eq('primary_owner_user_id', rateCard.partner_relationship.partner_user_id)
          .eq('is_personal_account', true)
          .single();

        // Get LSP account details
        const { data: lspAccount } = await client
          .from('accounts')
          .select('id, name, slug, email')
          .eq('id', rateCard.partner_relationship.primary_lsp_account_id)
          .single();

        // Create a vendor_relationship-like structure for partner cards
        (rateCard as any).vendor_relationship = {
          vendor_name: partnerAccount?.name || rateCard.partner_relationship.partner_code || 'Partner',
          vendor_account: partnerAccount || {
            id: rateCard.partner_relationship.partner_user_id,
            name: (partnerAccount as any)?.name || rateCard.partner_relationship.partner_code || 'Partner',
            email: (partnerAccount as any)?.email || ''
          },
          shipper_account: lspAccount || {
            id: rateCard.account_id,
            name: (lspAccount as any)?.name || 'LSP',
            slug: (lspAccount as any)?.slug || ''
          }
        };
      }
      // For LSP-assigned rate cards, we need to create a structure similar to vendor relationship
      // to provide necessary information for the submission process
      else if (!rateCard.vendor_relationship && rateCard.vendor_account_id) {
        // This is an LSP-assigned rate card
        const { data: vendorAccount } = await client
          .from('accounts')
          .select('id, name, email')
          .eq('id', rateCard.vendor_account_id!)
          .single();

        const { data: shipperAccount } = await client
          .from('accounts')
          .select('id, name, slug')
          .eq('id', rateCard.account_id!)
          .single();

        // Create a pseudo vendor_relationship structure for LSP-assigned cards
        (rateCard as any).vendor_relationship = {
          vendor_name: rateCard.vendor_name || vendorAccount?.name || 'Unknown Vendor',
          vendor_account: vendorAccount || { id: rateCard.vendor_account_id!, name: 'Unknown', email: '' },
          shipper_account: shipperAccount || { id: rateCard.account_id!, name: 'Unknown', slug: '' }
        };
      }

      if (!rateCard.vendor_relationship) {
        console.error('Failed to create vendor_relationship. Rate card:', rateCard);
        throw new Error('Unable to determine vendor or partner information for rate card');
      }

      // Submit rate card using the database function
      const { data: result, error } = await client
        .rpc('submit_rate_card_for_approval', {
          p_rate_card_id: data.rate_card_id,
          p_approvers: data.approvers
        });

      if (error) {
        console.error('Error submitting rate card:', error);
        throw error;
      }

      // Check if the function returned an error
      if (result && !(result as any).success) {
        console.error('Rate card submission failed:', (result as any).error);
        throw new Error((result as any).error || 'Failed to submit rate card for approval');
      }

      // Determine the actual customer account name for assigned rate cards
      let customerAccountName = (rateCard.vendor_relationship as any)?.shipper_account?.name || 'Unknown Account';

      // Check if this is an assigned rate card (has parent_rate_card_id)
      if (rateCard.parent_rate_card_id) {
        // Get the customer assignment to find the actual customer
        const { data: assignment } = await client
          .from('rate_card_customer_assignments')
          .select(`
            customer_account_id,
            customer_account:accounts!customer_account_id (
              id,
              name
            )
          `)
          .eq('rate_card_id', data.rate_card_id)
          .single();

        if (assignment?.customer_account) {
          customerAccountName = assignment.customer_account.name;
        }
      }

      // Send emails to external approvers
      const emailService = new RateCardApprovalEmailService(client);
      const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7); // 7 days expiry

      for (const approver of data.approvers) {
        // Check if approver is a team member by looking up their user account
        const { data: userAccount } = await client
          .from('accounts')
          .select('id, primary_owner_user_id')
          .eq('email', approver.email)
          .eq('is_personal_account', true)
          .single();

        let isTeamMember = false;
        if (userAccount) {
          // Check if this user is a member of the shipper account
          const { data: membership } = await client
            .from('accounts_memberships')
            .select('user_id')
            .eq('account_id', rateCard.account_id!)
            .eq('user_id', userAccount.primary_owner_user_id)
            .single();

          isTeamMember = !!membership;
        }

        // Only send emails to external approvers (non-team members)
        if (!isTeamMember) {
          // Get the live approval's token. The token column is not readable with a signed-in
          // session (see 20261127140000_restrict_rate_card_approvals_writes.sql), so it is read
          // with the admin client. This runs only after the database function above (which checks
          // the caller may do this) has succeeded. A resubmitted card keeps its decided rows, so
          // the same email can have several rows: only the live pending one is used.
          const approvalToken = await getLiveApprovalToken(data.rate_card_id, approver.email);

          if (approvalToken) {
            const magicLink = `${baseUrl}/approve/rate-card?token=${approvalToken}`;

            await emailService.sendApprovalRequestEmail({
              approverEmail: approver.email,
              approverName: approver.name,
              rateCardName: rateCard.rate_card_name ?? '',
              vendorName: (rateCard.vendor_relationship as any)?.vendor_name ?? '',
              effectiveDates: rateCard.effective_from && rateCard.effective_to ? {
                from: rateCard.effective_from,
                to: rateCard.effective_to
              } : undefined,
              magicLink,
              expiresAt: expiresAt.toISOString(),
              requesterName: (user.user_metadata?.name as string) || user.email || 'Unknown',
              requesterEmail: user.email || 'unknown@example.com',
              accountName: customerAccountName,
            });
          }
        }
      }

      return {
        success: true,
        data: result
      };
    } catch (error) {
      console.error('Error submitting rate card:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to submit rate card for approval'
      };
    }
  },
  {
    auth: true,
    schema: SubmitRateCardSchema
  }
);

// Approve/Reject rate card
const ProcessRateCardApprovalSchema = z.object({
  approval_token: z.string().uuid(),
  action: z.enum(['approve', 'reject']),
  comments: z.string().optional()
});

// The decision itself, by token. Shared by the token action (the emailed link, no session) and the
// by-id action (signed-in screens). Not exported: only the two actions below reach it.
async function processApprovalByToken(data: {
  approval_token: string;
  action: 'approve' | 'reject';
  comments?: string;
}) {
  // Use admin client for external approvers since they're not authenticated
  const { getSupabaseServerAdminClient } = await import('@kit/supabase/server-admin-client');
  const client = getSupabaseServerAdminClient();

  try {
    const { data: result, error } = await client
      .rpc('process_rate_card_approval', {
        p_approval_token: data.approval_token,
        p_action: data.action,
        p_comments: data.comments
      });

    if (error) throw error;

    // Check if the function returned an error
    const resultObj = result as any;
    if (resultObj && !resultObj.success) {
      console.error('Rate card approval failed:', resultObj.error);
      return {
        success: false,
        error: resultObj.error || 'Failed to process rate card approval'
      };
    }

    // When a rate card is fully approved, queue pending invoices for validation (TG8)
    if (resultObj?.action === 'approve' && resultObj?.is_final && resultObj?.rate_card_id) {
      try {
        const { data: rateCard } = await client
          .from('rate_cards')
          .select('id, account_id, vendor_account_id')
          .eq('id', resultObj.rate_card_id)
          .single();

        if (rateCard?.vendor_account_id && rateCard?.account_id) {
          await handleRateCardApproval(
            client,
            rateCard.id,
            rateCard.vendor_account_id,
            rateCard.account_id,
          );
        }
      } catch (approvalHandlerError) {
        // Log but do not block the approval response -- invoice re-queuing is a side-effect
        console.error(
          'Failed to queue pending invoices after rate card approval:',
          approvalHandlerError,
        );
      }
    }

    return {
      success: true,
      data: result
    };
  } catch (error) {
    console.error('Error processing rate card approval:', error);
    return {
      success: false,
      error: 'Failed to process rate card approval'
    };
  }
}

export const processRateCardApprovalAction = enhanceAction(
  async (data) => processApprovalByToken(data),
  {
    auth: false, // Allow external approvers to use this action
    schema: ProcessRateCardApprovalSchema
  }
);

// Approve/Reject by approval id, for the signed-in screens (pending list, rate card detail, the signed-in
// approve page). The approval token is not readable with a signed-in session, so these screens never hold
// it: the token is read here with the admin client, and ONLY for the approver the row names. The caller
// must be that approver: the row's approver_user_id is the caller's user id or, for a row addressed by
// email only, the caller's verified email is the row's approver_email. There is no manager override
// (holding rate_cards.approve on the account does not let a user decide another approver's row). The
// caller must also still be a member of the rate card's account, so a person removed from the account
// after being named can no longer decide in the app (the emailed link is a separate decision).
// Every refusal, an unknown id, an already decided row and a caller who is not the named approver alike,
// returns the same error, so the response cannot be used to tell which approval ids exist.
const ProcessRateCardApprovalByIdSchema = z.object({
  approval_id: z.string().uuid(),
  action: z.enum(['approve', 'reject']),
  comments: z.string().optional()
});

// The checks that stand between a signed-in user and an approval row: the user must be the approver the row
// names, and must still be a member of the rate card's account. True means the user may decide this approval.
// This is the action's permission gate (the gate census looks for it by name): the admin client the action
// reads the token with does not apply row security, so these two checks are all that decides who may use it.
async function requireApprovalMembership(
  approval: { approver_user_id: string | null; approver_email: string | null; rate_card_id: string | null },
  user: { id: string; email?: string | null }
): Promise<boolean> {
  const { getSupabaseServerAdminClient } = await import('@kit/supabase/server-admin-client');
  const adminClient = getSupabaseServerAdminClient();

  const isNamedByUserId = !!approval.approver_user_id && approval.approver_user_id === user.id;
  // A row with no approver_user_id (an approver who had no account when the card was submitted) is
  // matched by verified email. The session claims the server action sees carry no
  // email_confirmed_at, so this branch is false for everyone today and such a row cannot be decided
  // in the app (the emailed link still works). Fixing it needs the project's email confirmation
  // settings (enable_confirmations, autoconfirm) checked in production first: do not loosen the
  // test to user.email alone.
  // JWTUserData does not declare email_confirmed_at, so it is read through a narrow type; absent means false.
  const emailConfirmedAt = (user as { email_confirmed_at?: string | null }).email_confirmed_at;
  const isNamedByVerifiedEmail =
    !approval.approver_user_id &&
    !!user.email &&
    !!emailConfirmedAt &&
    user.email.toLowerCase() === (approval.approver_email ?? '').toLowerCase();

  if (!isNamedByUserId && !isNamedByVerifiedEmail) {
    return false;
  }

  // Still a member of the card's account? The card's own account is read, not the approval row's copy.
  if (!approval.rate_card_id) {
    return false;
  }

  const { data: card } = await adminClient
    .from('rate_cards')
    .select('account_id')
    .eq('id', approval.rate_card_id)
    .maybeSingle();

  if (!card?.account_id) {
    return false;
  }

  // A personal account has no membership row: it is the user's own when its id is the user's id.
  if (card.account_id !== user.id) {
    const { data: membership } = await adminClient
      .from('accounts_memberships')
      .select('user_id')
      .eq('user_id', user.id)
      .eq('account_id', card.account_id)
      .maybeSingle();

    if (!membership) {
      return false;
    }
  }

  return true;
}

export const processRateCardApprovalByIdAction = enhanceAction(
  async (data, user) => {
    const { getSupabaseServerAdminClient } = await import('@kit/supabase/server-admin-client');
    const adminClient = getSupabaseServerAdminClient();

    const refusal = {
      success: false as const,
      error: 'Approval not found or not available to you'
    };

    const { data: approval } = await adminClient
      .from('rate_card_approvals')
      .select('approval_token, approver_user_id, approver_email, approval_status, rate_card_id')
      .eq('id', data.approval_id)
      .maybeSingle();

    if (!approval || approval.approval_status !== 'pending' || !approval.approval_token) {
      return refusal;
    }

    if (!(await requireApprovalMembership(approval, user))) {
      return refusal;
    }

    return processApprovalByToken({
      approval_token: approval.approval_token,
      action: data.action,
      comments: data.comments
    });
  },
  {
    auth: true,
    schema: ProcessRateCardApprovalByIdSchema
  }
);

// Add comment to rate card
const AddRateCardCommentSchema = z.object({
  rate_card_id: z.string().uuid(),
  account_id: z.string().uuid(),
  comment_text: z.string().min(1),
  comment_type: z.enum(['general', 'revision_request', 'approval', 'rejection']).default('general'),
  is_internal: z.boolean().default(false)
});

export const addRateCardCommentAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    try {
      const { error } = await client
        .from('rate_card_comments')
        .insert({
          ...data,
          user_id: user.id,
          user_name: user.user_metadata?.name || user.email,
          user_email: user.email
        } as any);

      if (error) throw error;

      return {
        success: true
      };
    } catch (error) {
      console.error('Error adding comment:', error);
      return {
        success: false,
        error: 'Failed to add comment'
      };
    }
  },
  {
    auth: true,
    schema: AddRateCardCommentSchema
  }
);

// Create new version of rate card
const CreateRateCardVersionSchema = z.object({
  rate_card_id: z.string().uuid(),
  version_notes: z.string().optional()
});

// Legacy version creation action (kept for backward compatibility)
export const createRateCardVersionAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    try {
      // Call the database function to create a new version
      // The function returns: { new_rate_card_id, version_number, rate_card_id }
      const { data: result, error } = await client
        .rpc('create_rate_card_version', {
          p_rate_card_id: data.rate_card_id,
          p_reason: data.version_notes
        });

      if (error) throw error;

      // Extract the new rate card ID from the result object
      const newRateCardId = (result as any)?.new_rate_card_id;

      if (!newRateCardId) {
        throw new Error('Failed to get new rate card ID from version creation');
      }

      // Revalidate the rate cards page
      revalidatePath('/[account]/rate-cards');

      return {
        success: true,
        data: {
          newRateCardId
        }
      };
    } catch (error) {
      console.error('Error creating rate card version:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create rate card version'
      };
    }
  },
  {
    auth: true,
    schema: CreateRateCardVersionSchema
  }
);

// Check if rate card needs versioning
export async function shouldVersionRateCard(rateCardId: string) {
  const client = getSupabaseServerClient();

  const { data, error } = await (client
    .rpc as any)('should_version_rate_card', {
      p_rate_card_id: rateCardId
    });

  if (error) {
    console.error('Error checking rate card version status:', error);
    return false;
  }

  return data;
}

// Enhanced versioning check for templates with approved assignments
export async function checkTemplateVersioningNeeds(rateCardId: string) {
  const client = getSupabaseServerClient();

  try {
    // Get the rate card details
    const { data: rateCard } = await client
      .from('rate_cards')
      .select('approval_status, parent_rate_card_id, account_id, vendor_account_id')
      .eq('id', rateCardId)
      .single();

    if (!rateCard) {
      return {
        needsVersioning: false,
        reason: 'Rate card not found',
        isTemplate: false,
        approvedAssignments: []
      };
    }

    const isTemplate = !rateCard.parent_rate_card_id;

    if (!isTemplate) {
      // For assignments, check if this specific card is approved
      return {
        needsVersioning: rateCard.approval_status === 'approved',
        reason: rateCard.approval_status === 'approved' ?
          'Assignment is approved and requires versioning' :
          'Assignment is not approved',
        isTemplate: false,
        approvedAssignments: []
      };
    }

    // For templates, check if any assignments are approved
    const { data: assignments } = await client
      .from('rate_cards')
      .select(`
        id,
        rate_card_name,
        approval_status,
        customer:account_id (
          id,
          name
        )
      `)
      .eq('parent_rate_card_id', rateCardId);

    const approvedAssignments = assignments?.filter(a => a.approval_status === 'approved') || [];

    return {
      needsVersioning: approvedAssignments.length > 0,
      reason: approvedAssignments.length > 0 ?
        `${approvedAssignments.length} customer assignment(s) are approved` :
        'No approved assignments found',
      isTemplate: true,
      approvedAssignments: approvedAssignments.map(a => ({
        id: a.id,
        name: a.rate_card_name,
        customerName: (a.customer as any)?.name || 'Unknown Customer',
        customerId: (a.customer as any)?.id
      })),
      templateStatus: rateCard.approval_status
    };

  } catch (error) {
    console.error('Error checking template versioning needs:', error);
    return {
      needsVersioning: false,
      reason: 'Error checking versioning requirements',
      isTemplate: false,
      approvedAssignments: []
    };
  }
}

// Archive/Reactivate rate card
const ArchiveRateCardSchema = z.object({
  rate_card_id: z.string().uuid(),
  is_active: z.boolean(),
  archive_notes: z.string().optional()
});

export const archiveRateCardAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    try {
      // Update the rate card's active status
      const { data: changed, error } = await client
        .from('rate_cards')
        .update({
          is_active: data.is_active,
          last_modified: new Date().toISOString(),
          updated_by: user.id
        })
        .eq('id', data.rate_card_id)
        .select('id');

      if (error) throw error;
      // A seat outside the card's party matches no row (TRZ-562): that is a refusal, not a success.
      if (!changed || changed.length === 0) {
        throw new Error('You do not have permission to change this rate card');
      }

      // Add a comment if notes were provided
      if (data.archive_notes) {
        // Get the rate card's account_id
        const { data: rateCard } = await client
          .from('rate_cards')
          .select('account_id')
          .eq('id', data.rate_card_id)
          .single();

        if (rateCard) {
          await client
            .from('rate_card_comments')
            .insert({
              rate_card_id: data.rate_card_id,
              account_id: rateCard.account_id,
              user_id: user.id,
              user_name: user.user_metadata?.name || user.email,
              user_email: user.email,
              comment_text: data.archive_notes,
              comment_type: 'general',
              is_internal: true
            } as any);
        }
      }

      // Revalidate the rate cards pages
      revalidatePath('/[account]/rate-cards');

      return {
        success: true
      };
    } catch (error) {
      console.error('Error archiving rate card:', error);
      return {
        success: false,
        error: 'Failed to update rate card status'
      };
    }
  },
  {
    auth: true,
    schema: ArchiveRateCardSchema
  }
);

// Get rate cards with vendor info
export async function getRateCardsWithVendorInfo(
  accountId: string,
  filters?: {
    vendor_id?: string;
    approval_status?: string;
    search?: string;
    customer?: string;
    lsp?: string;
    origin?: string;
    pol?: string;
    pod?: string;
    destination?: string;
    service_type?: string;
    container_type?: string;
    carrier?: string;
    currency?: string;
    effective_from?: string;
    effective_to?: string;
  }
) {
  const client = getSupabaseServerClient();

  const { data: { user: currentUser } } = await client.auth.getUser();
  const currentUserId = currentUser?.id || '';

  // First check if this is a vendor viewing the shipper's account
  const { data: membership } = await client
    .from('accounts_memberships')
    .select('account_role')
    .eq('user_id', currentUserId)
    .eq('account_id', accountId)
    .single();

  const isVendorViewing = membership?.account_role === 'vendor';
  const isCustomerViewing = membership?.account_role === 'customer';

  const RATE_CARD_SELECT = `
      id,
      rate_card_id,
      rate_card_name,
      supplier_code,
      forwarder_name,
      effective_from,
      effective_to,
      base_currency,
      approval_status,
      approval_metadata,
      is_active,
      vendor_relationship_id,
      partner_relationship_id,
      created_at,
      account_id,
      vendor_account_id,
      vendor_name,
      version_number,
      parent_rate_card_id,
      is_latest_version,
      version_notes,
      vendor_relationship:vendor_relationship_id (
        id,
        vendor_name,
        vendor_code,
        vendor_status,
        vendor_account_id,
        shipper_account_id,
        vendor_account:vendor_account_id (
          id,
          name,
          email
        ),
        shipper_account:shipper_account_id (
          id,
          name
        )
      ),

      customer:account_id (
        id,
        name,
        slug
      ),
      rate_card_approvals (
        id,
        approval_status,
        approver_email,
        approval_sequence,
        is_final_approver
      ),
      lane_pairs:rate_card_lane_pairs(count),
      vendor_account:vendor_account_id (
        id,
        name,
        account_type
      )
    `;

  // Applies the non-id filters shared by the LSP + shipper branches below
  // (vendor/approval/search/lsp/currency/date) to a given query builder.
  // Extracted so the assigned-ids chunked-merge path can apply the exact same
  // filters to each parallel sub-query instead of duplicating the logic.
  // The lane-pair filter is handled separately (see getLaneMatchIds) as a JS
  // post-filter rather than an `id.in.(...)` URL filter, because the matching
  // rate-card-id set can hold hundreds/thousands of UUIDs and would blow past
  // PostgREST's URL length limit ("URI too long").
  const applyNonLaneFilters = (q: any) => {
    let result = q;

    if (filters?.vendor_id) {
      result = result.eq('vendor_relationship_id', filters.vendor_id);
    }
    if (filters?.approval_status) {
      result = result.eq('approval_status', filters.approval_status);
    }
    if (filters?.search) {
      result = result.ilike('rate_card_name', `%${filters.search}%`);
    }
    if (filters?.lsp) {
      const lspIds = filters.lsp.split(',').filter(Boolean);
      if (lspIds.length > 0) {
        result = result.in('vendor_account_id', lspIds);
      }
    }
    if (filters?.currency) {
      result = result.eq('base_currency', filters.currency);
    }
    if (filters?.effective_from) {
      result = result.gte('effective_from', filters.effective_from);
    }
    if (filters?.effective_to) {
      result = result.lte('effective_to', filters.effective_to);
    }

    return result;
  };

  // Resolve the set of rate-card ids matching the active lane-pair filters.
  // Returns null when no lane-pair filter is active, or a Set (possibly empty)
  // of allowed ids otherwise. Memoized so the chunked-merge path (which calls
  // it once per sub-query) only runs the lookup a single time.
  let laneMatchIdsCache: Set<string> | null | undefined;
  const getLaneMatchIds = async (): Promise<Set<string> | null> => {
    if (laneMatchIdsCache !== undefined) return laneMatchIdsCache;

    const lanePairFilters: LanePairFilter[] = [];
    if (filters?.carrier) lanePairFilters.push({ column: 'carrier_id', value: filters.carrier });
    if (filters?.service_type) lanePairFilters.push({ column: 'service_type_id', value: filters.service_type });
    if (filters?.container_type) lanePairFilters.push({ column: 'container_type_id', value: filters.container_type });
    if (filters?.origin) lanePairFilters.push({ column: 'origin_location_code', value: filters.origin });
    if (filters?.pol) lanePairFilters.push({ column: 'port_of_loading_code', value: filters.pol });
    if (filters?.pod) lanePairFilters.push({ column: 'port_of_discharge_code', value: filters.pod });
    if (filters?.destination) lanePairFilters.push({ column: 'delivery_location_code', value: filters.destination });

    if (lanePairFilters.length === 0) {
      laneMatchIdsCache = null;
      return null;
    }

    // TRZ-359: every matching lane pair, not the first 1,000 (see findRateCardIdsByLaneFilters).
    try {
      laneMatchIdsCache = (await findRateCardIdsByLaneFilters(client, lanePairFilters, 'rate-card-list:lane-filter')).ids;
    } catch (lanePairError) {
      console.error('Error fetching lane pairs:', lanePairError);
      throw lanePairError;
    }
    return laneMatchIdsCache;
  };

  // Execute a built query and narrow the rows to the lane-pair match set (if a
  // lane-pair filter is active). An empty match set short-circuits to no rows.
  const runQueryWithLaneFilter = async (q: any) => {
    const laneIds = await getLaneMatchIds();

    if (laneIds && laneIds.size === 0) {
      return [];
    }

    const { data, error } = await q;
    if (error) {
      throw error;
    }

    const rows = data || [];
    return laneIds
      ? rows.filter((r: { id: string }) => laneIds.has(r.id))
      : rows;
  };

  let query = client
    .from('rate_cards')
    .select(RATE_CARD_SELECT);

  // If vendor is viewing, show their rate cards (both vendor-created and LSP-assigned)
  if (isVendorViewing) {
    // Get vendor relationships where this user's vendor account is linked to this shipper
    const { data: vendorRelationships } = await client
      .from('vendor_relationships')
      .select('id, vendor_account_id')
      .eq('shipper_account_id', accountId)
      .eq('vendor_status', 'active');

    if (vendorRelationships && vendorRelationships.length > 0) {
      if (currentUserId) {
        // Get all accounts owned by this user (personal and LSP)
        const { data: userAccounts } = await client
          .from('accounts')
          .select('id')
          .eq('primary_owner_user_id', currentUserId);

        const userAccountIds = userAccounts?.map(acc => acc.id) || [];

        // Check which vendor relationship belongs to this user
        let vendorRelationshipId = null;
        let vendorAccountId = null;

        for (const vr of vendorRelationships) {
          if (userAccountIds.includes(vr.vendor_account_id)) {
            vendorRelationshipId = vr.id;
            vendorAccountId = vr.vendor_account_id;
            break;
          }
        }

        if (vendorRelationshipId) {
          // Show rate cards that are either:
          // 1. Created through vendor relationship (vendor_relationship_id matches) - includes drafts
          // 2. Assigned by their LSP account (vendor_account_id matches any of user's accounts) - excludes drafts
          //    Scoped to account_id = accountId to prevent cross-tenant leakage
          query = query.or(
            `vendor_relationship_id.eq.${filterUuid(vendorRelationshipId)},` +
            `and(account_id.eq.${filterUuid(accountId)},vendor_account_id.in.(${userAccountIds.join(',')}),approval_status.neq.draft)`
          );

          // Skip the shipper/LSP account filtering below since we've already set the vendor filter
          // Execute and return early for vendor viewing
          query = query.order('created_at', { ascending: false });
          const { data, error } = await query;

          if (error) {
            console.error('Error fetching rate cards for vendor:', error);
            return [];
          }

          return data || [];
        }
      }
    }
  }

  // If a customer is viewing the LSP account, only show rate cards
  // that are assigned to them (via rate_card_customer_assignments) and not in draft state.
  if (isCustomerViewing) {
    const userId = currentUserId;

    // Collect all accounts belonging to this customer user, EXCLUDING the LSP account.
    // 1. Personal account (implicit — no accounts_memberships row, linked via primary_owner_user_id)
    // 2. Any team/shipper accounts they're a member of (from accounts_memberships)
    const customerAccountIds = new Set<string>();

    // Always include the personal account (user_id === account_id for personal accounts)
    customerAccountIds.add(userId);

    // Also include any other team accounts they belong to (excluding this LSP)
    const { data: customerMemberships } = await client
      .from('accounts_memberships')
      .select('account_id')
      .eq('user_id', userId)
      .neq('account_id', accountId);

    customerMemberships?.forEach(m => customerAccountIds.add(m.account_id));

    if (customerAccountIds.size === 0) {
      return [];
    }

    const { data: assignedRateCards } = await client
      .from('rate_card_customer_assignments')
      .select('rate_card_id')
      .in('customer_account_id', [...customerAccountIds])
      .eq('is_active', true);

    const assignedIds = assignedRateCards?.map(a => a.rate_card_id) || [];

    if (assignedIds.length === 0) {
      return [];
    }

    // Only show assigned rate cards that:
    // 1. Belong to this LSP (account_id or vendor_account_id matches this LSP)
    // 2. Are NOT in draft state
    query = query
      .in('id', assignedIds)
      .or(`account_id.eq.${filterUuid(accountId)},vendor_account_id.eq.${filterUuid(accountId)}`)
      .neq('approval_status', 'draft');

    // Apply remaining filters and return early
    query = query.order('created_at', { ascending: false });

    if (filters?.approval_status) {
      query = query.eq('approval_status', filters.approval_status);
    }
    if (filters?.search) {
      query = query.ilike('rate_card_name', `%${filters.search}%`);
    }
    if (filters?.currency) {
      query = query.eq('base_currency', filters.currency);
    }

    const { data, error } = await query;
    if (error) {
      console.error('Error fetching rate cards for customer:', error);
      return [];
    }
    return data || [];
  }

  // Check if this is an LSP account, and (speculatively, in parallel) look up the
  // current user's personal account — only used in the shipper branch below, but
  // fetching it alongside account_type collapses two serial round trips into one.
  const [accountType, { data: personalAccount }] = await Promise.all([
    getCachedAccountType(accountId),
    client
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', currentUserId)
      .eq('is_personal_account', true)
      .single(),
  ]);

  if (accountType === 'lsp') {
    // Apply customer filter if provided
    if (filters?.customer && filters.customer !== 'all' && filters.customer !== '') {
      // When filtering by customer, only show rate cards for that customer where LSP is the vendor
      query = query
        .eq('vendor_account_id', accountId)
        .eq('account_id', filters.customer);
    } else {
      // For LSP accounts, show both:
      // 1. Template rate cards (account_id = LSP account)
      // 2. Assignment rate cards (vendor_account_id = LSP account)
      query = query.or(`account_id.eq.${filterUuid(accountId)},vendor_account_id.eq.${filterUuid(accountId)}`);
    }
  } else {
    // For shipper accounts, we need to show assigned rate cards
    // Query for rate cards that are either:
    // 1. Assigned to the shipper account
    // 2. Assigned to the user's personal account
    // 3. Created by vendors in this shipper account
    // 4. LSP-submitted cards pending approval for this account
    if (personalAccount) {
      // Get rate cards from assignments
      const { data: assignedRateCardIds } = await client
        .from('rate_card_customer_assignments')
        .select('rate_card_id')
        .or(`customer_account_id.eq.${filterUuid(accountId)},customer_account_id.eq.${personalAccount.id}`)
        .eq('is_active', true);

      const assignedIds = assignedRateCardIds?.map(a => a.rate_card_id) || [];

      if (assignedIds.length > 0) {
        // Show assigned rate cards OR vendor-created cards OR pending/approved LSP cards.
        // assignedIds can run into the hundreds/thousands for a large account, and
        // embedding them all in one `id.in.(...)` filter blows past PostgREST's URL
        // length limit — so instead we run one `.in('id', chunk)` query per chunk plus
        // one query for the other two conditions, all in parallel, and merge+dedupe
        // the results in JS rather than in a single request.
        const CHUNK_SIZE = 150;
        const idChunks: string[][] = [];
        for (let i = 0; i < assignedIds.length; i += CHUNK_SIZE) {
          idChunks.push(assignedIds.slice(i, i + CHUNK_SIZE));
        }

        const buildVariant = async (applyPredicate: (q: any) => any) => {
          let q = applyPredicate(
            client.from('rate_cards').select(RATE_CARD_SELECT),
          );
          q = q.order('created_at', { ascending: false });
          if (!isVendorViewing) {
            q = q.neq('approval_status', 'draft');
          }
          q = applyNonLaneFilters(q);
          return runQueryWithLaneFilter(q);
        };

        const variantResults = await Promise.all([
          ...idChunks.map((chunk) => buildVariant((q) => q.in('id', chunk))),
          buildVariant((q) =>
            q.or(
              `and(account_id.eq.${filterUuid(accountId)},vendor_relationship_id.not.is.null),` +
              `and(account_id.eq.${filterUuid(accountId)},vendor_account_id.not.is.null,approval_status.in.(pending_approval,approved))`
            ),
          ),
        ]);

        const merged = new Map<string, (typeof variantResults)[number][number]>();
        for (const rows of variantResults) {
          for (const row of rows) {
            merged.set((row as { id: string }).id, row);
          }
        }

        return [...merged.values()].sort(
          (a, b) =>
            new Date((b as { created_at: string }).created_at).getTime() -
            new Date((a as { created_at: string }).created_at).getTime(),
        );
      } else {
        // No assigned cards, show vendor-created cards and pending/approved LSP cards
        // Use .or() with compound conditions that include account_id check
        query = query.or(
          `and(account_id.eq.${filterUuid(accountId)},vendor_relationship_id.not.is.null),` +
          `and(account_id.eq.${filterUuid(accountId)},vendor_account_id.not.is.null,approval_status.in.(pending_approval,approved))`
        );
      }
    } else {
      // Fallback to showing vendor-created cards and pending/approved LSP cards
      // Use .or() with compound conditions that include account_id check
      query = query.or(
        `and(account_id.eq.${filterUuid(accountId)},vendor_relationship_id.not.is.null),` +
        `and(account_id.eq.${filterUuid(accountId)},vendor_account_id.not.is.null,approval_status.in.(pending_approval,approved))`
      );
    }

    // If not a vendor viewing, exclude draft cards
    if (!isVendorViewing) {
      query = query.neq('approval_status', 'draft');
    }
  }

  query = query.order('created_at', { ascending: false });

  query = applyNonLaneFilters(query);

  return runQueryWithLaneFilter(query);
}

// Get pending approvals for current user
export async function getPendingApprovals(
  userEmail: string,
  accountId?: string,
  // Pass this when the caller has already resolved 'rate_cards.approve' permission
  // for this account/user, to avoid a duplicate has_permission RPC + auth round trip.
  precomputedHasApprovePermission?: boolean,
) {
  const client = getSupabaseServerClient();

  // First check if the user has rate_cards.approve permission for this account
  let hasApprovePermission = false;
  if (accountId) {
    if (precomputedHasApprovePermission !== undefined) {
      hasApprovePermission = precomputedHasApprovePermission;
    } else {
      const { data: hasPermission } = await client
        .rpc('has_permission', {
          user_id: (await client.auth.getUser()).data.user?.id ?? '',
          account_id: accountId,
          permission_name: 'rate_cards.approve'
        });

      hasApprovePermission = !!hasPermission;
    }
  }

  // Use the pending_rate_card_approvals view which has proper joins for partner accounts
  let query = client
    .from('pending_rate_card_approvals')
    .select(`
      *,
      rate_card:rate_cards!inner(
        id,
        rate_card_name,
        effective_from,
        effective_to,
        base_currency,
        approval_status,
        account_id,
        vendor_account_id,
        vendor_name,
        partner_relationship_id,
        vendor_relationship:vendor_relationships(
          vendor_name,
          vendor_code,
          shipper_account:accounts!vendor_relationships_shipper_account_id_fkey(
            name,
            slug
          )
        ),
        partner_relationship:partner_relationships(
          id,
          partner_code,
          partner_user_id
        ),
        vendor_account:accounts!rate_cards_vendor_account_id_fkey(
          id,
          name,
          account_type
        )
      )
    `);

  // Filter out expired rate cards — only show those with valid or no end date
  const today = new Date().toISOString().split('T')[0];
  query = query.or(`effective_to.gte.${today},effective_to.is.null`, { referencedTable: 'rate_cards' });

  // Only live approvals: the card must still be awaiting a decision (a rejected or approved card keeps
  // its rows as history) and the token must not have expired (an expired one cannot be decided).
  query = query
    .in('rate_card.approval_status', ['submitted', 'under_review', 'pending_approval'])
    .gt('token_expires_at', new Date().toISOString());

  // If user has approve permission, show all pending approvals for the account
  // Otherwise, only show approvals assigned to them
  if (hasApprovePermission && accountId) {
    query = query.eq('account_id', accountId);
  } else {
    // Only show approvals assigned to this user
    // Case-insensitive, with the LIKE wildcards in the address made literal: a signed-in email can hold
    // an underscore or a percent sign, which would otherwise match other addresses. PostgREST turns an
    // asterisk in an ilike value into a percent sign without reading escapes, so an address that holds
    // one cannot be matched safely that way: it is matched exactly (case-sensitively) instead.
    query = userEmail.includes('*')
      ? query.eq('approver_email', userEmail)
      : query.ilike('approver_email', userEmail.replace(/[\\%_]/g, (c) => `\\${c}`));
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching pending approvals:', error);
    throw error;
  }

  // Which of these rows the signed-in user may decide in the app: only the approver the row names, by
  // user id (processRateCardApprovalByIdAction checks the same thing). A row that names the user by
  // email only, or another approver (a manager sees the whole account's list), cannot be decided here,
  // so the list shows the buttons for `can_decide_in_app` rows only. Only the flag reaches the browser,
  // never another approver's user id.
  const decidableIds = new Set<string>();
  if (data && data.length > 0) {
    const { data: { user: currentUser } } = await client.auth.getUser();
    if (currentUser?.id) {
      const { data: namedRows, error: namedError } = await client
        .from('rate_card_approvals')
        .select('id')
        .in('id', data.map(a => a.id!))
        .eq('approver_user_id', currentUser.id);

      if (namedError) {
        console.error('Error reading which pending approvals name the user:', namedError.message);
      }
      for (const row of namedRows ?? []) decidableIds.add(row.id);
    }
  }

  // Transform the data to include vendor_account_details if needed for backward compatibility
  const transformedData = data?.map(approval => {
    const vendorDetails = approval.vendor_account_details as any;
    return {
      ...approval,
      can_decide_in_app: !!approval.id && decidableIds.has(approval.id),
      rate_card: {
        ...approval.rate_card,
        // Add partner account info if it's a partner rate card
        partner_relationship: approval.rate_card?.partner_relationship ? {
          ...approval.rate_card.partner_relationship,
          partner_account: vendorDetails?.account_type === undefined && approval.rate_card_type === 'partner'
            ? {
                id: vendorDetails?.id,
                name: approval.vendor_name || vendorDetails?.name,
                email: vendorDetails?.email
              }
            : undefined
        } : undefined
      }
    };
  });

  return transformedData || [];
}

// Update rate card approvers action
// Enhanced version creation for templates with flexible assignment handling
const CreateTemplateVersionSchema = z.object({
  template_rate_card_id: z.string().uuid(),
  version_notes: z.string().optional(),
  update_strategy: z.enum(['all_assignments', 'selected_assignments', 'template_only']).default('template_only'),
  selected_assignment_ids: z.array(z.string().uuid()).optional(),
  preserve_custom_changes: z.boolean().default(true)
});

export const createTemplateVersionAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    try {
      // Check versioning requirements
      const versioningInfo = await checkTemplateVersioningNeeds(data.template_rate_card_id);

      if (!versioningInfo.isTemplate) {
        throw new Error('This action is only for template rate cards');
      }

      // Create new version of the template
      const { data: newVersion, error } = await client
        .rpc('create_rate_card_version', {
          p_rate_card_id: data.template_rate_card_id,
          p_reason: data.version_notes
        });

      if (error) throw error;

      const assignmentResults = [];

      // Handle assignment updates based on strategy
      if (data.update_strategy !== 'template_only' && versioningInfo.approvedAssignments.length > 0) {
        const assignmentsToUpdate = data.update_strategy === 'all_assignments'
          ? versioningInfo.approvedAssignments
          : versioningInfo.approvedAssignments.filter(a =>
              data.selected_assignment_ids?.includes(a.id)
            );

        for (const assignment of assignmentsToUpdate) {
          try {
            // Create version for each approved assignment
            const { data: assignmentVersion, error: assignmentError } = await client
              .rpc('create_rate_card_version', {
                p_rate_card_id: assignment.id,
                p_reason: `Updated from template: ${data.version_notes || 'Template changes applied'}`
              });

            if (assignmentError) {
              assignmentResults.push({
                assignmentId: assignment.id,
                customerName: assignment.customerName,
                success: false,
                error: assignmentError.message
              });
            } else {
              assignmentResults.push({
                assignmentId: assignment.id,
                customerName: assignment.customerName,
                newVersionId: assignmentVersion,
                success: true
              });
            }
          } catch (error: any) {
            assignmentResults.push({
              assignmentId: assignment.id,
              customerName: assignment.customerName,
              success: false,
              error: error.message
            });
          }
        }
      }

      // Revalidate the rate cards page
      revalidatePath('/[account]/rate-cards');

      // Extract the new rate card ID from the JSON response
      const newRateCardId = (newVersion as any)?.new_rate_card_id || (typeof newVersion === 'string' ? newVersion : null);

      if (!newRateCardId) {
        console.error('Failed to extract new rate card ID from response:', newVersion);
        throw new Error('Failed to get new rate card ID from version creation');
      }

      return {
        success: true,
        data: {
          newTemplateVersionId: newRateCardId,
          assignmentResults,
          updatedAssignments: assignmentResults.filter(r => r.success).length,
          failedAssignments: assignmentResults.filter(r => !r.success).length
        }
      };
    } catch (error) {
      console.error('Error creating template version:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create template version'
      };
    }
  },
  {
    auth: true,
    schema: CreateTemplateVersionSchema
  }
);

// Quick version creation for individual assignment changes
const CreateIndividualVersionSchema = z.object({
  rate_card_id: z.string().uuid(),
  version_notes: z.string().optional(),
  change_type: z.enum(['charge_update', 'lane_modification', 'general_update']).default('general_update')
});

export const createIndividualVersionAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    try {
      const { data: newVersion, error } = await client
        .rpc('create_rate_card_version', {
          p_rate_card_id: data.rate_card_id,
          p_reason: data.version_notes || `${data.change_type} - Individual change`
        });

      if (error) throw error;

      // Check if the function returned a valid result
      // The function returns: { new_rate_card_id, version_number, rate_card_id }
      if (!(newVersion as any)?.new_rate_card_id) {
        throw new Error('Failed to create version - no rate card ID returned');
      }

      // Revalidate the rate cards page
      revalidatePath('/[account]/rate-cards');

      return {
        success: true,
        data: {
          newVersionId: (newVersion as any).new_rate_card_id
        }
      };
    } catch (error) {
      console.error('Error creating individual version:', error);
      return {
        success: false,
        error: error instanceof Error ? error.message : 'Failed to create version'
      };
    }
  },
  {
    auth: true,
    schema: CreateIndividualVersionSchema
  }
);

export const updateRateCardApproversAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();

    try {
      // Get rate card details for email
      const { data: rateCard } = await client
        .from('rate_cards')
        .select(`
          id,
          rate_card_name,
          effective_from,
          effective_to,
          account_id,
          vendor_account_id,
          vendor_relationship_id,
          vendor_name,
          vendor_relationship:vendor_relationship_id (
            vendor_name,
            vendor_account:vendor_account_id (
              id,
              name,
              email
            ),
            shipper_account:shipper_account_id (
              id,
              name,
              slug
            )
          )
        `)
        .eq('id', data.rate_card_id)
        .single();

      if (!rateCard) {
        throw new Error('Rate card not found');
      }

      // For LSP-assigned rate cards, create pseudo vendor_relationship
      if (!rateCard.vendor_relationship && rateCard.vendor_account_id) {
        const { data: vendorAccount } = await client
          .from('accounts')
          .select('id, name, email')
          .eq('id', rateCard.vendor_account_id!)
          .single();

        const { data: shipperAccount } = await client
          .from('accounts')
          .select('id, name, slug')
          .eq('id', rateCard.account_id!)
          .single();

        (rateCard as any).vendor_relationship = {
          vendor_name: rateCard.vendor_name || vendorAccount?.name || 'Unknown Vendor',
          vendor_account: vendorAccount || { id: rateCard.vendor_account_id!, name: 'Unknown', email: '' },
          shipper_account: shipperAccount || { id: rateCard.account_id!, name: 'Unknown', slug: '' }
        };
      }

      if (!rateCard.vendor_relationship) {
        throw new Error('Unable to determine vendor information for rate card');
      }

      const { data: result, error } = await client
        .rpc('update_rate_card_approvers', {
          p_rate_card_id: data.rate_card_id,
          p_approvers: data.approvers
        });

      if (error) {
        console.error('Error updating approvers:', error);
        return {
          success: false,
          error: error.message
        };
      }

      if (!result || !(result as any).success) {
        return {
          success: false,
          error: (result as any)?.message || 'Failed to update approvers'
        };
      }

      // Send emails to new external approvers
      const emailService = new RateCardApprovalEmailService(client);
      const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
      const expiresAt = new Date();
      expiresAt.setDate(expiresAt.getDate() + 7); // 7 days expiry

      // Determine customer account name
      const customerAccountName = (rateCard.vendor_relationship as any)?.shipper_account?.name || 'Unknown Account';

      for (const approver of data.approvers) {
        // Check if approver is a team member by looking up their user account
        const { data: userAccount } = await client
          .from('accounts')
          .select('id, primary_owner_user_id')
          .eq('email', approver.email)
          .eq('is_personal_account', true)
          .single();

        let isTeamMember = false;
        if (userAccount) {
          // Check if this user is a member of the shipper account
          const { data: membership } = await client
            .from('accounts_memberships')
            .select('user_id')
            .eq('account_id', rateCard.account_id!)
            .eq('user_id', userAccount.primary_owner_user_id)
            .single();

          isTeamMember = !!membership;
        }

        // Only send emails to external approvers (non-team members)
        if (!isTeamMember) {
          // Get the live approval's token. The token column is not readable with a signed-in
          // session (see 20261127140000_restrict_rate_card_approvals_writes.sql), so it is read
          // with the admin client. This runs only after the database function above (which checks
          // the caller may do this) has succeeded. A resubmitted card keeps its decided rows, so
          // the same email can have several rows: only the live pending one is used.
          const approvalToken = await getLiveApprovalToken(data.rate_card_id, approver.email);

          if (approvalToken) {
            const magicLink = `${baseUrl}/approve/rate-card?token=${approvalToken}`;

            await emailService.sendApprovalRequestEmail({
              approverEmail: approver.email,
              approverName: approver.name,
              rateCardName: rateCard.rate_card_name ?? '',
              vendorName: (rateCard.vendor_relationship as any)?.vendor_name ?? '',
              effectiveDates: rateCard.effective_from && rateCard.effective_to ? {
                from: rateCard.effective_from,
                to: rateCard.effective_to
              } : undefined,
              magicLink,
              expiresAt: expiresAt.toISOString(),
              requesterName: (user.user_metadata?.name as string) || user.email || 'Unknown',
              requesterEmail: user.email || 'unknown@example.com',
              accountName: customerAccountName,
            });
          }
        }
      }

      // Revalidate the rate cards pages
      revalidatePath('/[account]/rate-cards');

      return {
        success: true,
        data: result
      };
    } catch (error) {
      console.error('Error in updateRateCardApproversAction:', error);
      return {
        success: false,
        error: 'An unexpected error occurred while updating approvers'
      };
    }
  },
  {
    auth: true,
    schema: UpdateRateCardApproversSchema,
  }
);

// Fetch potential approvers for a rate card's customer account
// Uses admin client to bypass RLS so LSP users can see customer team members
export async function getApproversForRateCard(rateCardId: string): Promise<{
  members: Array<{ id: string; email: string; name: string; picture_url?: string }>;
  customerName: string;
  rateCardName: string;
}> {
  const client = getSupabaseServerClient();
  const { getSupabaseServerAdminClient } = await import('@kit/supabase/server-admin-client');
  const adminClient = getSupabaseServerAdminClient();

  // Verify current user is authenticated
  const { data: { user } } = await client.auth.getUser();
  if (!user) {
    return { members: [], customerName: '', rateCardName: '' };
  }

  // Get rate card details
  const { data: rateCard } = await client
    .from('rate_cards')
    .select('id, rate_card_name, rate_card_id, account_id, vendor_account_id')
    .eq('id', rateCardId)
    .single();

  if (!rateCard) {
    return { members: [], customerName: '', rateCardName: '' };
  }

  // The customer is the account_id (the account that owns the rate card)
  const customerAccountId = rateCard.account_id!;

  // Get customer account details using admin client (bypass RLS)
  const { data: customerAccount } = await adminClient
    .from('accounts')
    .select('id, name, slug, is_personal_account, email')
    .eq('id', customerAccountId)
    .single();

  if (!customerAccount) {
    return { members: [], customerName: '', rateCardName: rateCard.rate_card_name || rateCard.rate_card_id };
  }

  const rateCardName = rateCard.rate_card_name || rateCard.rate_card_id;
  const customerName = customerAccount.name || 'Customer';

  // For personal accounts, return the account owner
  if (customerAccount.is_personal_account || !customerAccount.slug) {
    const members: Array<{ id: string; email: string; name: string; picture_url?: string }> = [];

    if (customerAccount.email) {
      members.push({
        id: customerAccountId,
        email: customerAccount.email,
        name: customerAccount.name || 'Account Owner',
      });
    } else {
      // Check customer_relationships for contact info
      const { data: rel } = await adminClient
        .from('customer_relationships')
        .select('primary_contact_email, primary_contact_name')
        .eq('customer_account_id', customerAccountId)
        .maybeSingle();

      if (rel?.primary_contact_email) {
        members.push({
          id: customerAccountId,
          email: rel.primary_contact_email,
          name: rel.primary_contact_name || customerAccount.name || 'Customer Contact',
        });
      }
    }

    return { members, customerName, rateCardName };
  }

  // For team accounts, get all members using admin client (bypass RLS)
  const { data: memberships } = await adminClient
    .from('accounts_memberships')
    .select('user_id, account_role')
    .eq('account_id', customerAccountId);

  if (!memberships || memberships.length === 0) {
    return { members: [], customerName, rateCardName };
  }

  // Get personal accounts for each member to get their name/email
  const userIds = memberships.map(m => m.user_id);
  const { data: personalAccounts } = await adminClient
    .from('accounts')
    .select('id, email, name, picture_url, primary_owner_user_id')
    .eq('is_personal_account', true)
    .in('primary_owner_user_id', userIds);

  if (!personalAccounts) {
    return { members: [], customerName, rateCardName };
  }

  // Filter out the current user and vendors, map to result format
  const members = personalAccounts
    .filter(account => {
      // Don't exclude current user - they may need to approve their own assigned rate cards
      const membership = memberships.find(m => m.user_id === account.primary_owner_user_id);
      return membership && membership.account_role !== 'vendor';
    })
    .map(account => ({
      id: account.primary_owner_user_id!,
      email: account.email || '',
      name: account.name || account.email?.split('@')[0] || 'Unknown',
      picture_url: account.picture_url || undefined,
    }))
    .filter(m => m.email); // Only include members with emails

  return { members, customerName, rateCardName };
}
