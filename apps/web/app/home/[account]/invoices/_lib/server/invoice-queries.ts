import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import type { Database } from '~/lib/database.types';

import {
  DEFAULT_INVOICE_LIST_PAGING,
  INVOICE_LIST_MAX_PAGE_SIZE,
  type InvoiceListPaging,
} from '../invoice-list-paging';

// Sentinel user_id values written by audit triggers when there is no auth
// context (see audit_invoice_changes() in 52-inaudit-rls-policies.sql). These
// rows are system/automated actions, not a real user, so we skip name lookup.
const SYSTEM_AUDIT_USER_IDS = new Set([
  'system',
  '00000000-0000-0000-0000-000000000000',
]);

/**
 * Enrich invoice_audit_trail rows with the acting user's display name/email.
 *
 * The actor's name lives on their PERSONAL account row, whose id equals the
 * audit `user_id` (Makerkit invariant: accounts.id === auth.users.id for
 * personal accounts). That row is NOT readable with the RLS-scoped client —
 * the `accounts` SELECT policies only expose the caller's own account and
 * same-team/relationship accounts, never an arbitrary editor's personal
 * account — so an RLS-scoped lookup returns nothing and every actor renders as
 * "Unknown User".
 *
 * We therefore resolve names with the ADMIN client, scoped to ONLY id/name/email
 * for the user_ids that already appear in this invoice's audit trail. The
 * caller has already passed the RLS-gated invoice read, so they are authorised
 * to view this invoice's activity; we expose only actor display names.
 */
async function enrichAuditTrailWithUsers(auditTrail: any[]): Promise<any[]> {
  if (!auditTrail || auditTrail.length === 0) {
    return auditTrail || [];
  }

  const userIds = [
    ...new Set(
      auditTrail
        .map((entry: any) => entry.user_id)
        .filter(
          (id: unknown): id is string =>
            typeof id === 'string' && !SYSTEM_AUDIT_USER_IDS.has(id),
        ),
    ),
  ];

  if (userIds.length === 0) {
    return auditTrail.map((entry: any) => ({ ...entry, user: null }));
  }

  const adminClient = getSupabaseServerAdminClient();
  const { data: userAccounts, error: accountsError } = await adminClient
    .from('accounts')
    .select('id, name, email')
    .in('id', userIds);

  // Surface (rather than silently swallow) any failure resolving actor names —
  // e.g. a missing/mismatched service-role key in the deployed environment —
  // so it does not masquerade as "Unknown User" with no trace in the logs.
  if (accountsError) {
    console.error('[audit-trail] admin accounts lookup failed', {
      message: accountsError.message,
      details: accountsError.details,
      requestedUserIds: userIds,
    });
  } else {
    console.log('[audit-trail] resolved actor names', {
      requestedUserIds: userIds,
      resolvedCount: userAccounts?.length ?? 0,
    });
  }

  const userMap = new Map((userAccounts || []).map((u: any) => [u.id, u]));
  return auditTrail.map((entry: any) => ({
    ...entry,
    user: userMap.get(entry.user_id) || null,
  }));
}

type Invoice = Database['public']['Tables']['invoices']['Row'];
type InvoiceWithRelations = Invoice & {
  carrier: Database['public']['Tables']['carriers']['Row'] | null;
  organization: Database['public']['Tables']['organizations']['Row'] | null;
  currency: Database['public']['Tables']['currencies']['Row'] | null;
  discrepancy_count: number;
  discrepancy_amount: number;
};

export interface InvoiceDashboardData {
  summary: {
    total_invoices: number;
    pending_invoices: number;
    processed_invoices: number;
    disputed_invoices: number;
    approved_invoices: number;
    total_amount: number;
    discrepancy_count: number;
    discrepancy_amount: number;
  };
  /** TRZ-522 · one page of the account's invoices (newest first); see invoice_paging for the total. */
  recent_invoices: InvoiceWithRelations[];
  invoice_paging: InvoiceListPagingResult;
}

export interface InvoiceListPagingResult {
  /** How many invoices the account has, counted in the database. */
  totalCount: number;
  page: number;
  pageSize: number;
}

/** PostgREST's answer when `.range()` starts past the last row. */
const RANGE_NOT_SATISFIABLE = 'PGRST103';

/**
 * TRZ-522 · one page of the shipper's "All Invoices" list, with the total counted in the database. The list used to
 * be a `.limit(10)` "recent invoices" preview, so a shipper with more than ten invoices never saw the rest.
 */
