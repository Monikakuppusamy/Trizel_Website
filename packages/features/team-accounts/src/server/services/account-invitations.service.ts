import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { addDays, formatISO } from 'date-fns';
import { z } from 'zod';

import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

import type { DeleteInvitationSchema } from '../../schema/delete-invitation.schema';
import type { InviteMembersSchema } from '../../schema/invite-members.schema';
import type { UpdateInvitationSchema } from '../../schema/update-invitation.schema';
import { createAccountInvitationsDispatchService } from './account-invitations-dispatcher.service';

/**
 *
 * Create an account invitations service.
 */
export function createAccountInvitationsService(
  client: SupabaseClient<Database>,
) {
  return new AccountInvitationsService(client);
}

/**
 * @name AccountInvitationsService
 * @description Service for managing account invitations.
 */
class AccountInvitationsService {
  private readonly namespace = 'invitations';

  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * @name deleteInvitation
   * @description Removes an invitation from the database.
   * @param params
   */
  async deleteInvitation(params: z.infer<typeof DeleteInvitationSchema>) {
    const logger = await getLogger();

    const ctx = {
      name: this.namespace,
      ...params,
    };

    logger.info(ctx, 'Removing invitation...');

    const { data, error } = await this.client
      .from('invitations')
      .delete()
      .match({
        id: params.invitationId,
      });

    if (error) {
      logger.error(ctx, `Failed to remove invitation`);

      throw error;
    }

    logger.info(ctx, 'Invitation successfully removed');

    return data;
  }

  /**
   * @name updateInvitation
   * @param params
   * @description Updates an invitation in the database.
   */
  async updateInvitation(params: z.infer<typeof UpdateInvitationSchema>) {
    const logger = await getLogger();

    const ctx = {
      name: this.namespace,
      ...params,
    };

    logger.info(ctx, 'Updating invitation...');

    const { data, error } = await this.client
      .from('invitations')
      .update({
        role: params.role,
      })
      .match({
        id: params.invitationId,
      });

    if (error) {
      logger.error(
        {
          ...ctx,
          error,
        },
        'Failed to update invitation',
      );

      throw error;
    }

    logger.info(ctx, 'Invitation successfully updated');

    return data;
  }

  async validateInvitation(
    invitation: z.infer<typeof InviteMembersSchema>['invitations'][number],
    accountSlug: string,
  ) {
    const { data: members, error } = await this.client.rpc(
      'get_account_members',
      {
        account_slug: accountSlug,
      },
    );

    if (error) {
      throw error;
    }

    const isUserAlreadyMember = members.find((member) => {
      return normaliseEmail(member.email) === normaliseEmail(invitation.email);
    });

    if (isUserAlreadyMember) {
      throw new Error('User already member of the team');
    }
  }

  /**
   * @name sendInvitations
   * @description Sends invitations to join a team.
   * @param accountSlug
   * @param invitations
   */
  async sendInvitations({
    accountSlug,
    invitations: requestedInvitations,
    invitedBy,
  }: {
    invitations: z.infer<typeof InviteMembersSchema>['invitations'];
    accountSlug: string;
    invitedBy: string;
  }) {
    const logger = await getLogger();

    // Stored lowercase, because sign-in addresses are, and accepting compares the two.
    const invitations = requestedInvitations.map((invitation) => ({
      ...invitation,
      email: normaliseEmail(invitation.email),
    }));

    const ctx = {
      accountSlug,
      name: this.namespace,
    };

    logger.info(ctx, 'Storing invitations...');

    try {
      await Promise.all(
        invitations.map((invitation) =>
          this.validateInvitation(invitation, accountSlug),
        ),
      );
    } catch (error) {
      logger.error(
        {
          ...ctx,
          error: (error as Error).message,
        },
        'Error validating invitations',
      );

      throw error;
    }

    const accountResponse = await this.client
      .from('accounts')
      .select('name')
      .eq('slug', accountSlug)
      .single();

    if (!accountResponse.data) {
      logger.error(
        ctx,
        'Account not found in database. Cannot send invitations.',
      );

      throw new Error('Account not found');
    }

    const response = await this.client.rpc('add_invitations_to_account', {
      invitations,
      account_slug: accountSlug,
      invited_by: invitedBy,
    });

    if (response.error) {
      logger.error(
        {
          ...ctx,
          error: response.error,
        },
        `Failed to add invitations to account ${accountSlug}`,
      );

      throw response.error;
    }

    const responseInvitations = Array.isArray(response.data)
      ? response.data
      : [response.data];

    logger.info(
      {
        ...ctx,
        count: responseInvitations.length,
      },
      'Invitations added to account',
    );

    await this.dispatchInvitationEmails(ctx, responseInvitations);
  }

