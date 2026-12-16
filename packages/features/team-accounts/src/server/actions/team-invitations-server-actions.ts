'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import type { SupabaseClient } from '@supabase/supabase-js';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { JWTUserData } from '@kit/supabase/types';

import { AcceptInvitationSchema } from '../../schema/accept-invitation.schema';
import { DeleteInvitationSchema } from '../../schema/delete-invitation.schema';
import { InviteMembersSchema } from '../../schema/invite-members.schema';
import { RenewInvitationSchema } from '../../schema/renew-invitation.schema';
import { ResendInvitationSchema } from '../../schema/resend-invitation.schema';
import { UpdateInvitationSchema } from '../../schema/update-invitation.schema';
import { createInvitationContextBuilder } from '../policies/invitation-context-builder';
import { createInvitationsPolicyEvaluator } from '../policies/invitation-policies';
import { createAccountInvitationsService } from '../services/account-invitations.service';
import { createAccountPerSeatBillingService } from '../services/account-per-seat-billing.service';

/**
 * @name createInvitationsAction
 * @description Creates invitations for inviting members.
 */
export const createInvitationsAction = enhanceAction(
  async (params, user) => {
    const logger = await getLogger();

    logger.info(
      { params, userId: user.id },
      'User requested to send invitations',
    );

    const client = getSupabaseServerClient();

    // Get account ID from slug (needed for permission checks and policies)
    const { data: account, error: accountError } = await client
      .from('accounts')
      .select('id')
      .eq('slug', params.accountSlug)
      .single();

    if (accountError || !account) {
      logger.error(
        { accountSlug: params.accountSlug, error: accountError },
        'Account not found',
      );

      return {
        success: false,
        reasons: ['Account not found'],
      };
    }

    // Check invitation permissions (replaces RLS policy checks)
    const permissionsResult = await checkInvitationPermissions(
      account.id,
      user.id,
      params.invitations.map((invitation) => invitation.role),
    );

    if (!permissionsResult.allowed) {
      logger.info(
        { reason: permissionsResult.reason, userId: user.id },
        'Invitations blocked by permission check',
      );

      return {
        success: false,
        reasons: permissionsResult.reason ? [permissionsResult.reason] : [],
      };
    }

    // Evaluate custom invitation policies
    const policiesResult = await evaluateInvitationsPolicies(
      params,
      user,
      account.id,
    );

    // If the invitations are not allowed, throw an error
    if (!policiesResult.allowed) {
      logger.info(
        { reasons: policiesResult?.reasons, userId: user.id },
        'Invitations blocked by policies',
      );

      return {
        success: false,
        reasons: policiesResult?.reasons,
      };
    }

    // invitations are allowed, so continue with the action
    // Use admin client since we've already validated permissions
    const adminClient = getSupabaseServerAdminClient();
    const service = createAccountInvitationsService(adminClient);

    try {
      await service.sendInvitations({
        ...params,
        invitedBy: user.id,
      });

      revalidateMemberPage();

      return {
        success: true,
      };
    } catch {
      return {
        success: false,
      };
    }
  },
  {
    schema: InviteMembersSchema.and(
      z.object({
        accountSlug: z.string().min(1),
      }),
    ),
  },
);

/**
 * @name deleteInvitationAction
 * @description Deletes an invitation specified by the invitation ID.
 */
export const deleteInvitationAction = enhanceAction(
  async (data) => {
    const client = getSupabaseServerClient();
    const service = createAccountInvitationsService(client);

    // Delete the invitation
    await service.deleteInvitation(data);

    revalidateMemberPage();

    return {
      success: true,
    };
  },
  {
    schema: DeleteInvitationSchema,
  },
);

/**
 * @name updateInvitationAction
 * @description Updates an invitation.
 */
export const updateInvitationAction = enhanceAction(
  async (invitation, user) => {
    const client = getSupabaseServerClient();
    const accountId = await getInvitationAccountId(
      client,
      invitation.invitationId,
    );

    // The same rule as creating one: invites.manage, and no role above your own.
    // invitations_update enforces it in the database too (dom135).
    const permissionsResult = await checkInvitationPermissions(
      accountId,
      user.id,
      [invitation.role],
    );

    if (!permissionsResult.allowed) {
      throw new Error(
        permissionsResult.reason ?? 'You cannot change this invitation',
      );
    }

    const service = createAccountInvitationsService(client);

    await service.updateInvitation(invitation);

    revalidateMemberPage();

    return {
      success: true,
    };
  },
  {
    schema: UpdateInvitationSchema,
  },
);

