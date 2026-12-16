import 'server-only';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

export function createCreateTeamAccountService() {
  return new CreateTeamAccountService();
}

class CreateTeamAccountService {
  private readonly namespace = 'accounts.create-team-account';

  async createNewOrganizationAccount(params: {
    name: string;
    userId: string;
    slug?: string;
  }) {
    const client = getSupabaseServerAdminClient();
    const logger = await getLogger();
    const ctx = { ...params, namespace: this.namespace };

    logger.info(ctx, `Creating new team account...`);

    // Call the RPC function which handles:
    // 1. Checking if team accounts are enabled
    // 2. Creating the account with name, slug, and primary_owner_user_id
    // 3. Creating membership for the owner (atomic transaction)
    const { error, data } = await client.rpc('create_team_account', {
      account_name: params.name,
      user_id: params.userId,
      account_slug: params.slug,
    });

    if (error) {
      // Handle duplicate slug error
      if (error.code === '23505' && error.message.includes('slug')) {
        logger.warn(
          { ...ctx, slug: params.slug },
          `Duplicate slug detected, rejecting team creation`,
        );

        return {
          data: null,
          error: 'duplicate_slug' as const,
        };
      }

      logger.error({ error, ...ctx }, `Error creating team account`);

      throw new Error('Error creating team account');
    }

    logger.info(ctx, `Team account created successfully`);

    return { data, error: null };
  }

  async createNewOrganizationAccountWithType(params: {
    name: string;
    userId: string;
    accountType: 'lsp' | 'shipper'
  }) {
    const client = getSupabaseServerAdminClient();
    const logger = await getLogger();
    const ctx = { ...params, namespace: this.namespace };

    logger.info(ctx, `Creating new ${params.accountType} account...`);

    // Use the enhanced team creation function with account type
    const { error, data } = await client.rpc('create_team_account', {
      account_name: params.name,
      account_type: params.accountType,
    });

    if (error) {
      logger.error(
        {
          error,
          ...ctx,
        },
        `Error creating ${params.accountType} account`,
      );

      throw new Error(`Error creating ${params.accountType} account`);
    }

    logger.info(ctx, `${params.accountType} account created successfully`);

    return { data, error };
  }

  // Simple method to add user to team account
  async inviteTeamMember(params: {
    userEmail: string;
    accountId: string;
    invitedBy: string;
    role?: string;
  }) {
    const client = getSupabaseServerAdminClient();
    const logger = await getLogger();
    const ctx = { ...params, namespace: this.namespace };

    logger.info(ctx, 'Inviting team member...');

    // Check if user exists
    const { data: user, error: userError } = await client
      .from('accounts')
      .select('id, primary_owner_user_id')
      .eq('email', params.userEmail)
      .eq('is_personal_account', true)
      .single();

    if (userError || !user) {
      throw new Error('User not found or not registered yet');
    }

    // Add user to team membership with the specified role (default to 'member')
    const { error: membershipError } = await client
      .from('accounts_memberships')
      .insert({
        account_id: params.accountId,
        user_id: user.primary_owner_user_id,
        account_role: params.role || 'member',
      });

    if (membershipError) {
      logger.error({ error: membershipError, ...ctx }, 'Error creating membership');
      throw new Error('Error creating team membership');
    }

    logger.info(ctx, 'Team member invited successfully');

    return { success: true };
  }

  // Check if user can create organizations
  async canUserCreateOrganizations(_userId: string): Promise<boolean> {
    // For now, allow all authenticated users to create teams
    // TODO: Implement proper restrictions when needed
    return true;
  }
}
