'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getRateCardStats, getRateCards } from '../../rate-cards/_lib/server/rate-card-actions';

export interface DashboardRateCardStats {
  total: number;
  active: number;
  pending: number;
  expired: number;
}

export interface DashboardRecentRateCard {
  id: string;
  rate_card_name: string | null;
  approval_status: string | null;
  effective_from: string | null;
  effective_to: string | null;
  created_at: string | null;
  transport_mode_id: string | null;
  transport_mode_name: string | null;
  base_currency: string | null;
  lane_pair_count: number;
  origin_location: string | null;
  destination_location: string | null;
}

export interface DashboardInvoiceStats {
  total_invoices: number;
  pending_invoices: number;
  processed_invoices: number;
  disputed_invoices: number;
  approved_invoices: number;
  total_amount: number;
  discrepancy_count: number;
  discrepancy_amount: number;
}

export interface DashboardRecentInvoice {
  id: string;
  invoice_number: string | null;
  status: string | null;
  total_amount: number | null;
  currency_code: string | null;
  vendor_name: string | null;
  validation_confidence: number | null;
  created_at: string | null;
}

export interface DashboardVendorStats {
  total: number;
  active: number;
  pending: number;
}

export interface DashboardValidationStats {
  total_validated: number;
  pass_count: number;
  fail_count: number;
  pass_rate: number;
  total_discrepancies: number;
  total_savings_identified: number;
  avg_validation_duration_ms: number;
  pending_rate_card_count: number;
}

export interface DiscrepancyTypeBreakdown {
  discrepancy_type: string;
  count: number;
  total_amount: number;
}

export interface DashboardData {
  rateCardStats: DashboardRateCardStats;
  recentRateCards: DashboardRecentRateCard[];
  invoiceStats: DashboardInvoiceStats;
  recentInvoices: DashboardRecentInvoice[];
  vendorStats: DashboardVendorStats;
  validationStats: DashboardValidationStats;
  topDiscrepancyTypes: DiscrepancyTypeBreakdown[];
}

/**
 * Load all dashboard data in parallel for efficiency
 */
export async function loadDashboardData(
  accountId: string,
  accountType: 'lsp' | 'shipper'
): Promise<DashboardData> {
  const [rateCardStats, recentRateCards, invoiceData, vendorStats, validationStats] = await Promise.all([
    loadRateCardStats(accountId, accountType),
    loadRecentRateCards(accountId, accountType),
    loadInvoiceData(accountId),
    loadVendorStats(accountId, accountType),
    loadValidationStats(accountId),
  ]);

  return {
    rateCardStats,
    recentRateCards,
    invoiceStats: invoiceData.stats,
    recentInvoices: invoiceData.recentInvoices,
    vendorStats,
    validationStats: validationStats.stats,
    topDiscrepancyTypes: validationStats.topDiscrepancyTypes,
  };
}

/**
 * Get rate card statistics for dashboard - reuses existing getRateCardStats function
 */
async function loadRateCardStats(
  accountId: string,
  accountType: 'lsp' | 'shipper'
): Promise<DashboardRateCardStats> {
  try {
    // Reuse the existing getRateCardStats function from rate-card-actions
    // This handles all the complex logic for LSP, shipper, and vendor views
    const stats = await getRateCardStats(accountId);
    return stats;
  } catch (error) {
    console.error('Error loading rate card stats:', error);
    return { total: 0, active: 0, pending: 0, expired: 0 };
  }
}

/**
 * Get recent rate cards for dashboard list - reuses existing getRateCards function
 * Limited to 10 most recent rate cards
 */