/**
 * @name acceptInvitationAction
 * @description Accepts an invitation to join a team.
 */
export const acceptInvitationAction = enhanceAction(
  async (data: FormData, user) => {
    const client = getSupabaseServerClient();

    const { inviteToken, nextPath } = AcceptInvitationSchema.parse(
      Object.fromEntries(data),
    );

    // create the services
    const perSeatBillingService = createAccountPerSeatBillingService(client);
    const service = createAccountInvitationsService(client);

    // use admin client to accept invitation
    const adminClient = getSupabaseServerAdminClient();

    // Accept the invitation
    const accountId = await service.acceptInvitationToTeam(adminClient, {
      inviteToken,
      userId: user.id,
      userEmail: user.email,
    });

    // If the account ID is not present, throw an error
    if (!accountId) {
      throw new Error('Failed to accept invitation');
    }

    // Increase the seats for the account
    await perSeatBillingService.increaseSeats(accountId);

    return redirect(nextPath);
  },
  {},
);

/**
 * @name renewInvitationAction
 * @description Renews an invitation.
 */
export const renewInvitationAction = enhanceAction(
  async (params) => {
    const client = getSupabaseServerClient();
    const { invitationId } = RenewInvitationSchema.parse(params);

    const service = createAccountInvitationsService(client);

    // Renew the invitation
    await service.renewInvitation(invitationId);

    revalidateMemberPage();

    return {
      success: true,
    };
  },
  {
    schema: RenewInvitationSchema,
  },
);

/**
 * @name resendInvitationAction
 * @description Resends an invitation email.
 */
export const resendInvitationAction = enhanceAction(
  async (params, user) => {
    const client = getSupabaseServerClient();
    const { invitationId } = ResendInvitationSchema.parse(params);
    const accountId = await getInvitationAccountId(client, invitationId);

    // Seeing an invitation is not enough to send it again: that needs invites.manage.
    const { data: canInvite, error: permissionError } = await client.rpc(
      'has_permission',
      {
        user_id: user.id,
        account_id: accountId,
        permission_name: PERMISSION_INVITES_MANAGE,
      },
    );

    if (permissionError || !canInvite) {
      throw new Error('You do not have permission to resend this invitation');
    }

    const adminClient = getSupabaseServerAdminClient();

    const service = createAccountInvitationsService(client);

    // Resend the invitation email
    await service.resendInvitation(adminClient, invitationId);

    return {
      success: true,
    };
  },
  {
    schema: ResendInvitationSchema,
  },
);

const PERMISSION_INVITES_MANAGE: Database['public']['Enums']['app_permissions'] =
  'invites.manage';

/**
 * @name getInvitationAccountId
 * @description The account an invitation belongs to, read as the caller, so an
 * invitation the caller cannot see is reported as not found.
 */
async function getInvitationAccountId(
  client: SupabaseClient<Database>,
  invitationId: number,
) {
  const { data, error } = await client
    .from('invitations')
    .select('account_id')
    .eq('id', invitationId)
    .single();

  if (error || !data) {
    throw new Error('Invitation not found or you do not have access');
  }

  return data.account_id;
}

function revalidateMemberPage() {
  revalidatePath('/home/[account]/members', 'page');
}

/**
 * @name evaluateInvitationsPolicies
 * @description Evaluates invitation policies with performance optimization.
 * @param params - The invitations to evaluate (emails and roles).
 * @param user - The user performing the invitation.
 * @param accountId - The account ID (already fetched to avoid duplicate queries).
 */
