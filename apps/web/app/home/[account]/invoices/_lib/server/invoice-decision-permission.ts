import 'server-only';

import type { SupabaseClient } from '@supabase/supabase-js';

import type { Database } from '~/lib/database.types';

/**
 * Invoice decisions need invoices.approve.
 *
 * Approving, disputing and marking an invoice paid are decisions, and so is undoing one (moving an invoice out of
 * approved or paid). They need invoices.approve or invoices.admin on the invoice's account, or its ownership: the
 * database's public.can_approve_invoices, which the trigger guard_invoice_decision also enforces on every update made
 * as a signed-in user (migration 20261125090000). Reopening a disputed invoice needs that or invoices.process, the
 * permission resolveDisputeAction checks.
 *
 * The database is what makes this hold; these checks make a refusal clear before any write, and keep the screens from
 * offering a decision the caller cannot make.
 */
export const INVOICE_DECISION_STATUSES = ['approved', 'disputed', 'paid'] as const;

const DECIDED_STATUSES = ['approved', 'paid'];

export class InvoiceDecisionDenied extends Error {
  constructor(message = 'You do not have permission to approve, dispute or mark invoices paid on this account') {
    super(message);
    this.name = 'InvoiceDecisionDenied';
  }
}

export function isDecisionStatus(status: string): boolean {
  return (INVOICE_DECISION_STATUSES as readonly string[]).includes(status);
}

/** Whether the signed-in caller may make invoice decisions on the account. Fails closed. */
export async function canDecideInvoices(client: SupabaseClient<Database>, accountId: string): Promise<boolean> {
  const { data, error } = await client.rpc('can_approve_invoices', { target_account_id: accountId });

  return !error && data === true;
}

/**
 * Refuses a status change the caller may not make: to approved, disputed or paid, or out of approved or paid. Out of
 * disputed is also allowed with invoices.process.
 */
export async function assertMayChangeInvoiceStatus(
  client: SupabaseClient<Database>,
  params: { accountId: string; userId: string | undefined; from: string | null; to: string },
): Promise<void> {
  const { accountId, userId, from, to } = params;

  if (from === to) {
    return;
  }

  const decision = isDecisionStatus(to) || (from !== null && DECIDED_STATUSES.includes(from));

  if (decision) {
    if (!(await canDecideInvoices(client, accountId))) {
      throw new InvoiceDecisionDenied();
    }
    return;
  }

  if (from === 'disputed') {
    if (await canDecideInvoices(client, accountId)) {
      return;
    }

    const { data: canProcess } = await client.rpc('has_permission', {
      user_id: userId ?? '',
      account_id: accountId,
      permission_name: 'invoices.process',
    });

    if (canProcess !== true) {
      throw new InvoiceDecisionDenied('You do not have permission to reopen a disputed invoice on this account');
    }
  }
}
