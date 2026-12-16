'use server';

import 'server-only';

import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getLogger } from '@kit/shared/logger';

import { PERMISSIONS } from '~/lib/permissions';

import { sendVendorInvitationEmail } from './send-vendor-invitation-email-simple';

const InviteVendorSchema = z.object({
  shipper_account_id: z.string().uuid(),
  vendor_email: z.string().email(),
  vendor_name: z.string().min(2),
  invitation_message: z.string().optional(),
});

/**
 * Invite a vendor to join the shipper's team with 'vendor' role.
 * Creates both:
 * 1. A vendor invitation record for tracking the vendor relationship
 * 2. A team member invitation so they can join the team
 */
export const inviteVendorAction = enhanceAction(
  async (data, authUser) => {
    const client = getSupabaseServerClient();

    // THE GATE. This is the authorisation change, and it is the check the customers equivalent
    // inviteCustomerAction has always had. Sending an invitation writes a row into `invitations`,
    // and `invitations` has NO INSERT RLS POLICY: supabase/schemas/07-invitations.sql says so in
    // as many words, and gives the reason, which is that the server action is expected to enforce
    // the permission and the role hierarchy itself. This action did not. The write below runs on
    // the admin client, so there was no gate in the action, none in RLS, and no SECURITY DEFINER
    // function in the path either.
    // WHY A PAYLOAD ACCOUNT ID IS THE RIGHT SUBJECT HERE, given ADR-019 section 4 rule 1.
    // has_permission is evaluated for the pair (caller, account) on the SESSION client, so a
    // caller-supplied account id is validated by the check rather than trusted by it: you cannot
    // name an account you hold no permission on. The slug shape would still be better, because it
    // would make the route and the write agree by construction, but changing the signature means
    // changing every caller and is not this commit.
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: authUser.id,
      account_id: data.shipper_account_id,
      permission_name: PERMISSIONS.invitesManage,
    });

    if (!hasPermission) {
      return {
        success: false,
        error: 'You do not have permission to invite vendors for this account',
      };
    }

    // RLS BYPASS, and why. An invitation crosses the tenant boundary by design: the invitee is not
    // a member of this account yet, so the caller's session client cannot read the auth user list,
    // write `invitations`, or insert a `notifications` row into the invitee's account. Those are
    // the only things this client is used for below (auth.admin.listUsers, accounts_memberships
    // and accounts reads for the relationship pre-checks, invitations, notifications).
    // SAFE ONLY BECAUSE has_permission(PERMISSIONS.invitesManage) is checked above, on the session
    // client, against data.shipper_account_id. `invitations` has NO INSERT RLS POLICY at all (see
    // supabase/schemas/07-invitations.sql, which says the server action must enforce the check),
    // so that TypeScript check is the ONLY gate on the write below. Move it below this line and
    // the action becomes an ungated cross-tenant write.
    const adminClient = getSupabaseServerAdminClient();
    const logger = await getLogger();

    const ctx = {
      name: 'vendor.invite',
      shipperAccountId: data.shipper_account_id,
      vendorEmail: data.vendor_email,
    };

    try {
      // Check subscription status first
      const { data: subscriptionStatus } = await client
        .rpc('check_subscription_access', {
          target_account_id: data.shipper_account_id
        })
        .single();

      if (!subscriptionStatus?.has_access) {
        return {
          success: false,
          error: subscriptionStatus?.message || 'You need an active subscription to invite vendors',
        };
      }

      // Check if invitation already exists
      const { data: existingInvitation } = await client
        .from('vendor_invitations')
        .select('id')
        .eq('shipper_account_id', data.shipper_account_id)
        .eq('vendor_email', data.vendor_email)
        .eq('status', 'pending')
        .single();

      if (existingInvitation) {
        return {
          success: false,
          error: 'An invitation has already been sent to this email address',
        };
      }

      // Get shipper account details (needed for cross-invitation check and later for slug)
      const { data: shipperAccount } = await client
        .from('accounts')
        .select('email, slug, name')
        .eq('id', data.shipper_account_id)
        .single();

      if (!shipperAccount) {
        return {
          success: false,
          error: 'Shipper account not found',
        };
      }

      // Check for cross-invitation: Has the vendor (LSP) already invited this shipper as a customer?
      if (shipperAccount.email) {
        // Check if there's an LSP account with the vendor_email that has sent a customer invitation to this shipper
        const { data: crossInvitation } = await client
          .from('customer_invitations')
          .select(`
            id,
            lsp_account:lsp_account_id (email)
          `)
          .eq('customer_email', shipperAccount.email)
          .eq('status', 'pending')
          .single();

        if (crossInvitation?.lsp_account &&
            (crossInvitation.lsp_account as unknown as { email: string }).email === data.vendor_email) {
          return {
            success: false,
            error: 'This party has already sent you a customer invitation. Please respond to that invitation first.',
          };
        }
      }

      // Check for existing relationships by finding LSP team accounts the invited user belongs to
      // The invited email could be a user who is a member of LSP team accounts

      // Find user by email
      const { data: userData } = await adminClient.auth.admin.listUsers();
      const invitedUser = userData?.users?.find(u => u.email === data.vendor_email);

      if (invitedUser) {
        // Get all team accounts this user is a member of
        const { data: memberships } = await adminClient
          .from('accounts_memberships')
          .select(`
            account:account_id (
              id,
              account_type
            )
          `)
          .eq('user_id', invitedUser.id);

        // Check if invited user OWNS a shipper account (not just a vendor member of one)
        // An LSP user who is a vendor on a shipper team will have a membership
        // on that shipper account — we must not block that.
        const ownedShipperAccounts = memberships?.filter(m => {
          const account = m.account as { id: string; account_type: string };
          return account?.account_type === 'shipper';
        }) ?? [];

        // Check if any of those shipper accounts are actually owned by the invited user
        if (ownedShipperAccounts.length > 0) {
          const shipperAccountIds = ownedShipperAccounts.map(m => (m.account as { id: string }).id);

          const { data: ownedAccounts } = await adminClient
            .from('accounts')
            .select('id')
            .in('id', shipperAccountIds)
            .eq('primary_owner_user_id', invitedUser.id);

          if (ownedAccounts && ownedAccounts.length > 0) {
            return {
              success: false,
              error: 'The invited party is a Shipper account. Shipper-to-Shipper relationships should be created as Partners, not Vendors. Please use the Partners section to invite this party.',
            };
          }
        }

        // Filter to only LSP accounts
        const lspAccountIds = memberships
          ?.filter(m => (m.account as { account_type: string })?.account_type === 'lsp')
          ?.map(m => (m.account as { id: string }).id) ?? [];

        for (const lspAccountId of lspAccountIds) {
          // Check if this LSP is already a vendor for the shipper
          const { data: existingVendorRelationship } = await client
            .from('vendor_relationships')
            .select('id')
            .eq('shipper_account_id', data.shipper_account_id)
            .eq('vendor_account_id', lspAccountId)
            .single();

          if (existingVendorRelationship) {
            return {
              success: false,
              error: 'This LSP is already connected as your vendor.',
            };
          }

          // Check reverse relationship: Is the shipper already a customer of this LSP?
          const { data: existingCustomerRelationship } = await client
            .from('customer_relationships')
            .select('id')
            .eq('lsp_account_id', lspAccountId)
            .eq('customer_account_id', data.shipper_account_id)
            .single();

          if (existingCustomerRelationship) {
            return {
              success: false,
              error: 'You are already connected as a customer of this LSP.',
            };
          }
        }
      }

      // Create the vendor invitation record
      const { data: vendorInvitation, error: vendorError } = await client
        .from('vendor_invitations')
        .insert({
          shipper_account_id: data.shipper_account_id,
          vendor_email: data.vendor_email,
          vendor_name: data.vendor_name,
          invitation_message: data.invitation_message,
        })
        .select()
        .single();

      if (vendorError) {
        console.error('Error creating vendor invitation:', vendorError);
        return {
          success: false,
          error: 'Failed to create vendor invitation',
        };
      }

      // Get the current user who is inviting
      const { data: { user } } = await client.auth.getUser();
      if (!user) {
        return {
          success: false,
          error: 'Not authenticated',
        };
      }

      // Create team invitation directly in the database using admin client
      // (invitations table has no INSERT RLS policy — inserts must use admin client)
      const inviteToken = crypto.randomUUID();
      const { error: inviteError } = await adminClient
        .from('invitations')
        .insert({
          email: data.vendor_email,
          account_id: data.shipper_account_id,
          invited_by: user.id,
          role: 'vendor', // Use vendor role for limited permissions
          invite_token: inviteToken,
          expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(), // 7 days
        });

      if (inviteError) {
        // Rollback vendor invitation
        await client
          .from('vendor_invitations')
          .delete()
          .eq('id', vendorInvitation.id);

        console.error('Error creating team invitation:', inviteError);
        return {
          success: false,
          error: 'Failed to send team invitation',
        };
      }

      // Send the vendor invitation email with the team invite token
      await sendVendorInvitationEmail({
        invitation: {
          id: vendorInvitation.id,
          vendor_email: vendorInvitation.vendor_email,
          vendor_name: vendorInvitation.vendor_name || '',
          invitation_message: vendorInvitation.invitation_message,
        },
        shipper: {
          name: shipperAccount.name,
          email: shipperAccount.email || undefined,
        },
        inviteToken: inviteToken,
      });

      // Check if the invited email belongs to an existing LSP account
      // If so, send them an in-app notification about the received invitation
      try {
        const { data: existingAccounts } = await adminClient
          .from('accounts')
          .select('id, name, account_type')
          .eq('email', data.vendor_email)
          .eq('account_type', 'lsp');

        if (existingAccounts && existingAccounts.length > 0) {
          // Send notification to each matching LSP account
          const notifications = existingAccounts.map((account) => ({
            account_id: account.id,
            type: 'info' as const,
            body: `${shipperAccount.name} has invited you to become their vendor`,
            link: `/home/${account.id}/customers`,
          }));

          await adminClient.from('notifications').insert(notifications);
          logger.info(
            { ...ctx, notifiedAccounts: existingAccounts.length },
            'Sent notifications to existing LSP accounts'
          );
        }
      } catch (notifyError) {
        // Log but don't fail if notification fails
        logger.warn({ ...ctx, error: notifyError }, 'Failed to send notification to existing accounts');
      }

      logger.info(ctx, 'Vendor invitation created successfully');

      // Not the row: it carries invitation_token, which is a credential.
      return {
        success: true,
        data: {
          id: vendorInvitation.id,
          vendor_email: vendorInvitation.vendor_email,
          vendor_name: vendorInvitation.vendor_name,
          status: vendorInvitation.status,
          expires_at: vendorInvitation.expires_at,
        },
      };
    } catch (error) {
      console.error('Error in vendor invitation:', error);
      return {
        success: false,
        error: 'An unexpected error occurred',
      };
    }
  },
  {
    auth: true,
    schema: InviteVendorSchema,
  }
);