export async function getInvoiceListPage(
  accountId: string,
  paging: InvoiceListPaging,
): Promise<{ invoices: InvoiceWithRelations[]; paging: InvoiceListPagingResult }> {
  const client = getSupabaseServerClient();

  const page = Math.max(1, paging.page);
  const pageSize = Math.min(Math.max(1, paging.pageSize), INVOICE_LIST_MAX_PAGE_SIZE);
  const from = (page - 1) * pageSize;
  const to = from + pageSize - 1;

  const { data: invoicesData, error: invoicesError, count } = await client
    .from('invoices')
    .select(
      `
      *,
      carrier:carriers(*),
      organization:organizations(*),
      currency:currencies(*)
    `,
      { count: 'exact' },
    )
    .eq('account_id', accountId)
    .order('created_at', { ascending: false })
    // Invoices uploaded together can share a created_at; the id keeps the order the same on every request, so an
    // invoice cannot show on two pages or on none.
    .order('id', { ascending: false })
    .range(from, to);

  if (invoicesError) {
    // A page that starts past the last invoice (invoices were deleted since the page was shown): PostgREST refuses
    // it (416) and the error carries no count. Count the invoices and show the last page that has any. The page asked
    // for only ever goes down, so this cannot loop.
    if (invoicesError.code === RANGE_NOT_SATISFIABLE && page > 1) {
      const { count: currentCount, error: countError } = await client
        .from('invoices')
        .select('id', { count: 'exact', head: true })
        .eq('account_id', accountId);

      if (countError) {
        console.error('Error counting invoices:', countError);
        throw new Error('Failed to fetch invoices');
      }

      const lastPageNow = Math.max(1, Math.ceil((currentCount ?? 0) / pageSize));

      return getInvoiceListPage(accountId, {
        page: Math.min(lastPageNow, page - 1),
        pageSize,
      });
    }

    console.error('Error fetching invoices:', invoicesError);
    throw new Error('Failed to fetch invoices');
  }

  const totalCount = count ?? 0;
  const lastPage = Math.max(1, Math.ceil(totalCount / pageSize));

  // A page that starts exactly at the end (the only invoice on the last page was deleted) comes back empty, not as
  // an error: show the last page that has invoices.
  if (page > lastPage) {
    return getInvoiceListPage(accountId, { page: lastPage, pageSize });
  }

  // Get validation results for each invoice
  const invoicesWithDiscrepancies = await Promise.all(
    (invoicesData || []).map(async (invoice) => {
      // Get the latest validation result for this invoice
      const { data: validationResult } = await client
        .from('invoice_validation_results')
        .select('total_discrepancies, total_savings_amount')
        .eq('invoice_id', invoice.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .single();

      return {
        ...invoice,
        discrepancy_count: validationResult?.total_discrepancies || 0,
        discrepancy_amount: validationResult?.total_savings_amount || 0,
      };
    })
  );

  return {
    invoices: invoicesWithDiscrepancies,
    paging: { totalCount, page, pageSize },
  };
}

export async function getInvoiceDashboardData(
  accountId: string,
  paging: InvoiceListPaging = DEFAULT_INVOICE_LIST_PAGING,
): Promise<InvoiceDashboardData> {
  const client = getSupabaseServerClient();

  // Get dashboard summary using our custom function
  const { data: summaryData, error: summaryError } = await client
    .rpc('get_invoice_dashboard_summary', { target_account_id: accountId });

  if (summaryError) {
    console.error('Error fetching dashboard summary:', summaryError);
    throw new Error('Failed to fetch dashboard summary');
  }

  // TRZ-522: one page of the account's invoices, with the total
  const invoiceList = await getInvoiceListPage(accountId, paging);

  const summary = summaryData?.[0] || {
    total_invoices: 0,
    pending_invoices: 0,
    processed_invoices: 0,
    disputed_invoices: 0,
    approved_invoices: 0,
    total_amount: 0,
    discrepancy_count: 0,
    discrepancy_amount: 0,
  };

  return {
    summary,
    recent_invoices: invoiceList.invoices,
    invoice_paging: invoiceList.paging,
  };
}

export async function getInvoices(accountId: string, options?: {
  status?: string;
  carrier?: string;
  limit?: number;
  offset?: number;
}) {
  const client = getSupabaseServerClient();
  
  let query = client
    .from('invoices')
    .select(`
      *,
      carrier:carriers(*),
      organization:organizations(*),
      currency:currencies(*)
    `)
    .eq('account_id', accountId);

  if (options?.status) {
    query = query.eq('status', options.status as any);
  }

  if (options?.carrier) {
    query = query.eq('carrier_id', options.carrier);
  }

  if (options?.limit) {
    query = query.limit(options.limit);
  }

  if (options?.offset) {
    query = query.range(options.offset, options.offset + (options.limit || 10) - 1);
  }

  query = query.order('created_at', { ascending: false });

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching invoices:', error);
    throw new Error('Failed to fetch invoices');
  }

  return data || [];
}

