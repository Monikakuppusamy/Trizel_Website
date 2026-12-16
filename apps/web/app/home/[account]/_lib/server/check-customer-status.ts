import 'server-only';

import { cache } from 'react';

import { getAccountMembershipRole } from './get-account-membership-role';

/**
 * Check if the current user is a customer accessing an LSP account.
 * Cached per-request: called redundantly from multiple components with the same args.
 * Shares a single membership read with the other check-*-status helpers.
 */
export const checkIsCustomer = cache(async function checkIsCustomer(userId: string, lspAccountId: string): Promise<boolean> {
  try {
    return (await getAccountMembershipRole(userId, lspAccountId)) === 'customer';
  } catch (error) {
    console.error('Error checking customer status:', error);
    return false;
  }
});