async function evaluateInvitationsPolicies(
  params: z.infer<typeof InviteMembersSchema> & { accountSlug: string },
  user: JWTUserData,
  accountId: string,
) {
  const evaluator = createInvitationsPolicyEvaluator();
  const hasPolicies = await evaluator.hasPoliciesForStage('submission');

  // No policies to evaluate, skip
  if (!hasPolicies) {
    return {
      allowed: true,
      reasons: [],
    };
  }

  const client = getSupabaseServerClient();
  const builder = createInvitationContextBuilder(client);
  const context = await builder.buildContextWithAccountId(
    params,
    user,
    accountId,
  );

  return evaluator.canInvite(context, 'submission');
}

/**
 * @name checkInvitationPermissions
 * @description Checks the user holds invites.manage, that no role belongs to a
 * party outside the account, that `owner` is granted only by the primary owner,
 * and that the user out-ranks or equals each role.
 * Used when creating an invitation and when changing its role.
 * Optimized to batch all checks in parallel.
 */
async function checkInvitationPermissions(
  accountId: string,
  userId: string,
  roles: string[],
): Promise<{
  allowed: boolean;
  reason?: string;
}> {
  const client = getSupabaseServerClient();
  const logger = await getLogger();

  const ctx = {
    name: 'checkInvitationPermissions',
    userId,
    accountId,
  };

  // Unique roles, to minimise RPC calls
  const uniqueRoles = [...new Set(roles)];

  // Run all checks in parallel: permission check + role hierarchy checks for each unique role
  const [permissionResult, ...roleResults] = await Promise.all([
    client.rpc('has_permission', {
      user_id: userId,
      account_id: accountId,
      permission_name: PERMISSION_INVITES_MANAGE,
    }),
    ...uniqueRoles.map((role) =>
      Promise.all([
        client.rpc('has_more_elevated_role', {
          target_user_id: userId,
          target_account_id: accountId,
          role_name: role,
        }),
        client.rpc('has_same_role_hierarchy_level', {
          target_user_id: userId,
          target_account_id: accountId,
          role_name: role,
        }),
        // The database's own answer on which roles belong to a party outside the account
        // (dom135), the one rule update_account_member_role and invitations_update ask too.
        client.rpc('trz_outside_party_grant_refused', {
          p_account: accountId,
          p_role: role,
        }),
        // `owner` is granted only by the account's primary owner (dom135).
        client.rpc('trz_owner_grant_refused', {
          p_account: accountId,
          p_role: role,
        }),
      ]).then(([elevated, sameLevel, outsideParty, ownerRefused]) => ({
        role,
        allowed: elevated.data || sameLevel.data,
        // Anything but a clear "no" refuses, so a failed check never grants.
        outsideParty: outsideParty.error || outsideParty.data !== false,
        ownerRefused: ownerRefused.error || ownerRefused.data !== false,
      })),
    ),
  ]);

  // Check permission first
  if (!permissionResult.data) {
    logger.info(ctx, 'User does not have invites.manage permission');

    return {
      allowed: false,
      reason: 'You do not have permission to invite members',
    };
  }

  // A role below the caller can still carry rights the caller does not hold, so rank is not enough:
  // a role belonging to a party outside the account is refused first, whatever its rank.
  const outsidePartyRole = roleResults.find((result) => result.outsideParty);

  if (outsidePartyRole) {
    logger.info(
      { ...ctx, role: outsidePartyRole.role },
      'User cannot grant a role belonging to a party outside the account',
    );

    return {
      allowed: false,
      reason: `You cannot grant the "${outsidePartyRole.role}" role on this account`,
    };
  }

  // Ownership is transferred, not granted: only the primary owner may hand out `owner`, and a seat at
  // the owner's level passes the rank check below.
  const ownerRole = roleResults.find((result) => result.ownerRefused);

  if (ownerRole) {
    logger.info(
      { ...ctx, role: ownerRole.role },
      'User cannot grant the owner role because they are not the primary owner',
    );

    return {
      allowed: false,
      reason: `Only the primary owner can grant the "${ownerRole.role}" role`,
    };
  }

  // Check role hierarchy results
  const failedRole = roleResults.find((result) => !result.allowed);

  if (failedRole) {
    logger.info(
      { ...ctx, role: failedRole.role },
      'User cannot invite to a role higher than their own',
    );

    return {
      allowed: false,
      reason: `You cannot invite members with the "${failedRole.role}" role`,
    };
  }

  return { allowed: true };
}