async function loadRecentRateCards(
  accountId: string,
  accountType: 'lsp' | 'shipper'
): Promise<DashboardRecentRateCard[]> {
  try {
    // Reuse the existing getRateCards function from rate-card-actions
    // This handles all the complex logic for LSP, shipper, and vendor views
    // Uses page_size=10 and page=1 to get the 10 most recent
    const response = await getRateCards(accountId, {
      page: 1,
      page_size: 10,
    });

    // Map the response to DashboardRecentRateCard format
    // The function returns rate_cards array
    return response.rate_cards.map(rc => {
      // Get transport mode name from the joined data
      const transportMode = rc.transport_mode as { id: string; transport_mode: string; description?: string | null } | null;
      const transportModeName = transportMode?.transport_mode || null;

      return {
        id: rc.id,
        rate_card_name: rc.rate_card_name || null,
        approval_status: (rc as { approval_status?: string }).approval_status || null,
        effective_from: rc.effective_from ? String(rc.effective_from) : null,
        effective_to: rc.effective_to ? String(rc.effective_to) : null,
        created_at: rc.created_at || null,
        transport_mode_id: (rc as { transport_mode_id?: string }).transport_mode_id || null,
        transport_mode_name: transportModeName,
        base_currency: rc.base_currency || null,
        lane_pair_count: rc.lane_pairs_count || 0,
        origin_location: null, // Not available in the list response
        destination_location: null, // Not available in the list response
      };
    });
  } catch (error) {
    console.error('Error loading recent rate cards:', error);
    return [];
  }
}

/**
 * Get invoice statistics and recent invoices for dashboard
 */
async function loadInvoiceData(accountId: string): Promise<{
  stats: DashboardInvoiceStats;
  recentInvoices: DashboardRecentInvoice[];
}> {
  const client = getSupabaseServerClient();

  // Get invoice summary using RPC function
  const { data: summaryData, error: summaryError } = await client
    .rpc('get_invoice_dashboard_summary', { target_account_id: accountId });

  if (summaryError) {
    console.error('Error fetching invoice summary:', summaryError);
  }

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

  // Get recent invoices with vendor info via organization
  const { data: invoicesData, error: invoicesError } = await client
    .from('invoices')
    .select(`
      id,
      invoice_number,
      status,
      total_amount,
      created_at,
      currency:currencies(currency_code),
      organization:organizations(org_name)
    `)
    .eq('account_id', accountId)
    .order('created_at', { ascending: false })
    .limit(5);

  if (invoicesError) {
    console.error('Error fetching recent invoices:', invoicesError);
  }

  // Get validation confidence for recent invoices
  const invoiceIds = invoicesData?.map(inv => inv.id) || [];
  let validationResults: Array<{ invoice_id: string; overall_confidence_score: number | null }> = [];

  if (invoiceIds.length > 0) {
    const { data: valData } = await client
      .from('invoice_validation_results')
      .select('invoice_id, overall_confidence_score')
      .in('invoice_id', invoiceIds)
      .order('created_at', { ascending: false });

    validationResults = valData || [];
  }

  // Map validation results by invoice ID (take the latest)
  const validationByInvoice: Record<string, number | null> = {};
  for (const val of validationResults) {
    if (!(val.invoice_id in validationByInvoice)) {
      validationByInvoice[val.invoice_id] = val.overall_confidence_score;
    }
  }

  const recentInvoices: DashboardRecentInvoice[] = (invoicesData || []).map(inv => {
    // Handle the nested relations safely
    const currency = inv.currency as { currency_code: string } | null;
    const organization = inv.organization as { org_name: string } | null;

    return {
      id: inv.id,
      invoice_number: inv.invoice_number,
      status: inv.status,
      total_amount: inv.total_amount,
      currency_code: currency?.currency_code || null,
      vendor_name: organization?.org_name || null,
      validation_confidence: validationByInvoice[inv.id] || null,
      created_at: inv.created_at,
    };
  });

  return {
    stats: summary,
    recentInvoices,
  };
}

/**
 * Get vendor/supplier statistics
 */
