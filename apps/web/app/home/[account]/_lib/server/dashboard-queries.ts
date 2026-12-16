import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { type QueryResult, queryFailed, queryOk } from '~/lib/query-result';

/**
 * AT-CRIT-014.
 *
 * This function used to catch a query error and return three hand-written
 * activity rows - "Invoice Received" on INV-2024-001 from COSCO Shipping, a
 * validation, a discrepancy - so a failed query rendered on an operator's
 * dashboard as ordinary activity. Nothing on screen distinguished it from a
 * successful read. The fix is not a better catch block: it is a return type in
 * which a failure cannot be spelled as data.
 *
 * The three states are now distinct and all three reach the screen:
 *   { ok: false }            the read failed - the card shows an error + retry
 *   { ok: true, data: [] }   the read succeeded and there is nothing yet
 *   { ok: true, data: [x] }  the read succeeded and this is what is there
 */

export interface InvoiceActivityEntry {
  id: string;
  invoice_id: string;
  action: string;
  table_name: string;
  timestamp: string;
  user_id: string | null;
  invoice: {
    invoice_number: string;
    carrier?: { carrier_name: string } | null;
  } | null;
  /**
   * null means "this row names a user we could not resolve". The UI must say
   * so rather than defaulting to "System", which would be a claim about who
   * acted.
   */
  user: {
    email?: string;
    raw_user_meta_data?: { full_name?: string };
  } | null;
}

export async function getRecentInvoiceActivity(
  accountId: string,
): Promise<QueryResult<InvoiceActivityEntry[]>> {
  const client = getSupabaseServerClient();

  const { data: invoices, error: invoicesError } = await client
    .from('invoices')
    .select('id')
    .eq('account_id', accountId);

  if (invoicesError) {
    return queryFailed('recent invoice activity', invoicesError);
  }

  if (!invoices || invoices.length === 0) {
    // A real, successful, empty answer. Not the same thing as a failure.
    return queryOk([]);
  }

  const invoiceIds = invoices.map((invoice) => invoice.id);

  const { data: activities, error: activityError } = await client
    .from('invoice_audit_trail')
    .select('*, user_id')
    .in('invoice_id', invoiceIds)
    .order('timestamp', { ascending: false })
    .limit(10);

  if (activityError) {
    return queryFailed('recent invoice activity', activityError);
  }

  const rows = (activities ?? []) as Array<Record<string, unknown>>;

  if (rows.length === 0) {
    return queryOk([]);
  }

  // One lookup for every invoice referenced by the activity rows, rather than
  // one query per row. A single query means a single failure to surface.
  const referencedInvoiceIds = Array.from(
    new Set(rows.map((row) => row.invoice_id as string).filter(Boolean)),
  );

  const { data: invoiceDetails, error: detailError } = await client
    .from('invoices')
    .select('id, invoice_number, carrier:carriers(carrier_name)')
    .in('id', referencedInvoiceIds);

  if (detailError) {
    return queryFailed('recent invoice activity', detailError);
  }

  const detailsById = new Map<
    string,
    { invoice_number: string; carrier: { carrier_name: string } | null }
  >(
    ((invoiceDetails ?? []) as Array<Record<string, unknown>>).map((detail) => [
      detail.id as string,
      {
        invoice_number: detail.invoice_number as string,
        carrier: (Array.isArray(detail.carrier)
          ? ((detail.carrier[0] as { carrier_name: string }) ?? null)
          : ((detail.carrier as { carrier_name: string }) ?? null)),
      },
    ]),
  );

  const entries: InvoiceActivityEntry[] = rows.map((row) => ({
    id: row.id as string,
    invoice_id: row.invoice_id as string,
    action: row.action as string,
    table_name: row.table_name as string,
    timestamp: row.timestamp as string,
    user_id: (row.user_id as string | null) ?? null,
    invoice: detailsById.get(row.invoice_id as string) ?? null,
    // The audit row carries a user id, not a profile. Resolving it needs a
    // join this query does not have, so the honest answer is "unresolved".
    // The previous code returned a made-up "System User / user@example.com"
    // here, which put an invented actor on an audit trail.
    user: null,
  }));

  return queryOk(entries);
}