  /**
   * @name acceptInvitationToTeam
   * @description Accepts an invitation to join a team.
   */
  async acceptInvitationToTeam(
    adminClient: SupabaseClient<Database>,
    params: {
      userId: string;
      userEmail: string;
      inviteToken: string;
    },
  ) {
    const logger = await getLogger();

    // The invite token is a credential, so the context is built from named scalars and never
    // spreads `params`.
    const ctx = {
      name: this.namespace,
      userId: params.userId,
    };

    logger.info(ctx, 'Accepting invitation to team');

    const invitation = await adminClient
      .from('invitations')
      .select('email')
      .eq('invite_token', params.inviteToken)
      .single();

    if (invitation.error) {
      logger.error(
        {
          ...ctx,
          error: invitation.error,
        },
        'Failed to get invitation',
      );

      // Don't surface raw PostgrestError details to the client — keep the
      // thrown message stable and user-friendly; full error is in the log.
      throw new Error(
        'We could not process your invitation. Please try again or request a new invitation.',
      );
    }

    // if the invitation email does not match the user email, throw an error
    if (
      !invitation.data?.email ||
      normaliseEmail(invitation.data.email) !== normaliseEmail(params.userEmail)
    ) {
      logger.error({
        ...ctx,
        error: 'Invitation email does not match user email',
      });

      throw new Error(
        'This invitation was sent to a different email address. Please sign in with the invited account.',
      );
    }

    const { error, data } = await adminClient.rpc('accept_invitation', {
      token: params.inviteToken,
      user_id: params.userId,
    });

    if (error) {
      logger.error(
        {
          ...ctx,
          error,
        },
        'Failed to accept invitation to team',
      );

      // Preserve the real error in logs but don't leak Postgres details.
      throw new Error(
        'We could not complete your invitation. Please try again.',
      );
    }

    logger.info(ctx, 'Successfully accepted invitation to team');

    return data;
  }

  /**
   * @name renewInvitation
   * @description Renews an invitation to join a team by extending the expiration date by 7 days.
   * @param invitationId
   */
  async renewInvitation(invitationId: number) {
    const logger = await getLogger();

    const ctx = {
      invitationId,
      name: this.namespace,
    };

    logger.info(ctx, 'Renewing invitation...');

    const sevenDaysFromNow = formatISO(addDays(new Date(), 7));

    const { data, error } = await this.client
      .from('invitations')
      .update({
        expires_at: sevenDaysFromNow,
      })
      .match({
        id: invitationId,
      });

    if (error) {
      logger.error(
        {
          ...ctx,
          error,
        },
        'Failed to renew invitation',
      );

      throw error;
    }

    logger.info(ctx, 'Invitation successfully renewed');

    return data;
  }

  /**
   * @name resendInvitation
   * @description Resends an invitation email by fetching the invitation and triggering the webhook service.
   * @param adminClient - Admin client to bypass RLS for fetching invitation details
   * @param invitationId
   */
  async resendInvitation(
    adminClient: SupabaseClient<Database>,
    invitationId: number,
  ) {
    const logger = await getLogger();

    const ctx = {
      invitationId,
      name: this.namespace,
    };

    logger.info(ctx, 'Resending invitation email...');

    // First, verify the user has access to this invitation
    const { data: invitation, error: fetchError } = await this.client
      .from('invitations')
      .select('id, account_id')
      .eq('id', invitationId)
      .single();

    if (fetchError || !invitation) {
      logger.error(
        {
          ...ctx,
          error: fetchError,
        },
        'Failed to fetch invitation or invitation not found',
      );

      throw new Error('Invitation not found or you do not have access');
    }

    // Fetch the full invitation details using admin client
    const { data: fullInvitation, error: adminFetchError } = await adminClient
      .from('invitations')
      .select('*')
      .eq('id', invitationId)
      .single();

    if (adminFetchError || !fullInvitation) {
      logger.error(
        {
          ...ctx,
          error: adminFetchError,
        },
        'Failed to fetch full invitation details',
      );

      throw new Error('Failed to fetch invitation details');
    }

    // Import and use the webhook service to send the email
    const { createAccountInvitationsWebhookService } = await import(
      './webhooks/account-invitations-webhook.service'
    );

    const webhookService = createAccountInvitationsWebhookService(adminClient);

    try {
      await webhookService.handleInvitationWebhook(fullInvitation);
      logger.info(ctx, 'Invitation email successfully resent');

      return { success: true };
    } catch (error) {
      logger.error(
        {
          ...ctx,
          error,
        },
        'Failed to resend invitation email',
      );

      throw error;
    }
  }

  /**
   * @name dispatchInvitationEmails
   * @description Dispatches invitation emails to the invited users.
   * @param ctx
   * @param invitations
   * @returns
   */
  private async dispatchInvitationEmails(
    ctx: { accountSlug: string; name: string },
    invitations: Database['public']['Tables']['invitations']['Row'][],
  ) {
    if (!invitations.length) {
      return;
    }

    const logger = await getLogger();
    const service = createAccountInvitationsDispatchService(this.client);

    const results = await Promise.allSettled(
      invitations.map(async (invitation) => {
        // Generate internal link that will validate and generate auth token on-demand
        // This solves the 24-hour auth token expiry issue
        const link = service.getAcceptInvitationLink(invitation.invite_token);

        // send the invitation email
        const data = await service.sendInvitationEmail({
          invitation,
          link,
        });

        // return the result
        return {
          id: invitation.id,
          data,
        };
      }),
    );

    for (const result of results) {
      if (result.status !== 'fulfilled' || !result.value.data.success) {
        logger.error(
          {
            ...ctx,
            invitationId:
              result.status === 'fulfilled' ? result.value.id : result.reason,
          },
          'Failed to send invitation email',
        );
      }
    }

    const succeeded = results.filter(
      (result) => result.status === 'fulfilled' && result.value.data.success,
    );

    if (succeeded.length) {
      logger.info(
        {
          ...ctx,
          count: succeeded.length,
        },
        'Invitation emails successfully sent!',
      );
    }
  }
}

function normaliseEmail(email: string) {
  return email.trim().toLowerCase();
}
