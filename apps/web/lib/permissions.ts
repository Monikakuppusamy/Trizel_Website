import type { Database } from '~/lib/database.types';

/**
 * Permission names, in one place, typed against the database enum.
 *
 * WHY THIS EXISTS. ADR-019 section 4 says the permission name belongs in one place, and the
 * reference slice itself broke that rule: `'invites.manage'` was spelled four times across two
 * files in `app/home/[account]/customers`. Measured across `apps/web` on 14 October the problem is
 * wider: 60 `permission_name:` call sites, 13 distinct spellings, two different cast styles for the
 * same permission (`'rate_cards.manage'` and `'rate_cards.manage' as Database[...]`), and one
 * `'invoices.admin' as any`, which defeats the enum entirely.
 *
 * A misspelled permission name does not fail loudly. `has_permission` returns false, the action
 * refuses, and the screen looks like a permissions problem for the user rather than a typo for the
 * developer. That is the failure this module is here to make impossible.
 *
 * HOW IT WORKS. `satisfies Record<string, AppPermission>` checks every value below against the
 * generated database enum at compile time, so a typo is a type error rather than a silent refusal.
 * The 44 enum values are NOT restated here: they live in `database.types.ts` and are regenerated
 * from the schema. This module names only the permissions the product checks in code.
 *
 * ADDING ONE. Add a camelCase key whose value is the enum member. If `tsc` rejects the value, the
 * permission does not exist in the schema and no amount of casting will make the check pass.
 *
 * NOT A GATE. This gives you the right string. It does not decide whether an action needs a
 * permission check at all: see the rule in ADR-019 section 4 and
 * `domestic/scripts/verify-slice-pattern.py`.
 */
export type AppPermission = Database['public']['Enums']['app_permissions'];

export const PERMISSIONS = {
  // Membership and access
  invitesManage: 'invites.manage',
  membersManage: 'members.manage',
  rolesManage: 'roles.manage',
  settingsManage: 'settings.manage',
  billingManage: 'billing.manage',

  // Invoicing
  invoicesView: 'invoices.view',
  invoicesProcess: 'invoices.process',
  invoicesApprove: 'invoices.approve',
  invoicesAdmin: 'invoices.admin',

  // Rates
  rateCardsView: 'rate_cards.view',
  rateCardsManage: 'rate_cards.manage',
  rateCardsApprove: 'rate_cards.approve',

  // Counterparties
  vendorsView: 'vendors.view',
  vendorsManage: 'vendors.manage',
  partnersManage: 'partners.manage',

  // Shipments and orders
  shipmentsView: 'shipments.view',
  shipmentsManage: 'shipments.manage',
  shipmentsAdmin: 'shipments.admin',
  purchaseOrdersView: 'purchase_orders.view',
  purchaseOrdersManage: 'purchase_orders.manage',
} as const satisfies Record<string, AppPermission>;
