import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { z } from 'zod';

import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

export function createAdminAuthUserService(
  client: SupabaseClient<Database>,
  adminClient: SupabaseClient<Database>,
) {
  return new AdminAuthUserService(client, adminClient);
}

/**
 * @name AdminAuthUserService
 * @description Service for performing admin actions on users in the system.
 * This service only interacts with the Supabase Auth Admin API.
 */
class AdminAuthUserService {
  private readonly namespace = 'admin.auth-user';

  constructor(
    private readonly client: SupabaseClient<Database>,
    private readonly adminClient: SupabaseClient<Database>,
  ) {}

  /**
   * Delete a user by deleting the user record and auth record.
   * @param userId
   */
  async deleteUser(userId: string) {
    const logger = await getLogger();
    const ctx = { name: this.namespace, userId };

    await this.assertUserIsNotCurrentSuperAdmin(userId);

    const deleteUserResponse =
      await this.adminClient.auth.admin.deleteUser(userId);

    if (deleteUserResponse.error) {
      logger.error(
        { ...ctx, error: deleteUserResponse.error },
        `Error deleting user`,
      );

      throw new Error(
        `Error deleting user: ${deleteUserResponse.error.message}`,
      );
    }
  }

  /**
   * Ban a user by setting the ban duration to `876600h` (100 years).
   * @param userId
   */
  async banUser(userId: string) {
    await this.assertUserIsNotCurrentSuperAdmin(userId);

    return this.setBanDuration(userId, `876600h`);
  }

  /**
   * Reactivate a user by setting the ban duration to `none`.
   * @param userId
   */
  async reactivateUser(userId: string) {
    await this.assertUserIsNotCurrentSuperAdmin(userId);

    return this.setBanDuration(userId, `none`);
  }

  /**
   * Impersonate a user by generating a magic link and returning the access and refresh tokens.
   * @param userId
   */
  async impersonateUser(userId: string) {
    const logger = await getLogger();
    const ctx = { name: this.namespace, userId };

    await this.assertUserIsNotCurrentSuperAdmin(userId);

    const {
      data: { user },
      error,
    } = await this.adminClient.auth.admin.getUserById(userId);

    if (error ?? !user) {
      logger.error(
        { ...ctx, error },
        `Error fetching user for impersonation`,
      );

      throw new Error(`Error fetching user: ${error?.message ?? 'user not found'}`);
    }

    const email = user.email;

    if (!email) {
      throw new Error(`User has no email. Cannot impersonate`);
    }

    const { error: linkError, data } =
      await this.adminClient.auth.admin.generateLink({
        type: 'magiclink',
        email,
        options: {
          redirectTo: `/`,
        },
      });

    if (linkError ?? !data) {
      logger.error(
        { ...ctx, error: linkError },
        `Error generating magic link`,
      );

      throw new Error(
        `Error generating magic link: ${linkError?.message ?? 'no data returned'}`,
      );
    }

    const response = await fetch(data.properties?.action_link, {
      method: 'GET',
      redirect: 'manual',
    });

    const location = response.headers.get('Location');

    if (!location) {
      throw new Error(`Error generating magic link. Location header not found`);
    }

    const hash = new URL(location).hash.substring(1);
    const query = new URLSearchParams(hash);
    const accessToken = query.get('access_token');
    const refreshToken = query.get('refresh_token');

    if (!accessToken || !refreshToken) {
      throw new Error(
        `Error generating magic link. Tokens not found in URL hash.`,
      );
    }

    return {
      accessToken,
      refreshToken,
    };
  }

  /**
   * Assert that the target user is not the current user.
   * @param targetUserId
   */
  private async assertUserIsNotCurrentSuperAdmin(targetUserId: string) {
    const { data: user } = await this.client.auth.getUser();
    const currentUserId = user.user?.id;

    if (!currentUserId) {
      throw new Error(`Error fetching user`);
    }

    if (currentUserId === targetUserId) {
      throw new Error(
        `You cannot perform a destructive action on your own account as a Super Admin`,
      );
    }

    const targetUser =
      await this.adminClient.auth.admin.getUserById(targetUserId);

    const targetUserRole = targetUser.data.user?.app_metadata?.role;

    if (targetUserRole === 'super-admin') {
      throw new Error(
        `You cannot perform a destructive action on a Super Admin account`,
      );
    }
  }

  private async setBanDuration(userId: string, banDuration: string) {
    return this.adminClient.auth.admin.updateUserById(userId, {
      ban_duration: banDuration,
    });
  }

  /**
   * Reset a user's MFA factors by removing all enrolled factors.
   * @param userId
   */
  async resetMfa(userId: string) {
    const logger = await getLogger();
    const ctx = { name: this.namespace, userId };

    const {
      data: { user },
      error,
    } = await this.adminClient.auth.admin.getUserById(userId);

    if (error ?? !user) {
      logger.error({ ...ctx, error }, `Error fetching user for MFA reset`);

      throw new Error(
        `Error fetching user: ${error?.message ?? 'user not found'}`,
      );
    }

    // Get all MFA factors for this user
    const factors = user.factors ?? [];

    if (factors.length === 0) {
      return { success: true, message: 'User has no MFA factors enrolled' };
    }

    // Delete each factor
    for (const factor of factors) {
      const { error: deleteError } =
        await this.adminClient.auth.admin.mfa.deleteFactor({
          id: factor.id,
          userId,
        });

      if (deleteError) {
        throw new Error(
          `Error deleting MFA factor ${factor.id}: ${deleteError.message}`,
        );
      }
    }

    return {
      success: true,
      message: `Removed ${factors.length} MFA factor(s)`,
    };
  }

  /**
   * Reset a user's password by sending a password reset email.
   * This is a non-destructive action (just sends an email), so it's
   * allowed for super admin accounts.
   * @param userId
   */
  async resetPassword(userId: string) {
    const logger = await getLogger();
    const ctx = { name: this.namespace, userId };

    const {
      data: { user },
      error,
    } = await this.adminClient.auth.admin.getUserById(userId);

    if (error ?? !user) {
      logger.error(
        { ...ctx, error },
        `Error fetching user for password reset`,
      );

      throw new Error(
        `Error fetching user: ${error?.message ?? 'user not found'}`,
      );
    }

    const email = user.email;

    if (!email) {
      throw new Error(`User has no email. Cannot reset password`);
    }

    // Get the site URL from environment variable
    const siteUrl = z.string().url().parse(process.env.NEXT_PUBLIC_SITE_URL);

    const redirectTo = `${siteUrl}/update-password`;

    const { error: resetError } =
      await this.adminClient.auth.resetPasswordForEmail(email, {
        redirectTo,
      });

    if (resetError) {
      throw new Error(
        `Error sending password reset email: ${resetError.message}`,
      );
    }

    return {
      success: true,
    };
  }
}