const UpdateVendorStatusSchema = z.object({
  vendor_id: z.string().uuid(),
  status: z.enum(['active', 'inactive', 'suspended']),
});

export const updateVendorStatusAction = enhanceAction(
  async (data) => {
    // NO has_permission CHECK HERE, DELIBERATELY, and this is what gates it instead: the update
    // runs on the SESSION client against `vendor_relationships`, where two RLS policies decide
    // (20261127190500_vendor_relationships_read_by_own_staff.sql, TRZ-563):
    //   - `vendor_relationships_shipper_update` (USING and WITH CHECK) restricts every row to
    //     shipper_account_id IN (SELECT account_id FROM accounts_memberships WHERE user_id =
    //     auth.uid()), the expression 20250108121001 gave `vendor_relationships_shipper_all`;
    //   - `vendor_relationships_select` decides which rows the UPDATE can find: the shipper's own
    //     staff and the vendor's own, never a guest seat on the shipper.
    // A row the caller cannot read is invisible to the UPDATE, so data.vendor_id cannot be used to
    // reach another account. dom182's restrictive guest_vendor policies apply on top.
    // OPEN QUESTION, recorded rather than changed: the update policy is MEMBERSHIP, so any staff seat
    // on the shipper account can suspend a vendor, where sending an invitation requires invites.manage.
    // Whether that is intended is a product decision, not something to tighten in a pattern commit.
    const client = getSupabaseServerClient();

    const { error } = await client
      .from('vendor_relationships')
      .update({
        vendor_status: data.status,
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.vendor_id);

    if (error) {
      console.error('Error updating vendor status:', error);
      return {
        success: false,
        error: 'Failed to update vendor status',
      };
    }

    return {
      success: true,
    };
  },
  {
    auth: true,
    schema: UpdateVendorStatusSchema,
  }
);

const CancelInvitationSchema = z.object({
  invitation_id: z.string().uuid(),
  shipper_account_id: z.string().uuid().optional(),
});

export const cancelInvitationAction = enhanceAction(
  async (data) => {
    // NO has_permission CHECK HERE, DELIBERATELY, and this is what gates it instead: both writes
    // run on the SESSION client, so RLS applies to each.
    //   1 the `vendor_invitations` status update is gated by `vendor_invitations_shipper_update`,
    //     which requires has_permission(invites.manage) on shipper_account_id
    //     (20260823200030_dom138_vendor_invitations_write_gate.sql). It used to be membership only
    //     (`vendor_invitations_shipper_all`, FOR ALL);
    //   2 the `invitations` delete is gated by policy `invitations_delete`, which requires
    //     has_role_on_account AND has_permission(invites.manage), supabase/schemas/07-invitations.sql.
    // BOTH ARE FILTERS, NOT RAISES: a caller who holds no invites.manage updates ZERO rows and gets
    // no error. Step 1 therefore reads back the rows it updated and refuses on none, so such a
    // caller is told it failed and step 2 is never reached (which also closes the old partial
    // failure, where the team invitation row survived with a usable invite token).
    const client = getSupabaseServerClient();

    // Get the vendor invitation to find the email
    const { data: vendorInvitation } = await client
      .from('vendor_invitations')
      .select('vendor_email, shipper_account_id')
      .eq('id', data.invitation_id)
      .single();

    // Update the vendor invitation status to cancelled, and read back the rows that changed
    const { data: cancelledRows, error } = await client
      .from('vendor_invitations')
      .update({
        status: 'cancelled',
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.invitation_id)
      .select('id');

    if (error) {
      console.error('Error cancelling invitation:', error);
      return {
        success: false,
        error: 'Failed to cancel invitation',
      };
    }

    if (!cancelledRows || cancelledRows.length === 0) {
      return {
        success: false,
        error:
          'You do not have permission to cancel this invitation, or it no longer exists',
      };
    }

    // Also delete any pending team invitations for this vendor
    if (vendorInvitation) {
      await client
        .from('invitations')
        .delete()
        .eq('email', vendorInvitation.vendor_email)
        .eq('account_id', vendorInvitation.shipper_account_id);
    }

    return {
      success: true,
    };
  },
  {
    auth: true,
    schema: CancelInvitationSchema,
  }
);

const ResendInvitationSchema = z.object({
  invitation_id: z.string().uuid(),
  shipper_account_id: z.string().uuid().optional(),
});

export const resendInvitationAction = enhanceAction(
  async (data, authUser) => {
    const client = getSupabaseServerClient();

    // Get the invitation
    const { data: vendorInvitation, error: fetchError } = await client
      .from('vendor_invitations')
      .select('*')
      .eq('id', data.invitation_id)
      .single();

    if (fetchError || !vendorInvitation) {
      return {
        success: false,
        error: 'Invitation not found',
      };
    }

    // THE GATE, and why this read above it is NOT one. Resending creates a fresh `invitations` row
    // on the admin client, which bypasses RLS, and `invitations` has no INSERT policy to fall back
    // on. The SELECT above looks like a gate and is not: RLS policy vendor_invitations_token_view
    // is USING (invitation_token IS NOT NULL) on a column declared NOT NULL
    // (20250108121001_vendor_management_system.sql lines 135 and 187), so it is true for every row
    // and every authenticated caller. Before this check, any authenticated user who knew an
    // invitation id could cause an invitation and an email to be issued on an account they have
    // nothing to do with.
    // THE SUBJECT IS THE ROW'S ACCOUNT, NEVER THE PAYLOAD'S. data.shipper_account_id is an
    // optional key on ResendInvitationSchema, so unlike an unknown key it is NOT stripped by zod
    // and does arrive in the body. It is deliberately not read: checking the permission against a
    // caller-supplied account would let a caller who holds invites.manage on their OWN account
    // resend an invitation belonging to somebody else's. The test pins this.
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: authUser.id,
      account_id: vendorInvitation.shipper_account_id,
      permission_name: PERMISSIONS.invitesManage,
    });

    if (!hasPermission) {
      return {
        success: false,
        error: 'You do not have permission to manage invitations for this account',
      };
    }

    // Get the current user
    const { data: { user } } = await client.auth.getUser();
    if (!user) {
      return {
        success: false,
        error: 'Not authenticated',
      };
    }

    // First, delete any existing team invitation for this email/account
    await client
      .from('invitations')
      .delete()
      .eq('email', vendorInvitation.vendor_email)
      .eq('account_id', vendorInvitation.shipper_account_id);

    // Create a new team invitation using admin client
    // (invitations table has no INSERT RLS policy — inserts must use admin client)
    const adminClient = getSupabaseServerAdminClient();
    const inviteToken = crypto.randomUUID();
    const { error: inviteError } = await adminClient
      .from('invitations')
      .insert({
        email: vendorInvitation.vendor_email,
        account_id: vendorInvitation.shipper_account_id,
        invited_by: user.id,
        role: 'vendor', // Use vendor role for resent invitations too
        invite_token: inviteToken,
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
      });

    if (inviteError) {
      console.error('Error resending invitation:', inviteError);
      return {
        success: false,
        error: 'Failed to resend invitation',
      };
    }

    // Update the vendor invitation with new details. RLS filters rather than raises, so the rows
    // that changed are read back: none means the update did not happen.
    const { data: resentRows, error: resendUpdateError } = await client
      .from('vendor_invitations')
      .update({
        expires_at: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.invitation_id)
      .select('id');

    if (resendUpdateError || !resentRows || resentRows.length === 0) {
      console.error('Error updating vendor invitation on resend:', resendUpdateError);
      return {
        success: false,
        error: 'Failed to resend invitation',
      };
    }

    // Get shipper account details for the email
    const { data: shipperAccount } = await client
      .from('accounts')
      .select('name, email')
      .eq('id', vendorInvitation.shipper_account_id)
      .single();

    // Resend invitation email with the new team invite token
    await sendVendorInvitationEmail({
      invitation: {
        id: vendorInvitation.id,
        vendor_email: vendorInvitation.vendor_email,
        vendor_name: vendorInvitation.vendor_name || '',
        invitation_message: vendorInvitation.invitation_message,
      },
      shipper: {
        name: shipperAccount?.name || 'A shipper',
        email: shipperAccount?.email || undefined,
      },
      inviteToken: inviteToken,
    });

    return {
      success: true,
    };
  },
  {
    auth: true,
    schema: ResendInvitationSchema,
  }
);