async function loadVendorStats(
  accountId: string,
  accountType: 'lsp' | 'shipper'
): Promise<DashboardVendorStats> {
  const client = getSupabaseServerClient();

  // Both reads go through the functions that check the caller's seat on the account and then read
  // public.shipper_lsp_connections as its owner. The view itself reads as the signed-in user, which shows a member
  // only the connections the underlying policies admit to that member, so a count taken straight from it would
  // be lower than the list on the Vendors page.
  if (accountType === 'shipper') {
    // For shippers, count their LSP connections (vendors)
    const { data: connections, error } = await client.rpc(
      'get_shipper_lsp_connections',
      { p_shipper_account_id: accountId },
    );

    if (error) {
      console.error('Error loading vendor stats:', error);
      return { total: 0, active: 0, pending: 0 };
    }

    const total = connections?.length || 0;
    const active = connections?.filter(c => c.is_active === true).length || 0;
    const pending = connections?.filter(c => c.is_active !== true).length || 0;

    return { total, active, pending };
  } else {
    // For LSPs, count their customer relationships
    const { data: customers, error } = await client.rpc(
      'get_lsp_shipper_connections',
      { p_lsp_account_id: accountId },
    );

    if (error) {
      console.error('Error loading customer stats:', error);
      return { total: 0, active: 0, pending: 0 };
    }

    const total = customers?.length || 0;
    const active = customers?.filter(c => c.is_active === true).length || 0;
    const pending = customers?.filter(c => c.is_active !== true).length || 0;

    return { total, active, pending };
  }
}

/**
 * RPC response row shape for get_validation_stats.
 * Matches the SQL return type; will be superseded by generated types
 * once `pnpm supabase:web:typegen` is run after the migration is applied.
 */
interface ValidationStatsRpcRow {
  total_validated: number;
  pass_count: number;
  fail_count: number;
  pass_rate: number;
  total_discrepancies: number;
  total_savings_identified: number;
  avg_validation_duration_ms: number;
  pending_rate_card_count: number;
}

/**
 * RPC response row shape for get_top_discrepancy_types.
 */
interface DiscrepancyTypeRpcRow {
  discrepancy_type: string;
  count: number;
  total_amount: number;
}

/**
 * Load validation statistics by calling the get_validation_stats and
 * get_top_discrepancy_types RPCs in parallel.
 */
export async function loadValidationStats(accountId: string): Promise<{
  stats: DashboardValidationStats;
  topDiscrepancyTypes: DiscrepancyTypeBreakdown[];
}> {
  const client = getSupabaseServerClient();

  const defaultStats: DashboardValidationStats = {
    total_validated: 0,
    pass_count: 0,
    fail_count: 0,
    pass_rate: 0,
    total_discrepancies: 0,
    total_savings_identified: 0,
    avg_validation_duration_ms: 0,
    pending_rate_card_count: 0,
  };

  try {
    // Cast RPC names to satisfy the type checker until types are regenerated.
    // After running `pnpm supabase:web:typegen` these casts can be removed.
    const [statsResult, discrepancyResult] = await Promise.all([
      client.rpc('get_validation_stats' as any, { p_account_id: accountId } as any),
      client.rpc('get_top_discrepancy_types' as any, { p_account_id: accountId, p_limit: 5 } as any),
    ]);

    if (statsResult.error) {
      console.error('Error fetching validation stats:', statsResult.error);
    }

    if (discrepancyResult.error) {
      console.error('Error fetching top discrepancy types:', discrepancyResult.error);
    }

    const statsData = statsResult.data as ValidationStatsRpcRow[] | null;
    const statsRow = statsData?.[0];
    const stats: DashboardValidationStats = statsRow
      ? {
          total_validated: Number(statsRow.total_validated) || 0,
          pass_count: Number(statsRow.pass_count) || 0,
          fail_count: Number(statsRow.fail_count) || 0,
          pass_rate: Number(statsRow.pass_rate) || 0,
          total_discrepancies: Number(statsRow.total_discrepancies) || 0,
          total_savings_identified: Number(statsRow.total_savings_identified) || 0,
          avg_validation_duration_ms: Number(statsRow.avg_validation_duration_ms) || 0,
          pending_rate_card_count: Number(statsRow.pending_rate_card_count) || 0,
        }
      : defaultStats;

    const discrepancyData = discrepancyResult.data as DiscrepancyTypeRpcRow[] | null;
    const topDiscrepancyTypes: DiscrepancyTypeBreakdown[] = (discrepancyData || []).map(
      (row) => ({
        discrepancy_type: row.discrepancy_type,
        count: Number(row.count) || 0,
        total_amount: Number(row.total_amount) || 0,
      })
    );

    return { stats, topDiscrepancyTypes };
  } catch (error) {
    console.error('Error loading validation stats:', error);
    return { stats: defaultStats, topDiscrepancyTypes: [] };
  }
}
