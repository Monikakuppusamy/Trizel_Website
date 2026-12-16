import { cache } from 'react';

import { getAccountMembershipRole } from './get-account-membership-role';

/**
 * Check if a user is a subcontractor in the given LSP account.
 * Cached per-request: called redundantly from multiple components with the same args.
 * Shares a single membership read with the other check-*-status helpers.
 */
export const checkIsSubcontractor = cache(async function checkIsSubcontractor(userId: string, accountId: string): Promise<boolean> {
  try {
    return (await getAccountMembershipRole(userId, accountId)) === 'subcontractor';
  } catch {
    return false;
  }
});