export async function getInvoiceById(invoiceId: string, accountId: string) {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('invoices')
    .select(`
      *,
      carrier:carriers(*),
      organization:organizations(*),
      currency:currencies(*),
      vendor_account:accounts!invoices_vendor_account_id_fkey(
        id,
        name,
        slug,
        picture_url
      ),
      invoice_line_items (
        *,
        charge_code:charge_codes(*)
      ),
      invoice_comments (*),
      invoice_audit_trail (
        id,
        invoice_id,
        table_name,
        record_id,
        action,
        changed_data,
        description,
        timestamp,
        user_id
      ),
      discrepancy_resolutions (
        id,
        line_item_id,
        resolution_type,
        resolved_rate,
        resolution_notes,
        impact_amount,
        status,
        created_at,
        created_by,
        updated_at,
        updated_by
      )
    `)
    .eq('id', invoiceId)
    .eq('account_id', accountId)
    .single();

  if (error) {
    console.error('Error fetching invoice:', error);
    throw new Error('Failed to fetch invoice');
  }

  // Fetch vendor relationship to get the actual vendor business name
  // (vendor_relationships.vendor_name contains the business name like "CEVA FREIGHT AUSTRALIA PTY LTD"
  // while accounts.name may just be derived from email like "ceva_admin")
  let vendorRelationship = null;
  if (data.vendor_account_id) {
    const { data: vrData } = await client
      .from('vendor_relationships')
      .select('id, vendor_name, vendor_tax_id')
      .eq('shipper_account_id', accountId)
      .eq('vendor_account_id', data.vendor_account_id)
      .eq('vendor_status', 'active')
      .maybeSingle();
    vendorRelationship = vrData;
  }

  // Also fetch validation summary
  const { data: validationSummary } = await client
    .rpc('get_invoice_validation_summary', {
      p_invoice_id: invoiceId,
    });

  // Enrich audit trail with user information (admin-client lookup; see
  // enrichAuditTrailWithUsers for the RLS rationale).
  const enrichedAuditTrail = await enrichAuditTrailWithUsers(
    data.invoice_audit_trail || [],
  );

  return {
    ...data,
    invoice_audit_trail: enrichedAuditTrail,
    vendor_relationship: vendorRelationship,
    validation_summary: validationSummary?.[0] || null
  };
}

/**
 * Get invoice by ID for LSP users.
 * This function fetches an invoice without account_id restriction but includes
 * the shipper account information. Access control must be verified before calling.
 * Use canLspAccessInvoice() to verify access before calling this function.
 */
export async function getInvoiceByIdForLsp(invoiceId: string) {
  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('invoices')
    .select(`
      *,
      carrier:carriers(*),
      organization:organizations(*),
      currency:currencies(*),
      account:accounts!invoices_account_id_fkey(
        id,
        name,
        slug
      ),
      invoice_line_items (
        *,
        charge_code:charge_codes(*)
      ),
      invoice_comments (*),
      invoice_audit_trail (
        id,
        invoice_id,
        table_name,
        record_id,
        action,
        changed_data,
        description,
        timestamp,
        user_id
      ),
      discrepancy_resolutions (
        id,
        line_item_id,
        resolution_type,
        resolved_rate,
        resolution_notes,
        impact_amount,
        status,
        created_at,
        created_by,
        updated_at,
        updated_by
      )
    `)
    .eq('id', invoiceId)
    .single();

  if (error) {
    console.error('Error fetching invoice for LSP:', error);
    throw new Error('Failed to fetch invoice');
  }

  // Also fetch validation summary
  const { data: validationSummary } = await client
    .rpc('get_invoice_validation_summary', {
      p_invoice_id: invoiceId,
    });

  // Enrich audit trail with user information (admin-client lookup; see
  // enrichAuditTrailWithUsers for the RLS rationale).
  const enrichedAuditTrail = await enrichAuditTrailWithUsers(
    data.invoice_audit_trail || [],
  );

  return {
    ...data,
    invoice_audit_trail: enrichedAuditTrail,
    validation_summary: validationSummary?.[0] || null
  };
}
