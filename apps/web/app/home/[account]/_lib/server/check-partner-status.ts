import { cache } from 'react';

import { getAccountMembershipRole } from './get-account-membership-role';

/**
 * Check if a user is a partner in a specific LSP account.
 * Cached per-request: called redundantly from multiple components with the same args.
 * Shares a single membership read with the other check-*-status helpers.
 */
export const checkIsPartner = cache(async function checkIsPartner(userId: string, accountId: string): Promise<boolean> {
  try {
    return (await getAccountMembershipRole(userId, accountId)) === 'partner';
  } catch (error) {
    console.error('Error checking partner status:', error);
    return false;
  }
});