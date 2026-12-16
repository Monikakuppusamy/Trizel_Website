'use server';

import { boundedSearchTerm, filterContains, filterUuid } from '~/lib/postgrest-filter';
import { revalidatePath } from 'next/cache';

// Helper function to format dates for database storage without timezone issues
// Accepts both Date objects and pre-formatted YYYY-MM-DD strings (from client-side formatting)
function formatDateForDatabase(date: Date | string): string {
  // If already a string (pre-formatted on client side), pass through
  if (typeof date === 'string') return date;
  // Get the date components in local timezone
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  // Return as YYYY-MM-DD format to preserve the local date
  return `${year}-${month}-${day}`;
}

import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { parseDateFromDatabase } from '~/lib/utils/date-format';
import type { Database } from '~/lib/database.types';
import { type KeysetQuery, fetchAllRows } from '~/lib/server/fetch-all-rows';
import { ExchangeRateService } from './exchange-rate-service';
import { getCachedAccountType } from './get-cached-account-type';
import {
  isUsableRate,
  needsRateLookup,
  resolveChargeConversion,
} from '../charge-currency-conversion';

import type {
  BulkImportResult,
  BulkImportRow,
  PickerCarrier,
  ChargeCode,
  ContainerSize,
  ContainerType,
  Currency,
  RateCard,
  RateCardChargeFormData,
  RateCardDetailResponse,
  RateCardFilters,
  RateCardFormData,
  RateCardLanePairFormData,
  RateCardListResponse,
  ServiceType
} from '../types';

import { bulkImportRateCards as bulkImportRateCardsFixed } from './rate-card-bulk-import-fixed';
import { assertRateCardAccess, assertRateCardUploadAccess } from '~/lib/server/assert-access';

// Helper to resolve account slug to UUID
export async function getAccountIdBySlug(accountSlug: string): Promise<string> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();
  if (error || !data) {
    throw new Error('Account not found');
  }
  return data.id;
}

// ===== LSP FILTERING =====

export async function getLSPsForFilter(accountId: string): Promise<Array<{
  id: string;
  name: string;
  picture_url?: string;
  rate_card_count: number;
}>> {
  const supabase = getSupabaseServerClient();

  try {
    // Get account type (cached — shared across the rate-card read path)
    const accountType = await getCachedAccountType(accountId);

    if (accountType !== 'shipper') {
      return []; // LSP filtering is only for shipper accounts
    }
    
    // Get current user's accounts
    const { data: { user } } = await supabase.auth.getUser();
    const { data: personalAccount } = await supabase
      .from('accounts')
      .select('id')
      .eq('primary_owner_user_id', user?.id || '')
      .eq('is_personal_account', true)
      .single();
    
    // Get assigned rate cards (LSP-submitted)
    const { data: assignments } = await supabase
      .from('rate_card_customer_assignments')
      .select('rate_card_id')
      .or(`customer_account_id.eq.${filterUuid(accountId)}${personalAccount ? `,customer_account_id.eq.${personalAccount.id}` : ''}`)
      .eq('is_active', true);

    const assignedIds = assignments?.map(a => a.rate_card_id) || [];

    // Also include vendor-uploaded rate cards that belong to this account
    const { data: vendorRateCards } = await supabase
      .from('rate_cards')
      .select('id')
      .eq('account_id', accountId)
      .not('vendor_relationship_id', 'is', null)
      .in('approval_status', ['submitted', 'pending_approval', 'approved']);

    const vendorIds = vendorRateCards?.map(rc => rc.id) || [];
    const allIds = [...new Set([...assignedIds, ...vendorIds])];

    if (allIds.length === 0) {
      return [];
    }

    // Get rate cards with their LSP info
    const { data: rateCards } = await supabase
      .from('rate_cards')
      .select(`
        id,
        vendor_account_id,
        vendor_account:vendor_account_id (
          id,
          name,
          picture_url,
          account_type
        )
      `)
      .in('id', allIds)
      .not('vendor_account_id', 'is', null);
    
    if (!rateCards || rateCards.length === 0) {
      return [];
    }
    
    // Group by LSP and count
    const lspMap = new Map<string, {
      id: string;
      name: string;
      picture_url?: string;
      count: number;
    }>();
    
    rateCards.forEach((rc: any) => {
      if (rc.vendor_account && rc.vendor_account.account_type === 'lsp') {
        const lspId = rc.vendor_account.id;
        const existing = lspMap.get(lspId);

        if (existing) {
          existing.count++;
        } else {
          lspMap.set(lspId, {
            id: lspId,
            name: rc.vendor_account.name,
            picture_url: rc.vendor_account.picture_url || undefined,
            count: 1
          });
        }
      }
    });
    
    // Convert to array and sort by name
    return Array.from(lspMap.values())
      .map(lsp => ({
        id: lsp.id,
        name: lsp.name,
        picture_url: lsp.picture_url,
        rate_card_count: lsp.count
      }))
      .sort((a, b) => a.name.localeCompare(b.name));
    
  } catch (error) {
    console.error('Error fetching LSPs for filter:', error);
    return [];
  }
}

// Get origins for filter
export async function getOriginsForFilter(accountId: string): Promise<Array<{ id: string; name: string }>> {
  const client = getSupabaseServerClient();
  
  try {
    const { data, error } = await client
      .from('rate_card_lane_pairs')
      .select('origin_location_code')
      .eq('account_id', accountId)
      .not('origin_location_code', 'is', null)
      .order('origin_location_code');
    
    if (error) throw error;
    
    // Deduplicate origins
    const uniqueOrigins = [...new Set(data?.map(item => item.origin_location_code).filter((id): id is string => Boolean(id)))];

    return uniqueOrigins.map((origin) => ({
      id: origin,
      name: origin
    }));
  } catch (error) {
    console.error('Error fetching origins for filter:', error);
    return [];
  }
}

// Get destinations for filter
export async function getDestinationsForFilter(accountId: string): Promise<Array<{ id: string; name: string }>> {
  const client = getSupabaseServerClient();
  
  try {
    const { data, error } = await client
      .from('rate_card_lane_pairs')
      .select('delivery_location_code')
      .eq('account_id', accountId)
      .not('delivery_location_code', 'is', null)
      .order('delivery_location_code');
    
    if (error) throw error;
    
    // Deduplicate destinations
    const uniqueDestinations = [...new Set(data?.map(item => item.delivery_location_code).filter((id): id is string => Boolean(id)))];
    
    return uniqueDestinations.map((dest) => ({
      id: dest,
      name: dest
    }));
  } catch (error) {
    console.error('Error fetching destinations for filter:', error);
    return [];
  }
}

// Get ports for filter (POL and POD)
export async function getPortsForFilter(accountId: string): Promise<Array<{ id: string; name: string; type: 'POL' | 'POD' }>> {
  const client = getSupabaseServerClient();
  
  try {
    const { data, error } = await client
      .from('rate_card_lane_pairs')
      .select('port_of_loading_code, port_of_discharge_code')
      .eq('account_id', accountId);
    
    if (error) throw error;
    
    // Collect unique POLs and PODs
    const polSet = new Set<string>();
    const podSet = new Set<string>();
    
    data?.forEach(item => {
      if (item.port_of_loading_code) polSet.add(item.port_of_loading_code);
      if (item.port_of_discharge_code) podSet.add(item.port_of_discharge_code);
    });
    
    const ports: Array<{ id: string; name: string; type: 'POL' | 'POD' }> = [];
    
    // Add POLs
    Array.from(polSet).sort().forEach(pol => {
      ports.push({ id: pol, name: pol, type: 'POL' });
    });
    
    // Add PODs
    Array.from(podSet).sort().forEach(pod => {
      ports.push({ id: pod, name: pod, type: 'POD' });
    });
    
    return ports;
  } catch (error) {
    console.error('Error fetching ports for filter:', error);
    return [];
  }
}

// Get container types for filter
export async function getContainerTypesForFilter(accountId: string): Promise<Array<{ id: string; name: string }>> {
  const client = getSupabaseServerClient();

  try {
    // Query lane pairs with container type info
    const { data, error } = await client
      .from('rate_card_lane_pairs')
      .select('container_type_id, container_size_id')
      .eq('account_id', accountId)
      .not('container_type_id', 'is', null);

    if (error) {
      console.error('Error querying lane pairs for container types:', error);
      throw error;
    }

    if (!data || data.length === 0) {
      return [];
    }

    // Get unique container type IDs
    const containerTypeIds = [...new Set(data.map(d => d.container_type_id).filter((id): id is string => Boolean(id)))];
    const containerSizeIds = [...new Set(data.map(d => d.container_size_id).filter((id): id is string => Boolean(id)))];

    if (containerTypeIds.length === 0) {
      return [];
    }

    // Fetch container types
    const { data: containerTypes, error: typesError } = await client
      .from('container_types')
      .select('id, container_type')
      .in('id', containerTypeIds);

    if (typesError) {
      console.error('Error fetching container types:', typesError);
      throw typesError;
    }

    // Fetch container sizes if any
    let containerSizes: Array<{ id: string; container_size: string }> = [];
    if (containerSizeIds.length > 0) {
      const { data: sizes, error: sizesError } = await client
        .from('container_sizes')
        .select('id, container_size')
        .in('id', containerSizeIds);

      if (!sizesError && sizes) {
        containerSizes = sizes as any;
      }
    }

    // Create a map for quick size lookup
    const sizeMap = new Map(containerSizes.map(s => [s.id, s.container_size]));

    // Create unique container types with size info
    const containerTypesMap = new Map<string, { id: string; name: string }>();

    data.forEach(item => {
      if (item.container_type_id) {
        const containerType = containerTypes?.find(ct => ct.id === item.container_type_id);
        if (containerType) {
          const sizeName = item.container_size_id ? sizeMap.get(item.container_size_id) : null;
          const displayName = sizeName
            ? `${sizeName} ${containerType.container_type}`
            : containerType.container_type;

          // Use container_type_id as key to avoid duplicates
          if (!containerTypesMap.has(containerType.id)) {
            containerTypesMap.set(containerType.id, {
              id: containerType.id,
              name: displayName
            });
          }
        }
      }
    });

    return Array.from(containerTypesMap.values()).sort((a, b) => a.name.localeCompare(b.name));
  } catch (error) {
    console.error('Error fetching container types for filter:', error);
    return [];
  }
}

// ===== SAMPLE RATE CARDS IMPORT =====

export async function importSampleRateCards(accountSlug: string): Promise<{
  success: boolean;
  imported: number;
  errors: string[];
}> {
  const supabase = getSupabaseServerClient();
  
  try {
    // Get account ID
    const accountId = await getAccountIdBySlug(accountSlug);
    
    // Call the database function to import sample rate cards
    const { data, error } = await supabase
      .rpc('import_sample_rate_cards_for_account' as any, {
        p_account_id: accountId
      })
      .single();

    if (error) {
      console.error('Error importing sample rate cards:', error);
      return {
        success: false,
        imported: 0,
        errors: [error.message]
      };
    }

    // Revalidate the rate cards page
    revalidatePath(`/home/${accountSlug}/rate-cards`);

    const result = data as Record<string, any> | null;
    return {
      success: true,
      imported: result?.imported_count || 0,
      errors: result?.errors || []
    };
  } catch (error) {
    console.error('Error in importSampleRateCards:', error);
    return {
      success: false,
      imported: 0,
      errors: [error instanceof Error ? error.message : 'Unknown error occurred']
    };
  }
}

// ===== RATE CARD STATS =====

export async function getRateCardStats(accountId: string): Promise<{
  total: number;
  active: number;
  pending: number;
  expired: number;
}> {
  const supabase = getSupabaseServerClient();

  // Check if this is a shipper account (cached — shared across the rate-card read path)
  const accountType = await getCachedAccountType(accountId);

  // Get current user
  const { data: { user } } = await supabase.auth.getUser();

  // Get user's personal account (for vendor check)
  const { data: personalAccount } = await supabase
    .from('accounts')
    .select('id')
    .eq('primary_owner_user_id', user?.id || '')
    .eq('is_personal_account', true)
    .single();

  // Check if user has a vendor relationship with this shipper account
  let vendorRelationship = null;
  if (personalAccount && accountType === 'shipper') {
    const { data: vr } = await supabase
      .from('vendor_relationships')
      .select('id, vendor_account_id')
      .eq('vendor_account_id', personalAccount.id)
      .eq('shipper_account_id', accountId)
      .eq('vendor_status', 'active')
      .single();
    vendorRelationship = vr;
  }

  const isVendorViewing = !!vendorRelationship;

  let query = supabase
    .from('rate_cards')
    .select('id, created_at, is_active, approval_status, account_id, vendor_account_id, effective_from, effective_to, vendor_relationship_id');

  if (isVendorViewing && personalAccount) {
    // For vendors viewing shipper accounts, show their own rate cards (including drafts)
    // Show rate cards created by this vendor OR assigned to vendor's account
    query = query.or(
      `vendor_relationship_id.eq.${vendorRelationship!.id},` +
      `and(vendor_account_id.eq.${personalAccount.id},approval_status.neq.draft)`
    );
  } else if (accountType === 'shipper') {
    // For shipper accounts, exclude draft cards (they shouldn't see vendor's work in progress)
    query = query
      .eq('account_id', accountId)
      .neq('approval_status', 'draft');
  } else {
    // For LSP accounts, we need to count both:
    // 1. Rate cards where account_id = LSP account (LSP's own rate cards)
    // 2. Rate cards where vendor_account_id = LSP account (rate cards from when they were a vendor)
    query = query.or(`account_id.eq.${filterUuid(accountId)},vendor_account_id.eq.${filterUuid(accountId)}`);
  }

  const { data, error } = await query;

  if (error) {
    console.error('Error fetching rate card stats:', error);
    return { total: 0, active: 0, pending: 0, expired: 0 };
  }

  const stats = { total: 0, active: 0, pending: 0, expired: 0 };
  const now = new Date();

  (data || []).forEach((rateCard) => {
    stats.total++;
    
    // Categorize based on approval status
    if (rateCard.approval_status === 'draft' || 
        rateCard.approval_status === 'pending_approval' || 
        rateCard.approval_status === 'submitted' ||
        rateCard.approval_status === 'under_review') {
      stats.pending++;
    } else if (rateCard.approval_status === 'rejected') {
      stats.expired++; // Count rejected as expired
    } else if (rateCard.approval_status === 'approved') {
      // Check if the approved card is currently active based on dates
      const effectiveFrom = rateCard.effective_from ? (parseDateFromDatabase(rateCard.effective_from) ?? null) : null;
      const effectiveTo = rateCard.effective_to ? (parseDateFromDatabase(rateCard.effective_to) ?? null) : null;
      
      if (effectiveFrom && effectiveFrom > now) {
        // Future rate card
        stats.pending++;
      } else if (effectiveTo && effectiveTo < now) {
        // Past effective date
        stats.expired++;
      } else if (rateCard.is_active === false) {
        // Manually deactivated
        stats.expired++;
      } else {
        // Currently active
        stats.active++;
      }
    } else {
      // Any other status goes to expired
      stats.expired++;
    }
  });

  return stats;
}

// ===== RATE CARD CRUD OPERATIONS =====

export async function getRateCards(accountId: string, filters: RateCardFilters = {}): Promise<RateCardListResponse> {
  const supabase = getSupabaseServerClient();
  const {
    search,
    status,
    page = 1,
    page_size = 10
  } = filters;
  const customer = (filters as any).customer;

  // Check if this is an LSP account
  const { data: accountData } = await supabase
    .from('accounts')
    .select('account_type')
    .eq('id', accountId)
    .single();

  const isCustomerScopedLsp =
    accountData?.account_type === 'lsp' &&
    !!customer &&
    customer !== 'all' &&
    customer !== '';

  // When scoping the LSP customer-specific portal, inner-join the
  // rate_card_customer_assignments table so we can filter on
  // customer_account_id/is_active below. Otherwise keep the lighter default
  // select used by every other list context.
  const selectString = isCustomerScopedLsp
    ? `*,
       lane_pairs:rate_card_lane_pairs(count),
       transport_mode:transport_modes(id, transport_mode, description),
       rate_card_customer_assignments!inner(customer_account_id, is_active)`
    : `*,
       lane_pairs:rate_card_lane_pairs(count),
       transport_mode:transport_modes(id, transport_mode, description)`;

  // Cast to any to work around PostgREST's literal-string parser, which cannot
  // evaluate a ternary of two string literals at the type level. Row shape is
  // still validated at runtime and coerced via `as unknown as RateCard[]` below.
  let query = supabase
    .from('rate_cards')
    .select(selectString as any, { count: 'exact' });

  // For LSP accounts, show rate cards where vendor_account_id = LSP account
  // For shipper accounts, show rate cards where account_id = shipper account
  if (accountData?.account_type === 'lsp') {
    // Apply customer filter if provided
    if (customer && customer !== 'all' && customer !== '') {
      // Customer-specific LSP portal: show the LSP's own rate cards
      // (account_id = accountId) that are assigned to the selected customer
      // via rate_card_customer_assignments.
      query = query
        .eq('account_id', accountId)
        .eq('rate_card_customer_assignments.customer_account_id', customer)
        .eq('rate_card_customer_assignments.is_active', true);
    } else {
      // For LSP, show both their own rate cards and rate cards from when they were a vendor
      query = query.or(`account_id.eq.${filterUuid(accountId)},vendor_account_id.eq.${filterUuid(accountId)}`);
    }
  } else {
    // For shippers, only show rate cards for their account
    query = query.eq('account_id', accountId);
  }
    
  query = query.order('created_at', { ascending: false });

  // Apply filters
  if (search && boundedSearchTerm(search)) {
    query = query.or(`rate_card_name.ilike.${filterContains(search)},comments.ilike.${filterContains(search)}`);
  }

  // Apply pagination
  const from = (page - 1) * page_size;
  const to = from + page_size - 1;
  query = query.range(from, to);

  const { data, error, count } = await query;

  if (error) {
    throw new Error(`Failed to fetch rate cards: ${error.message}`);
  }

  // Cast to any[] because the conditional select string above forces the
  // PostgREST type inferer to fall back to GenericStringError. Row shape is
  // validated at runtime and coerced via `as unknown as RateCard[]` below.
  const rows = (data || []) as any[];

  return {
    rate_cards: rows.map((rc) => {
      return {
        ...rc,
        is_active: rc.is_active ?? true,
        last_modified: rc.updated_at ?? rc.created_at ?? '',
        created_by: rc.created_by ?? undefined,
        updated_by: rc.updated_by ?? undefined,
        lane_pairs_count: (rc.lane_pairs as Array<{ count: number }>)?.[0]?.count || 0,
      };
    }) as unknown as RateCard[],
    total_count: count || 0,
    page,
    page_size,
  };
}

export async function getRateCardById(id: string, accountSlug: string): Promise<RateCardDetailResponse | null> {
  const supabase = getSupabaseServerClient();
  const accountId = await getAccountIdBySlug(accountSlug);
  
  // Check account type
  const { data: account } = await supabase
    .from('accounts')
    .select('account_type')
    .eq('id', accountId)
    .single();

  // First check if the id is a UUID or a rate_card_id string
  let rateCardUuid = id;
  
  // Try to parse as UUID - if it fails, it's likely a rate_card_id string
  const uuidRegex = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!uuidRegex.test(id)) {
    // It's a string rate card ID, find the UUID
    const { data: rateCardLookup, error: lookupError } = await supabase
      .from('rate_cards')
      .select('id')
      .eq('rate_card_id', id)
      .single();
    
    if (lookupError || !rateCardLookup) {
      console.error('Error finding rate card by rate_card_id:', lookupError);
      return null;
    }
    
    rateCardUuid = rateCardLookup.id;
  }

  // Fetch rate card with all related data
  const query = supabase
    .from('rate_cards')
    .select(`
      *,
      carrier:carriers(*),
      transport_mode:transport_modes(*),
      accounts:account_id (
        id,
        name,
        slug,
        picture_url
      ),
      vendor_account:vendor_account_id (
        id,
        name,
        slug,
        picture_url,
        is_personal_account
      ),
      customer:rate_card_customer_assignments(
        customer_account:customer_account_id (
          id,
          name,
          slug,
          picture_url
        )
      ),
      vendor_relationship:vendor_relationship_id (
        id,
        vendor_name,
        vendor_code,
        vendor_account_id,
        shipper_account_id,
        vendor_account:vendor_account_id (
          id,
          name,
          picture_url
        ),
        shipper_account:shipper_account_id (
          id,
          name
        )
      ),
      rate_card_approvals (
        id,
        approver_user_id,
        approver_email,
        approver_name,
        approval_role,
        approval_sequence,
        is_final_approver,
        approval_status,
        created_at,
        approved_at,
        comments
      ),
      rate_card_comments (
        id,
        user_name,
        user_email,
        comment_text,
        comment_type,
        is_internal,
        created_at
      )
    `)
    .eq('id', rateCardUuid);
    
  // Don't filter by account_id here - we'll check permissions after fetching
  const { data: rateCardData, error: rateCardError } = await query.single();

  if (rateCardError || !rateCardData) {
    console.error('Error fetching rate card:', rateCardError);
    return null;
  }
  
  // Fetch vendor account name if vendor_account_id exists but vendor_account is not populated
  let vendorAccountName = null;
  if (rateCardData.vendor_account_id && !rateCardData.vendor_account) {
    // First, use vendor_name from rate_cards if available
    if (rateCardData.vendor_name) {
      vendorAccountName = rateCardData.vendor_name;
    } else {
      // Try to get vendor account name from customer_rate_cards_with_vendor view
      const { data: vendorInfo, error: vendorError } = await supabase
        .from('customer_rate_cards_with_vendor')
        .select('vendor_account_name')
        .eq('id', rateCardUuid)
        .single();

      if (vendorInfo) {
        vendorAccountName = vendorInfo.vendor_account_name;
      } else if (vendorError) {
        console.error('Error fetching vendor info:', vendorError);

        // Fallback: Try direct query to accounts table
        const { data: vendorAccount, error: accountError } = await supabase
          .from('accounts')
          .select('name')
          .eq('id', rateCardData.vendor_account_id)
          .single();

        if (vendorAccount) {
          vendorAccountName = vendorAccount.name;
        }
      }
    }
  }

  // Resolve the best available display name for the vendor/LSP shown on this
  // rate card. accounts.name defaults to the signup email's local-part (see
  // kit.setup_new_user) until a personal account completes company
  // onboarding, so a *personal* vendor_account.name isn't a trustworthy
  // company name (e.g. "agnieszka.ciechanska" instead of "Yusen"). Prefer a
  // human-entered vendor_relationships.vendor_name — including one recorded
  // by a *different* shipper who invited the same vendor account — before
  // falling back to the (possibly personal) account name as a last resort.
  const vendorAccountIsPersonal =
    (rateCardData as any).vendor_account?.is_personal_account === true;
  const relationshipVendorName = (rateCardData as any).vendor_relationship
    ?.vendor_name as string | null | undefined;

  let resolvedVendorName: string | null =
    relationshipVendorName ||
    (!vendorAccountIsPersonal ? (rateCardData as any).vendor_account?.name : null) ||
    vendorAccountName ||
    null;

  if (!resolvedVendorName && rateCardData.vendor_account_id) {
    const { data: namedRelationship } = await supabase
      .from('vendor_relationships')
      .select('vendor_name')
      .eq('vendor_account_id', rateCardData.vendor_account_id)
      .not('vendor_name', 'is', null)
      .limit(1)
      .maybeSingle();

    resolvedVendorName =
      namedRelationship?.vendor_name ||
      (rateCardData as any).vendor_account?.name ||
      null;
  }

  // Check if the current account has access to this rate card
  let hasAccess = false;
  
  if (account?.account_type === 'lsp') {
    // LSP can view their own rate cards or vendor rate cards (direct ownership)
    hasAccess = rateCardData.account_id === accountId || rateCardData.vendor_account_id === accountId;

    // Relaxed vendor fallback: grant access when the authenticated user is a
    // member (any role) of the account whose id equals rate_cards.vendor_account_id.
    // This covers vendor users viewing rate cards under an LSP portal where
    // rate_cards.vendor_account_id is the vendor's own team account (e.g. CIMC),
    // which differs from the LSP accountId.
    if (!hasAccess && rateCardData.vendor_account_id) {
      const { data: vendorMembership } = await supabase
        .from('accounts_memberships')
        .select('user_id')
        .eq('account_id', rateCardData.vendor_account_id)
        .eq('user_id', (await supabase.auth.getUser()).data.user?.id ?? '')
        .maybeSingle();

      if (vendorMembership) {
        hasAccess = true;
      }
    }
  } else if (account?.account_type === 'shipper') {
    // Shipper can view their own rate cards
    if (rateCardData.account_id === accountId) {
      hasAccess = true;
    } else {
      // Check if this rate card is assigned to any account owned by the same user
      // First get the current account's primary owner
      const { data: currentAccount } = await supabase
        .from('accounts')
        .select('primary_owner_user_id')
        .eq('id', accountId)
        .single();
      
      if (currentAccount?.primary_owner_user_id) {
        // Get all accounts owned by this user
        const { data: userAccounts } = await supabase
          .from('accounts')
          .select('id')
          .eq('primary_owner_user_id', currentAccount.primary_owner_user_id);
        
        if (userAccounts && userAccounts.length > 0) {
          const accountIds = userAccounts.map(acc => acc.id);
          
          // Check if rate card is assigned to any of these accounts
          const { data: assignment } = await supabase
            .from('rate_card_customer_assignments')
            .select('id')
            .eq('rate_card_id', rateCardUuid)
            .eq('is_active', true)
            .in('customer_account_id', accountIds)
            .limit(1)
            .maybeSingle();
          
          hasAccess = !!assignment;
        }
      }
    }
  }

  // Vendor-portal fallback: user is a member of the vendor's team account AND
  // the rate card belongs to the current portal. Covers invited-vendor users
  // viewing customer portals whose account_type is not 'lsp'.
  if (!hasAccess && rateCardData.vendor_account_id && rateCardData.account_id === accountId) {
    const { data: { user: portalUser } } = await supabase.auth.getUser();
    const { data: vendorMembership } = await supabase
      .from('accounts_memberships')
      .select('user_id')
      .eq('account_id', rateCardData.vendor_account_id)
      .eq('user_id', portalUser?.id ?? '')
      .maybeSingle();
    if (vendorMembership) {
      hasAccess = true;
    }
  }

  if (!hasAccess) {
    console.error('Access denied to rate card');
    return null;
  }

  // Fetch lane pairs and their charges as TWO flat queries, then stitch them in
  // JS — instead of one query that embedded `charges:rate_card_charges(...)`
  // under every lane pair. That nested embed row-explodes for rate cards with
  // many lane pairs × charges and intermittently hit Postgres statement_timeout
  // (error 57014), which this function turned into `null` → the page rendered
  // notFound() ("this page does not exist") even though the rate card exists.
  // Splitting keeps each query linear so it stays well under the timeout.
  //
  // Lane pairs are scoped by rate_card_id; RLS handles access control. No
  // additional account_id filter — a lane pair's account_id may differ from the
  // rate card's vendor_account_id after account merges/migrations.
  const { data: lanePairsRows, error: lanePairsError } = await supabase
    .from('rate_card_lane_pairs')
    .select(`
      *,
      service_type:service_types(*),
      container_type:container_types(*),
      container_size:container_sizes(*),
      incoterm:inco_terms(*),
      carrier:carriers(*),
      transport_mode:transport_modes(*)
    `)
    .eq('rate_card_id', rateCardUuid)
    .order('created_at', { ascending: true });

  if (lanePairsError) {
    console.error('Error fetching lane pairs:', lanePairsError);
    return null;
  }

  const lanePairIds = (lanePairsRows ?? []).map((lp) => lp.id);

  // Fetch every charge for these lane pairs in flat queries, chunked so a card
  // with a very large number of lane pairs can't overflow the request URL, then
  // group by lane_pair_id. Typed as any[] to match the shape the downstream
  // transform previously consumed from the nested embed.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const chargesByLanePair = new Map<string, any[]>();

  if (lanePairIds.length > 0) {
    const CHUNK_SIZE = 200;

    for (let i = 0; i < lanePairIds.length; i += CHUNK_SIZE) {
      const idChunk = lanePairIds.slice(i, i + CHUNK_SIZE);

      const { data: chargeRows, error: chargesError } = await supabase
        .from('rate_card_charges')
        .select('*, charge_code:charge_codes(*)')
        .in('lane_pair_id', idChunk);

      if (chargesError) {
        // Charges are supplementary — the rate card itself exists and should be
        // viewable. Log and continue rather than 404-ing the whole page.
        console.error('Error fetching rate card charges:', chargesError);
        continue;
      }

      for (const charge of chargeRows ?? []) {
        const key = (charge as { lane_pair_id: string }).lane_pair_id;
        const existing = chargesByLanePair.get(key);
        if (existing) existing.push(charge);
        else chargesByLanePair.set(key, [charge]);
      }
    }
  }

  // Attach charges to each lane pair so the existing transform (lp.charges) is
  // unchanged.
  const lanePairsData = (lanePairsRows ?? []).map((lp) => ({
    ...lp,
    charges: chargesByLanePair.get(lp.id) ?? [],
  }));

  // The approver rows go to the browser without any approver's user id. The screen needs only one fact
  // about each row: may the signed-in user decide it in the app. That is true for the approver the row
  // names by user id, the same test processRateCardApprovalByIdAction applies. A row that names its
  // approver by email only is false for everyone (such a row is decided from the emailed link).
  const { data: { user: viewer } } = await supabase.auth.getUser();
  const approvalRows = ((rateCardData as any).rate_card_approvals ?? []) as Array<
    { approver_user_id?: string | null } & Record<string, unknown>
  >;
  const approvalsForBrowser = approvalRows.map(({ approver_user_id, ...row }) => ({
    ...row,
    can_decide_in_app: !!approver_user_id && !!viewer?.id && approver_user_id === viewer.id,
  }));

  // Transform the data to match our interface
  const transformedRateCard = {
    rate_card: {
      ...rateCardData,
      rate_card_approvals: approvalsForBrowser,
      is_active: rateCardData.is_active ?? true,
      // Ensure vendor_account and customer data are included
      vendor_account: (rateCardData as any).vendor_account,
      customer: (rateCardData as any).customer,
      accounts: (rateCardData as any).accounts,
      // Add vendor_name from various sources (see resolvedVendorName above)
      vendor_name: resolvedVendorName,
      lane_pairs: ((lanePairsData || []).map(lp => ({
        ...lp,
        origin_location_code: lp.origin_location_code ?? undefined,
        delivery_location_code: lp.delivery_location_code ?? undefined,
        carrier_id: lp.carrier_id ?? undefined,
        service_type_id: lp.service_type_id ?? undefined,
        transport_mode_id: lp.transport_mode_id ?? undefined,
        container_type_id: lp.container_type_id ?? '',
        container_size_id: lp.container_size_id ?? '',
        service_type: lp.service_type
          ? {
              ...lp.service_type,
              description: lp.service_type.description ?? undefined,
              is_active: true,
              updated_at: (lp.service_type as { last_modified?: string }).last_modified || new Date().toISOString(),
              created_at: (lp.service_type as { created_at?: string }).created_at || new Date().toISOString(),
            }
          : undefined,
        container_type: lp.container_type
          ? {
              ...lp.container_type,
              description: lp.container_type.description ?? undefined,
              is_active: true,
              created_at: (lp.container_type as { created_at?: string }).created_at || new Date().toISOString(),
              updated_at: (lp.container_type as { last_modified?: string }).last_modified || new Date().toISOString(),
            }
          : undefined,
        container_size: lp.container_size
          ? {
              id: lp.container_size.id,
              container_size: lp.container_size.size_code,
              description: lp.container_size.description ?? undefined,
              is_active: lp.container_size.is_active ?? true,
              created_at: lp.container_size.created_at || new Date().toISOString(),
              updated_at: lp.container_size.updated_at || new Date().toISOString(),
            }
          : undefined,
        transport_mode: lp.transport_mode
          ? {
              id: lp.transport_mode.id,
              transport_mode: lp.transport_mode.transport_mode,
              description: lp.transport_mode.description ?? undefined,
            }
          : undefined,
        incoterms_id: lp.incoterms_id ?? undefined,
        incoterm: lp.incoterm
          ? {
              ...lp.incoterm,
              description: lp.incoterm.description ?? null,
            }
          : undefined,
        transit_time_days: lp.transit_time_days ?? undefined,
        cutoff_time: lp.cutoff_time ?? undefined,
        frequency: lp.frequency ?? undefined,
        demurrage_origin_days: lp.demurrage_origin_days ?? undefined,
        detention_origin_days: lp.detention_origin_days ?? undefined,
        demurrage_destination_days: lp.demurrage_destination_days ?? undefined,
        detention_destination_days: lp.detention_destination_days ?? undefined,
        created_at: lp.created_at || '',
        updated_at: lp.updated_at || '',
        notes: lp.notes ?? undefined,
        created_by: lp.created_by ?? undefined,
        updated_by: lp.updated_by ?? undefined,
        effective_from: parseDateFromDatabase(lp.effective_from) || new Date(),
        effective_to: lp.effective_to ? parseDateFromDatabase(lp.effective_to) : undefined,
        is_active: lp.is_active ?? true,
        charges: Array.isArray(lp.charges)
          ? lp.charges.map(c => ({
              ...c,
              charge_segment: c.charge_segment as 'ORG' | 'PTP' | 'DEST' | 'MGMT',
              charge_code_id: c.charge_code_id ?? undefined,
              unit_of_measurement_id: c.unit_of_measurement_id ?? undefined,
              exchange_rate_to_base: c.exchange_rate_to_base ?? undefined,
              base_currency_amount: c.base_currency_amount ?? undefined,
              minimum_charge: c.minimum_charge ?? undefined,
              maximum_charge: c.maximum_charge ?? undefined,
              apply_per_container: c.apply_per_container ?? undefined,
              is_mandatory: c.is_mandatory ?? undefined,
              is_active: c.is_active ?? true,
              sort_order: c.sort_order ?? undefined,
              created_at: c.created_at || '',
              updated_at: c.updated_at || '',
              created_by: c.created_by ?? undefined,
              updated_by: c.updated_by ?? undefined,
            }))
          : [],
        summary: undefined, // TODO: fetch and add summary data
      })) as any),
    },
  };

  return transformedRateCard as unknown as RateCardDetailResponse;
}

export async function createRateCard(
  accountId: string,
  data: RateCardFormData & { partner_relationship_id?: string }
): Promise<{ success: boolean; id?: string; error?: string }> {
  const supabase = getSupabaseServerClient();

  try {
    // Get current user
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      throw new Error('Not authenticated');
    }

    // TRZ-314: a member of the account, or one of its vendors, before the card reaches the exchange-rate cache.
    await assertRateCardUploadAccess(accountId);
    
    // Determine the target account ID and approval status
    let targetAccountId = accountId;
    let approvalStatus = null;
    
    // Check if the user is a partner or subcontractor in this account
    const { data: membership } = await supabase
      .from('accounts_memberships')
      .select('account_role')
      .eq('user_id', user.id)
      .eq('account_id', accountId)
      .in('account_role', ['partner', 'subcontractor'])
      .single();
    
    if (membership) {
      if (membership.account_role === 'partner' && (data as any).partner_relationship_id) {
        // Partner creating rate card for LSP
        // Keep the target account as the LSP account
        targetAccountId = accountId;
        approvalStatus = 'draft'; // Partner rate cards start as draft
      } else if (membership.account_role === 'subcontractor') {
        // User is a subcontractor - they should create rate cards for their own account
        const { data: subcontractorAccount } = await supabase
          .from('accounts')
          .select('id')
          .eq('primary_owner_user_id', user.id)
          .eq('is_personal_account', true)
          .single();
          
        if (!subcontractorAccount) {
          throw new Error('Subcontractor account not found');
        }
        
        // Create rate card for subcontractor's own account
        targetAccountId = subcontractorAccount.id;
        approvalStatus = 'draft'; // Subcontractor rate cards start as draft
      }
    } else if (data.vendor_relationship_id) {
      // If creating for a customer, get the customer's account ID
      const { data: vendorRelationship, error: vrError } = await supabase
        .from('vendor_relationships')
        .select('shipper_account_id')
        .eq('id', data.vendor_relationship_id)
        .single();
        
      if (vrError || !vendorRelationship) {
        throw new Error('Invalid vendor relationship');
      }
      
      targetAccountId = vendorRelationship.shipper_account_id;
      approvalStatus = 'draft'; // Will need to be submitted for approval
    }

    // Get vendor/partner name if creating a vendor/partner rate card
    let vendorName = null;
    let partnerCode = null;
    
    if ((data as any).partner_relationship_id) {
      // Get partner details
      const { data: partnerRelationship } = await supabase
        .from('partner_relationships')
        .select('partner_code')
        .eq('id', (data as any).partner_relationship_id)
        .single();
      
      const { data: partnerAccount } = await supabase
        .from('accounts')
        .select('name')
        .eq('id', user.id)
        .single();
      
      vendorName = partnerAccount?.name || null;
      partnerCode = partnerRelationship?.partner_code || null;
    } else if (data.vendor_relationship_id) {
      // Get vendor account name for the current user's account
      const { data: vendorAccount } = await supabase
        .from('accounts')
        .select('name')
        .eq('id', accountId)
        .single();

      vendorName = vendorAccount?.name || null;
    }

    // 1. Create the main rate card
    const insertData = {
      account_id: targetAccountId,
      rate_card_id: data.rate_card_id,
      rate_card_name: data.rate_card_name,
      transport_mode_id: data.transport_mode_id,
      base_currency: data.base_currency,
      comments: data.comments,
      vendor_relationship_id: data.vendor_relationship_id || null,
      partner_relationship_id: (data as any).partner_relationship_id || null,
      vendor_name: vendorName, // Set vendor/partner name for easier display
      supplier_code: partnerCode, // Use supplier_code field for partner code
      agreement_type: data.agreement_type || 'spot_rate',
      approval_status: approvalStatus,
      is_active: !data.vendor_relationship_id && !(data as any).partner_relationship_id // Active if internal
    };

    const { data: rateCard, error: rateCardError } = await supabase
      .from('rate_cards')
      .insert(insertData)
      .select('id, transport_mode_id')
      .single();

    if (rateCardError) {
      console.error('createRateCard - Error:', rateCardError);
      throw new Error(`Failed to create rate card: ${rateCardError.message}`);
    }

    const rateCardId = rateCard.id;

    // 2. Create lane pairs and their charges
    for (const lanePairData of data.lane_pairs) {
      const { charges, ...lanePairInsertData } = lanePairData;
      
      // Handle container_size_id for LCL - auto-set to NA if empty
      if (!lanePairInsertData.container_size_id && lanePairInsertData.container_type_id) {
        const { data: containerType } = await supabase
          .from('container_types')
          .select('container_type')
          .eq('id', lanePairInsertData.container_type_id)
          .single();
          
        if (containerType && containerType.container_type === 'lcl') {
          const { data: naSize } = await supabase
            .from('container_sizes')
            .select('id')
            .eq('size_code', 'NA')
            .single();
            
          if (naSize) {
            lanePairInsertData.container_size_id = naSize.id;
          }
        }
      }
      
      // Convert empty strings to null for UUID fields
      const uuidFields = ['carrier_id', 'service_type_id', 'transport_mode_id', 'container_type_id', 'container_size_id', 'incoterms_id'];
      for (const field of uuidFields) {
        if (field in lanePairInsertData && (lanePairInsertData as Record<string, any>)[field] === '') {
          (lanePairInsertData as Record<string, any>)[field] = null;
        }
      }

      const { data: lanePair, error: lanePairError } = await supabase
        .from('rate_card_lane_pairs')
        .insert({
          ...lanePairInsertData,
          account_id: targetAccountId,
          rate_card_id: rateCardId,
          effective_from: lanePairData.effective_from instanceof Date ? formatDateForDatabase(lanePairData.effective_from) : lanePairData.effective_from,
          effective_to: lanePairData.effective_to ? (lanePairData.effective_to instanceof Date ? formatDateForDatabase(lanePairData.effective_to) : lanePairData.effective_to) : null,
          lane_valid_from: lanePairData.lane_valid_from ?
            (lanePairData.lane_valid_from instanceof Date ? formatDateForDatabase(lanePairData.lane_valid_from) : lanePairData.lane_valid_from) :
            formatDateForDatabase(lanePairData.effective_from),
          lane_valid_to: lanePairData.lane_valid_to ?
            (lanePairData.lane_valid_to instanceof Date ? formatDateForDatabase(lanePairData.lane_valid_to) : lanePairData.lane_valid_to) :
            (lanePairData.effective_to ? formatDateForDatabase(lanePairData.effective_to) : null),
        } as any)
        .select('id')
        .single();
      
      if (lanePairError) {
        throw new Error(`Failed to create lane pair: ${lanePairError.message}`);
      }

      const lanePairId = lanePair.id;

      // 3. Create charges for the lane pair
      if (charges && charges.length > 0) {
        const baseCurrency = data.base_currency || 'AUD';
        const exchangeService = new ExchangeRateService();

        const chargeInsertData = await Promise.all(charges.map(async (charge, idx) => {
          const chargeCurrency = charge.charge_currency || baseCurrency;
          const incomingRate = charge.exchange_rate_to_base ?? null;
          const incomingBaseAmount = (charge as any).base_currency_amount ?? null;

          // Look a rate up whenever the charge is not ALREADY CONVERTED. The
          // old condition asked whether a rate was present, which let a charge
          // carrying a rate but no base amount through untouched — and inserted
          // it with base_currency_amount null. See charge-currency-conversion.ts.
          const resolvedRate = needsRateLookup({
            chargeCurrency,
            baseCurrency,
            incomingRate,
            incomingBaseAmount,
          })
            ? await exchangeService.getRate(chargeCurrency, baseCurrency, undefined, targetAccountId)
            : null;

          const {
            exchange_rate_to_base: exchangeRateToBase,
            base_currency_amount: baseCurrencyAmount,
          } = resolveChargeConversion({
            chargeCurrency,
            baseCurrency,
            chargeAmount: charge.charge_amount,
            incomingRate,
            incomingBaseAmount,
            resolvedRate,
          });

          return {
            account_id: targetAccountId,
            lane_pair_id: lanePairId,
            charge_code_id: charge.charge_code_id || null,
            charge_amount: charge.charge_amount,
            charge_currency: charge.charge_currency,
            unit_of_measurement_id: charge.unit_of_measurement_id || null,
            charge_segment: charge.charge_segment,
            uom: charge.uom || null,
            base_charge_code_ids: charge.base_charge_code_ids || null,
            exchange_rate_to_base: exchangeRateToBase,
            base_currency_amount: baseCurrencyAmount,
            minimum_charge: charge.minimum_charge || null,
            maximum_charge: charge.maximum_charge || null,
            apply_per_container: charge.apply_per_container ?? false,
            is_mandatory: charge.is_mandatory ?? false,
            sort_order: charge.sort_order ?? idx + 1,
          };
        }));

        const { error: chargesError } = await supabase
          .from('rate_card_charges')
          .insert(chargeInsertData);

        if (chargesError) {
          throw new Error(`Failed to create charges: ${chargesError.message}`);
        }
      }
    }

    // If created for a customer, rate card is ready for approval submission
    // User will manually submit when ready

    revalidatePath(`/home/${accountId}/rate-cards`);
    return { success: true, id: rateCardId };
  } catch (error) {
    return { success: false, error: (error as Error).message };
  }
}

// Helper function to sync charges for a lane pair
async function syncChargesForLanePair(
  supabase: any,
  lanePairId: string,
  accountId: string,
  charges: any[],
  baseCurrency?: string,
) {
  // Get existing charges
  const { data: existingCharges } = await supabase
    .from('rate_card_charges')
    .select('id')
    .eq('lane_pair_id', lanePairId);

  const existingChargeIds = existingCharges?.map((c: any) => c.id) || [];
  const formChargeIds = charges.filter(c => c.id).map(c => c.id);
  const chargesToDelete = existingChargeIds.filter((id: string) => !formChargeIds.includes(id));

  // Delete removed charges
  if (chargesToDelete.length > 0) {
    // First nullify references in line_item_validations
    await supabase
      .from('line_item_validations')
      .update({ matched_charge_id: null })
      .in('matched_charge_id', chargesToDelete);

    await supabase
      .from('rate_card_charges')
      .delete()
      .in('id', chargesToDelete);
  }

  // Pre-build Set for fast charge existence checks (avoids per-charge DB query)
  const existingChargeIdSet = new Set(existingChargeIds);

  // Compute exchange rates in batch — collect unique currencies first
  const exchangeService = baseCurrency ? new ExchangeRateService() : null;
  const exchangeRateCache = new Map<string, number>();

  if (baseCurrency && exchangeService) {
    // Every charge that is not already converted needs a rate — including one
    // carrying a rate but no base amount. The old filter asked `charges.find()`
    // for whichever charge happened to come FIRST in a currency and skipped the
    // entire currency if that one had a rate, stranding all the others.
    const base = baseCurrency;
    const uniqueCurrencies = new Set(
      charges
        .filter((c) =>
          needsRateLookup({
            chargeCurrency: c.charge_currency || base,
            baseCurrency: base,
            incomingRate: c.exchange_rate_to_base ?? null,
            incomingBaseAmount: c.base_currency_amount ?? null,
          }),
        )
        .map((c) => c.charge_currency || base),
    );
    // Fetch all rates in parallel
    const rateEntries = await Promise.all(
      Array.from(uniqueCurrencies).map(async (currency) => {
        const rate = await exchangeService.getRate(currency, baseCurrency!, undefined, accountId);
        return [currency, rate] as [string, number];
      })
    );
    for (const [currency, rate] of rateEntries) {
      exchangeRateCache.set(currency, rate);
    }
  }

  // Build all charge data objects in memory (no DB calls)
  const chargesToUpdate: Array<{ id: string; data: any }> = [];
  const chargesToInsert: any[] = [];

  for (const [index, charge] of charges.entries()) {
    const isNewCharge = !charge.id || !existingChargeIdSet.has(charge.id);

    const chargeCurrency = charge.charge_currency || baseCurrency;

    // The cache miss used to fall back to `?? 1`, which booked 2,800 USD into
    // an AUD total as 2,800 — a ~40% error that reads as an ordinary number.
    // A miss is now a miss: the charge is left visibly unconverted instead.
    const {
      exchange_rate_to_base: exchangeRateToBase,
      base_currency_amount: baseCurrencyAmount,
    } = resolveChargeConversion({
      chargeCurrency: chargeCurrency ?? '',
      baseCurrency: baseCurrency ?? '',
      chargeAmount: charge.charge_amount,
      incomingRate: charge.exchange_rate_to_base ?? null,
      incomingBaseAmount: charge.base_currency_amount ?? null,
      resolvedRate: chargeCurrency
        ? (exchangeRateCache.get(chargeCurrency) ?? null)
        : null,
    });

    const chargeData: any = {
      account_id: accountId,
      lane_pair_id: lanePairId,
      charge_code_id: charge.charge_code_id || null,
      charge_amount: charge.charge_amount,
      charge_currency: charge.charge_currency,
      unit_of_measurement_id: charge.unit_of_measurement_id || null,
      uom: charge.uom || null,
      charge_segment: charge.charge_segment,
      exchange_rate_to_base: exchangeRateToBase,
      base_currency_amount: baseCurrencyAmount,
      minimum_charge: charge.minimum_charge || null,
      maximum_charge: charge.maximum_charge || null,
      apply_per_container: charge.apply_per_container ?? false,
      is_mandatory: charge.is_mandatory ?? false,
      sort_order: charge.sort_order ?? index + 1,
      is_active: true,
      charge_template_id: charge.charge_template_id || null,
      original_template_id: charge.original_template_id || null,
      is_template_linked: charge.is_template_linked ?? false,
      template_snapshot: charge.template_snapshot || null,
      base_charge_code_ids: charge.base_charge_code_ids || null,
    };

    // Convert empty strings to null for UUID fields
    if (chargeData.charge_code_id === '') chargeData.charge_code_id = null;
    if (chargeData.unit_of_measurement_id === '') chargeData.unit_of_measurement_id = null;

    if (!isNewCharge && charge.id) {
      chargesToUpdate.push({ id: charge.id, data: chargeData });
    } else {
      chargesToInsert.push(chargeData);
    }
  }

  // Batch insert new charges in chunks to avoid statement timeout
  const CHUNK_SIZE = 50;
  if (chargesToInsert.length > 0) {
    for (let i = 0; i < chargesToInsert.length; i += CHUNK_SIZE) {
      const chunk = chargesToInsert.slice(i, i + CHUNK_SIZE);
      const { error } = await supabase
        .from('rate_card_charges')
        .insert(chunk);

      if (error) {
        console.error('Error batch inserting charges:', error);
        throw error;
      }
    }
  }

  // Batch update existing charges in chunks — use upsert with onConflict to do
  // updates without one query per charge.
  if (chargesToUpdate.length > 0) {
    const upsertData = chargesToUpdate.map(({ id, data }) => ({ id, ...data }));
    for (let i = 0; i < upsertData.length; i += CHUNK_SIZE) {
      const chunk = upsertData.slice(i, i + CHUNK_SIZE);
      const { error } = await supabase
        .from('rate_card_charges')
        .upsert(chunk, { onConflict: 'id' });

      if (error) {
        console.error('Error batch upserting charges:', error);
        throw error;
      }
    }
  }
}

export async function updateRateCard(
  id: string,
  accountId: string,
  data: Partial<RateCardFormData>,
): Promise<{ success: boolean; error?: string }> {
  const supabase = getSupabaseServerClient();

  try {
    // Parallelize independent auth checks
    const [{ data: account }, { data: { user } }] = await Promise.all([
      supabase.from('accounts').select('account_type').eq('id', accountId).single(),
      supabase.auth.getUser(),
    ]);

    if (!user) {
      throw new Error('Not authenticated');
    }

    // TRZ-314: the caller's own session reads the card before the update reaches the exchange-rate cache.
    await assertRateCardAccess(id);

    // Update rate card basic info
    const updateData: any = {};

    // Only update fields that are provided
    if (data.rate_card_name !== undefined) updateData.rate_card_name = data.rate_card_name;
    if (data.transport_mode_id !== undefined) updateData.transport_mode_id = data.transport_mode_id;
    if (data.base_currency !== undefined) updateData.base_currency = data.base_currency;
    if (data.comments !== undefined) updateData.comments = data.comments;
    if (data.agreement_type !== undefined) updateData.agreement_type = data.agreement_type;
    updateData.last_modified = new Date().toISOString();
    
    // Parallelize membership check with existingRateCard fetch
    const [{ data: membership }, { data: existingRateCard }] = await Promise.all([
      supabase
        .from('accounts_memberships')
        .select('account_role')
        .eq('user_id', user.id)
        .eq('account_id', accountId)
        .in('account_role', ['subcontractor', 'partner'])
        .single(),
      supabase
        .from('rate_cards')
        .select('account_id, vendor_account_id, vendor_relationship_id, partner_relationship_id, approval_status, vendor_relationship:vendor_relationship_id(vendor_account_id), partner_relationship:partner_relationship_id(partner_user_id)')
        .eq('id', id)
        .single(),
    ]);

    // Rejected rate cards cannot be edited — users must create a new version
    if (existingRateCard?.approval_status === 'rejected') {
      return { success: false, error: 'Rejected rate cards cannot be edited. Please create a new version.' };
    }

    if (membership) {
      if (membership.account_role === 'partner') {
        // User is a partner - verify they can only update their own rate cards
        const { data: partnerRelationship } = await supabase
          .from('partner_relationships')
          .select('id')
          .eq('primary_lsp_account_id', accountId)
          .eq('partner_user_id', user.id)
          .eq('status', 'active')
          .single();
          
        if (!partnerRelationship) {
          throw new Error('Partner relationship not found');
        }
        
        // Verify the rate card belongs to this partner
        const { data: rateCard } = await supabase
          .from('rate_cards')
          .select('partner_relationship_id')
          .eq('id', id)
          .single();
          
        if (!rateCard || rateCard.partner_relationship_id !== partnerRelationship.id) {
          throw new Error('Partners can only update their own rate cards');
        }
      } else if (membership.account_role === 'subcontractor') {
        // User is a subcontractor - verify they can only update their own rate cards
        const { data: rateCard } = await supabase
          .from('rate_cards')
          .select('account_id')
          .eq('id', id)
          .single();
          
        if (!rateCard) {
          throw new Error('Rate card not found');
        }
        
        const { data: subcontractorAccount } = await supabase
          .from('accounts')
          .select('id')
          .eq('primary_owner_user_id', user.id)
          .eq('is_personal_account', true)
          .single();
          
        if (!subcontractorAccount || rateCard.account_id !== subcontractorAccount.id) {
          throw new Error('Subcontractors can only update their own rate cards');
        }
      }
    }

    // Check if current user is a vendor in the shipper account
    let userVendorAccountId: string | null = null;
    if (user && account?.account_type === 'shipper') {
      // First get the user's personal account (vendor account)
      const { data: userAccount } = await supabase
        .from('accounts')
        .select('id')
        .eq('primary_owner_user_id', user.id)
        .eq('is_personal_account', true)
        .single();
        
      if (userAccount) {
        // Check if this user's account is a vendor for the current shipper account
        const { data: vendorRelationship } = await supabase
          .from('vendor_relationships')
          .select('vendor_account_id')
          .eq('shipper_account_id', accountId)
          .eq('vendor_account_id', userAccount.id)
          .maybeSingle();
          
        if (vendorRelationship) {
          userVendorAccountId = vendorRelationship.vendor_account_id;
        }
      }
    }
      
    // Check user's membership in vendor account if applicable
    let userMembershipCheck = null;
    if (userVendorAccountId && user) {
      const { data: membership } = await supabase
        .from('accounts_memberships')
        .select('user_id, account_id')
        .eq('user_id', user.id)
        .eq('account_id', userVendorAccountId)
        .single();
      userMembershipCheck = membership;
    }

    // Build update query based on the rate card type
    let updateQuery = supabase
      .from('rate_cards')
      .update(updateData)
      .eq('id', id);
      
    // Determine the correct authorization check
    let isAuthorized = false;
    
    if (existingRateCard?.partner_relationship_id &&
        membership?.account_role === 'partner') {
      // This is a partner-created rate card, and the current user is the partner
      // Partner can update their own rate card
      isAuthorized = true;
      // The partner relationship check was already done above
    } else if (existingRateCard?.vendor_relationship_id &&
        userVendorAccountId &&
        existingRateCard.vendor_relationship?.vendor_account_id === userVendorAccountId) {
      // This is a vendor-created rate card, and the current user is the vendor
      // No additional filter needed - the vendor can update their own rate card
      isAuthorized = true;
      // Don't add any additional filters - vendor owns this rate card
    } else if (account?.account_type === 'lsp' && !existingRateCard?.partner_relationship_id) {
      // LSP account updating their own rate card (not a partner rate card)
      // LSP rate cards have vendor_account_id set to the LSP's account ID
      updateQuery = updateQuery.eq('vendor_account_id', accountId);
      isAuthorized = true;
    } else if (account?.account_type === 'shipper' && !existingRateCard?.vendor_relationship_id) {
      // Regular shipper account updating their own (non-vendor created) rate cards
      updateQuery = updateQuery.eq('account_id', accountId);
      isAuthorized = true;
    }

    // Execute the update query
    let updatedRateCard: any = null;
    
    // For vendor updates, we need to handle this differently due to RLS
    if (existingRateCard?.vendor_relationship_id &&
        userVendorAccountId &&
        existingRateCard.vendor_relationship?.vendor_account_id === userVendorAccountId) {
      // Vendor update - first do the update without select
      const { data: updateResult, error: updateError } = await updateQuery.select('*');

      if (updateError) {
        console.error('updateRateCard - Database error during vendor update:', updateError);
        throw new Error(`Failed to update rate card: ${updateError.message}`);
      }

      if (!updateResult || updateResult.length === 0) {
        console.error('updateRateCard - No rows updated. This might be an RLS issue.');
        throw new Error('Failed to update rate card. You may not have permission to update this rate card.');
      }

      updatedRateCard = updateResult[0];
    } else {
      // Non-vendor updates can use the normal flow
      const { data: rateCardData, error: rateCardError } = await updateQuery.select('id, transport_mode_id, agreement_type, rate_card_name, base_currency, comments');

      if (rateCardError) {
        console.error('updateRateCard - Database error:', rateCardError);
        throw new Error(`Failed to update rate card: ${rateCardError.message}`);
      }

      if (!rateCardData || rateCardData.length === 0) {
        console.error('updateRateCard - No rate card found or updated');
        console.error('Query details:', {
          rateCardId: id,
          accountType: account?.account_type
        });
        throw new Error('Rate card not found or you do not have permission to update it');
      }

      updatedRateCard = rateCardData[0];
    }

    // Handle lane pairs update if provided
    if (data.lane_pairs && data.lane_pairs.length >= 0) {
      // Pre-compute effective dates from incoming lane pairs and update
      // the rate card FIRST, so the lane validity trigger constraint passes.
      // The trigger checks lane_valid_to <= rate_card.effective_to, so the
      // rate card dates must be updated before lane pairs are written.
      if (data.lane_pairs.length > 0) {
        let earliestFrom: string | null = null;
        let latestTo: string | null = null;

        for (const lp of data.lane_pairs) {
          const lpAny = lp as any;
          const fromDate = lpAny.lane_valid_from
            ? (lpAny.lane_valid_from instanceof Date ? formatDateForDatabase(lpAny.lane_valid_from) : String(lpAny.lane_valid_from))
            : (lpAny.effective_from instanceof Date ? formatDateForDatabase(lpAny.effective_from) : String(lpAny.effective_from));
          const toDate = lpAny.lane_valid_to
            ? (lpAny.lane_valid_to instanceof Date ? formatDateForDatabase(lpAny.lane_valid_to) : String(lpAny.lane_valid_to))
            : (lpAny.effective_to
              ? (lpAny.effective_to instanceof Date ? formatDateForDatabase(lpAny.effective_to) : String(lpAny.effective_to))
              : null);

          if (fromDate && (!earliestFrom || fromDate < earliestFrom)) {
            earliestFrom = fromDate;
          }
          if (toDate && (!latestTo || toDate > latestTo)) {
            latestTo = toDate;
          }
        }

        if (earliestFrom || latestTo) {
          const preUpdateData: Record<string, string> = {};
          if (earliestFrom) preUpdateData.effective_from = earliestFrom;
          if (latestTo) preUpdateData.effective_to = latestTo;

          const { error: preUpdateError } = await supabase
            .from('rate_cards')
            .update(preUpdateData)
            .eq('id', id);

          if (preUpdateError) {
            console.error('Failed to pre-sync rate card dates before lane pair update:', preUpdateError);
          }
        }
      }

      // Get the rate card to find the actual account_id for lane pairs
      const { data: rateCard } = await supabase
        .from('rate_cards')
        .select('account_id, vendor_account_id, vendor_relationship_id')
        .eq('id', id)
        .single();

      // For vendor-submitted rate cards, lane pairs belong to the vendor account.
      // Use vendor_account_id when available, otherwise fall back to rate card's account_id.
      const lanePairAccountId = rateCard?.vendor_account_id || rateCard?.account_id || accountId;

      if (!lanePairAccountId) {
        throw new Error('Could not determine account for lane pairs.');
      }

      // Get existing lane pairs — filter by rate_card_id only (not account_id)
      // to avoid mismatch when vendor_account_id != rate_card.account_id
      const { data: existingLanePairs } = await supabase
        .from('rate_card_lane_pairs')
        .select('id')
        .eq('rate_card_id', id);

      const existingLanePairIds = existingLanePairs?.map(lp => lp.id) || [];
      const formLanePairIds = data.lane_pairs.filter((lp: any) => lp.id).map((lp: any) => lp.id);
      const lanePairsToDelete = existingLanePairIds.filter(id => !formLanePairIds.includes(id));

      // Delete removed lane pairs
      if (lanePairsToDelete.length > 0) {
        // First delete charges for these lane pairs
        const { data: chargesToDelete } = await supabase
          .from('rate_card_charges')
          .select('id')
          .in('lane_pair_id', lanePairsToDelete);

        if (chargesToDelete && chargesToDelete.length > 0) {
          const chargeIds = chargesToDelete.map(c => c.id);
          
          // Nullify references
          await supabase
            .from('line_item_validations')
            .update({ matched_charge_id: null })
            .in('matched_charge_id', chargeIds);

          // Delete charges
          await supabase
            .from('rate_card_charges')
            .delete()
            .in('lane_pair_id', lanePairsToDelete);
        }

        // Delete summaries
        await supabase
          .from('rate_card_summaries')
          .delete()
          .in('lane_pair_id', lanePairsToDelete);

        // Delete lane pairs
        await supabase
          .from('rate_card_lane_pairs')
          .delete()
          .in('id', lanePairsToDelete);
      }

      // Pre-build a Set for fast lane pair existence checks (avoids per-lane DB query)
      const existingLanePairIdSet = new Set(existingLanePairIds);

      // Pre-fetch container type data and NA container size to avoid per-lane queries
      const uniqueContainerTypeIds = [...new Set(
        data.lane_pairs
          .filter((lp: any) => !lp.container_size_id && lp.container_type_id)
          .map((lp: any) => lp.container_type_id)
      )];

      const containerTypeMap = new Map<string, string>();
      let naSizeId: string | null = null;

      if (uniqueContainerTypeIds.length > 0) {
        const { data: containerTypes } = await supabase
          .from('container_types')
          .select('id, container_type')
          .in('id', uniqueContainerTypeIds);

        if (containerTypes) {
          for (const ct of containerTypes) {
            containerTypeMap.set(ct.id, ct.container_type);
          }
        }

        // Only fetch NA size if any container type is LCL
        const hasLcl = containerTypes?.some(ct => ct.container_type === 'lcl');
        if (hasLcl) {
          const { data: naSize } = await supabase
            .from('container_sizes')
            .select('id')
            .eq('size_code', 'NA')
            .single();
          naSizeId = naSize?.id || null;
        }
      }

      // Process each lane pair
      for (const lanePair of data.lane_pairs) {
        // Use pre-built Set for existence check (no DB query per lane)
        const isNewLanePair = !lanePair.id || !existingLanePairIdSet.has(lanePair.id);

        // Handle container_size_id for LCL using cached lookups
        let containerSizeId = lanePair.container_size_id || null;
        if (!containerSizeId && lanePair.container_type_id) {
          const ctType = containerTypeMap.get(lanePair.container_type_id);
          if (ctType === 'lcl' && naSizeId) {
            containerSizeId = naSizeId;
          }
        }

        const lanePairData = {
          account_id: lanePairAccountId,
          rate_card_id: id,
          service_scope: lanePair.service_scope,
          origin_location_code: lanePair.origin_location_code || null,
          port_of_loading_code: lanePair.port_of_loading_code,
          port_of_discharge_code: lanePair.port_of_discharge_code,
          delivery_location_code: lanePair.delivery_location_code || null,
          carrier_id: lanePair.carrier_id || null,
          service_type_id: lanePair.service_type_id || null,
          transport_mode_id: lanePair.transport_mode_id || null,
          container_type_id: lanePair.container_type_id || null,
          container_size_id: containerSizeId,
          incoterms_id: lanePair.incoterms_id || null,
          effective_from: lanePair.effective_from instanceof Date ? formatDateForDatabase(lanePair.effective_from) : lanePair.effective_from,
          effective_to: lanePair.effective_to ? (lanePair.effective_to instanceof Date ? formatDateForDatabase(lanePair.effective_to) : lanePair.effective_to) : null,
          transit_time_days: lanePair.transit_time_days,
          frequency: lanePair.frequency,
          demurrage_origin_days: lanePair.demurrage_origin_days,
          detention_origin_days: lanePair.detention_origin_days,
          demurrage_destination_days: lanePair.demurrage_destination_days,
          detention_destination_days: lanePair.detention_destination_days,
          notes: lanePair.notes,
          is_active: true,
          lane_valid_from: lanePair.lane_valid_from ? 
            (lanePair.lane_valid_from instanceof Date ? formatDateForDatabase(lanePair.lane_valid_from) : lanePair.lane_valid_from) : 
            formatDateForDatabase(lanePair.effective_from),
          lane_valid_to: lanePair.lane_valid_to ? 
            (lanePair.lane_valid_to instanceof Date ? formatDateForDatabase(lanePair.lane_valid_to) : lanePair.lane_valid_to) : 
            (lanePair.effective_to ? formatDateForDatabase(lanePair.effective_to) : null),
        };

        // Convert empty strings to null for UUID fields
        const uuidFields = ['carrier_id', 'service_type_id', 'transport_mode_id', 'container_type_id', 'container_size_id', 'incoterms_id'];
        for (const field of uuidFields) {
          if (field in lanePairData && (lanePairData as Record<string, any>)[field] === '') {
            (lanePairData as Record<string, any>)[field] = null;
          }
        }

        let currentLanePairId = lanePair.id;

        if (!isNewLanePair && lanePair.id) {
          // Update existing lane pair
          const { error: updateError } = await supabase
            .from('rate_card_lane_pairs')
            .update(lanePairData as any)
            .eq('id', lanePair.id);

          if (updateError) {
            console.error('Error updating lane pair:', updateError);
            throw updateError;
          }
        } else {
          // Create new lane pair
          const { data: newLanePair, error: createError } = await supabase
            .from('rate_card_lane_pairs')
            .insert(lanePairData as any)
            .select()
            .single();

          if (createError || !newLanePair) {
            console.error('Error creating lane pair:', createError);
            throw createError;
          }

          currentLanePairId = newLanePair.id;
        }

        // Sync charges for this lane pair
        if (currentLanePairId && lanePair.charges) {
          const rateCardBaseCurrency = updatedRateCard?.base_currency || data.base_currency;
          await syncChargesForLanePair(supabase, currentLanePairId, lanePairAccountId, lanePair.charges, rateCardBaseCurrency);
        }
      }
    }

    // Note: Rate card dates are pre-synced before lane pair writes (see above).
    // No post-sync needed since pre-sync already computed dates from form data.

    // Clear the needs_review flag since the rate card has been edited and saved
    const { data: currentRateCard } = await supabase
      .from('rate_cards')
      .select('approval_metadata')
      .eq('id', id)
      .single();

    const currentMetadata = (currentRateCard?.approval_metadata as Record<string, unknown>) || {};
    if (currentMetadata.needs_review) {
      const updatedMetadata = {
        ...currentMetadata,
        needs_review: false,
        needs_review_reason: null,
        validation_warnings: null,
        last_reviewed_at: new Date().toISOString(),
      };

      await supabase
        .from('rate_cards')
        .update({ approval_metadata: updatedMetadata })
        .eq('id', id);
    }

    revalidatePath('/home/[account]/rate-cards', 'page');
    return { success: true };
  } catch (error) {
    console.error('Error updating rate card:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    };
  }
}

export async function deleteRateCard(id: string, accountId: string): Promise<{ success: boolean; error?: string }> {
  const supabase = getSupabaseServerClient();

  try {
    // First, check if this is a vendor rate card by getting the rate card details
    const { data: rateCard, error: fetchError } = await supabase
      .from('rate_cards')
      .select('account_id, vendor_account_id, vendor_relationship_id')
      .eq('id', id)
      .single();

    if (fetchError) {
      throw new Error(`Failed to fetch rate card: ${fetchError.message}`);
    }

    if (!rateCard) {
      throw new Error('Rate card not found');
    }

    // For vendor rate cards, we need to check vendor_account_id
    const isVendorRateCard = rateCard.vendor_relationship_id !== null;
    const effectiveAccountId = isVendorRateCard ? rateCard.account_id! : accountId;

    // Get lane pair IDs first
    const { data: lanePairs } = await supabase
      .from('rate_card_lane_pairs')
      .select('id')
      .eq('rate_card_id', id)
      .eq('account_id', effectiveAccountId);

    const lanePairIds = lanePairs?.map(lp => lp.id) || [];

    if (lanePairIds.length > 0) {
      // Delete in proper order due to foreign key constraints
      // 1. Delete charges first
      await supabase
        .from('rate_card_charges')
        .delete()
        .in('lane_pair_id', lanePairIds);

      // 2. Delete summaries
      await supabase
        .from('rate_card_summaries')
        .delete()
        .in('lane_pair_id', lanePairIds);
    }

    // 3. Delete lane pairs
    await supabase
      .from('rate_card_lane_pairs')
      .delete()
      .eq('rate_card_id', id)
      .eq('account_id', effectiveAccountId);

    // 4. Finally delete the rate card - no account_id filter needed as id is unique
    const { error } = await supabase
      .from('rate_cards')
      .delete()
      .eq('id', id);

    if (error) {
      throw new Error(`Failed to delete rate card: ${error.message}`);
    }

    revalidatePath('/home/[account]/rate-cards', 'page');
    return { success: true };

  } catch (error) {
    console.error('Error deleting rate card:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to delete rate card' 
    };
  }
}

// ===== VERSIONING FUNCTIONS =====

export async function createLanePairVersion(
  originalLanePairId: string,
  newEffectiveFrom: Date,
  newEffectiveTo?: Date,
  accountId?: string
): Promise<{ success: boolean; newLanePairId?: string; error?: string }> {
  const supabase = getSupabaseServerClient();

  try {
    // Call the database function to create a new version
    const { data, error } = await supabase.rpc('create_lane_pair_version', {
      p_original_lane_pair_id: originalLanePairId,
      p_new_effective_from: formatDateForDatabase(newEffectiveFrom),
      p_new_effective_to: newEffectiveTo ? formatDateForDatabase(newEffectiveTo) : undefined,
    });

    if (error) {
      throw new Error(`Failed to create lane pair version: ${error.message}`);
    }

    revalidatePath('/home/[account]/rate-cards', 'page');
    return { success: true, newLanePairId: data };

  } catch (error) {
    console.error('Error creating lane pair version:', error);
    return { 
      success: false, 
      error: error instanceof Error ? error.message : 'Failed to create lane pair version' 
    };
  }
}

// ===== REFERENCE DATA FUNCTIONS =====

type CarrierRow = Database['public']['Tables']['carriers']['Row'];

/** TRZ-524 review: the columns the pickers and filters show, and nothing else goes to the browser. */
const PICKER_CARRIER_COLUMNS = 'id, carrier_name, carrier_code, description';

/**
 * TRZ-524 review: a carrier list is read whole, so it carries an explicit ceiling. 5,000 is far above the carriers any
 * tenant has; reaching it is logged (docs/application/06-row-cap.md, "carrier lists").
 */
const CARRIER_LIST_MAX_ROWS = 5_000;

type PickerCarrierRow = Pick<CarrierRow, 'id' | 'carrier_name' | 'carrier_code' | 'description'>;

/**
 * TRZ-524 · every carrier of the given statuses the user may read, A to Z. The rate-card carrier picker and the
 * carrier filters read `.order('carrier_name').limit(50)`, so carrier 51 onwards could not be found or chosen.
 * fetchAllRows reads past PostgREST's 1,000-row cap too (docs/application/06-row-cap.md).
 */
async function readAllCarriers(label: string, statuses: readonly string[]): Promise<PickerCarrierRow[]> {
  const supabase = getSupabaseServerClient();
  const { rows, truncated } = await fetchAllRows(
    () =>
      supabase
        .from('carriers')
        .select(PICKER_CARRIER_COLUMNS)
        .in('status', [...statuses]) as unknown as KeysetQuery<PickerCarrierRow>,
    { label, maxRows: CARRIER_LIST_MAX_ROWS },
  );
  if (truncated) {
    console.warn(`[${label}] carrier list cut at ${rows.length} rows (CARRIER_LIST_MAX_ROWS)`);
  }
  return sortCarriers(rows);
}

function sortCarriers<T extends PickerCarrierRow>(rows: T[]): T[] {
  return rows.sort((a, b) => a.carrier_name.localeCompare(b.carrier_name));
}

function toPickerCarrier(row: PickerCarrierRow): PickerCarrier {
  return { id: row.id, carrier_name: row.carrier_name, carrier_code: row.carrier_code, description: row.description };
}

/**
 * The carriers a new rate card may use: active ones only (TRZ-524 review). Pending-review, rejected and merged-away
 * carriers (`merge_pending_carrier` leaves the old row `rejected`) are not offered. `requiredCarrierIds`, the
 * carriers already on the card being edited, are read by id whatever their status, so editing a card never drops
 * its own carrier from the picker.
 */
export async function getCarriers(requiredCarrierIds?: string[]): Promise<PickerCarrier[]> {
  const supabase = getSupabaseServerClient();

  let carriers: PickerCarrierRow[];
  try {
    carriers = await readAllCarriers('rate-cards:carriers', ['active']);
  } catch (error) {
    console.error('Error fetching carriers:', error);
    carriers = [];
  }

  const missing = (requiredCarrierIds ?? []).filter((id) => !carriers.some((c) => c.id === id));
  if (missing.length > 0) {
    const { data, error } = await supabase.from('carriers').select(PICKER_CARRIER_COLUMNS).in('id', missing);
    if (error) {
      console.error('Error fetching required carriers:', error);
    } else {
      carriers = sortCarriers([...carriers, ...((data ?? []) as PickerCarrierRow[])]);
    }
  }

  return carriers.map(toPickerCarrier);
}

export async function getServiceTypes(): Promise<ServiceType[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('service_types')
    .select('*')
    .order('service_type');

  if (error) {
    console.error('Error fetching service types:', error);
    return [];
  }

  return (data || []).map(item => ({
    ...item,
    description: item.description ?? undefined,
    is_active: true, // Assuming active if returned
    updated_at: (item as { last_modified?: string }).last_modified || new Date().toISOString()
  }));
}

export async function getTransportModes(): Promise<{ id: string; transport_mode: string; description: string | null }[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('transport_modes')
    .select('id, transport_mode, description')
    .order('transport_mode');

  if (error) {
    console.error('Error fetching transport modes:', error);
    return [];
  }

  return data || [];
}

export async function getTransportModeContainerOptions(transportModeId: string): Promise<{
  containerTypes: (ContainerType & { requiresSize?: boolean; allowedSizes?: string[] })[];
  containerSizes: ContainerSize[];
  weightBreaks: { id: string; name: string; weight_kg: number }[];
  containerTypeMapping: Record<string, { sizes: ContainerSize[]; weightBreaks?: any[] }>;
}> {
  const supabase = getSupabaseServerClient();
  
  try {
    // Use the database function to get container options
    const { data, error } = await supabase
      .rpc('get_transport_mode_container_options', {
        p_transport_mode_id: transportModeId
      });

    if (error) {
      console.error('Error fetching transport mode container options:', error);
      return { containerTypes: [], containerSizes: [], weightBreaks: [], containerTypeMapping: {} };
    }

    if (!data || data.length === 0) {
      return { containerTypes: [], containerSizes: [], weightBreaks: [], containerTypeMapping: {} };
    }

    // Get the container type names from the mapping
    const containerTypeNames = data.map((row: any) => row.container_type);

    // Fetch the actual container type records from the database
    const { data: containerTypesData, error: containerTypesError } = await supabase
      .from('container_types')
      .select('*')
      .in('container_type', containerTypeNames);

    if (containerTypesError) {
      console.error('Error fetching container types:', containerTypesError);
      return { containerTypes: [], containerSizes: [], weightBreaks: [], containerTypeMapping: {} };
    }

    // Process the results
    const containerTypes: (ContainerType & { requiresSize?: boolean; allowedSizes?: string[] })[] = [];
    const allContainerSizes: ContainerSize[] = [];
    const allWeightBreaks: { id: string; name: string; weight_kg: number }[] = [];
    const containerTypeMapping: Record<string, { sizes: ContainerSize[]; weightBreaks?: any[] }> = {};

    data.forEach((row: any) => {
      // Find the actual container type record
      // Handle potential type mismatch between enum and string
      const containerTypeRecord = containerTypesData?.find(
        ct => ct.container_type.toString() === row.container_type.toString()
      );

      if (containerTypeRecord) {
        // Initialize mapping for this container type
        containerTypeMapping[containerTypeRecord.id] = { sizes: [], weightBreaks: [] };
        
        // Track allowed size IDs for this container type
        const allowedSizeIds: string[] = [];
        
        // Add container type with requiresSize flag from mapping
        containerTypes.push({
          id: containerTypeRecord.id,
          container_type: containerTypeRecord.container_type,
          description: containerTypeRecord.description || `${row.container_type.toUpperCase()} Container`,
          requiresSize: row.requires_size,
          allowedSizes: allowedSizeIds,
          is_active: true,
          created_at: (containerTypeRecord as any).created_at || containerTypeRecord.last_modified || new Date().toISOString(),
          updated_at: (containerTypeRecord as any).updated_at || containerTypeRecord.last_modified || new Date().toISOString()
        });
        
        // Add container sizes if available
        if (row.container_sizes && Array.isArray(row.container_sizes)) {
          row.container_sizes.forEach((size: any) => {
            const containerSize = {
              id: size.id,
              container_size: size.code,
              description: size.description,
              is_active: true,
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString()
            };
            
            // Add to container type mapping
            containerTypeMapping[containerTypeRecord.id]?.sizes.push(containerSize);
            allowedSizeIds.push(size.id);

            // Add to all sizes (avoid duplicates)
            if (!allContainerSizes.some(s => s.id === size.id)) {
              allContainerSizes.push(containerSize);
            }
          });
        }

        // Add weight breaks if available
        if (row.weight_breaks && Array.isArray(row.weight_breaks)) {
          row.weight_breaks.forEach((wb: any) => {
            const weightBreak = {
              id: wb.id,
              name: wb.name,
              weight_kg: wb.weight_kg
            };

            // Add to container type mapping
            if (containerTypeMapping[containerTypeRecord.id]?.weightBreaks) {
              containerTypeMapping[containerTypeRecord.id]!.weightBreaks!.push(weightBreak);
            }
            
            // Add to all weight breaks (avoid duplicates)
            if (!allWeightBreaks.some(w => w.id === wb.id)) {
              allWeightBreaks.push(weightBreak);
            }
          });
        }
      }
    });

    return { 
      containerTypes, 
      containerSizes: allContainerSizes, 
      weightBreaks: allWeightBreaks,
      containerTypeMapping
    };
  } catch (error) {
    console.error('Unexpected error in getTransportModeContainerOptions:', error);
    return { containerTypes: [], containerSizes: [], weightBreaks: [], containerTypeMapping: {} };
  }
}

export async function getCurrencies(): Promise<Currency[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('currencies')
    .select('*')
    .order('currency_code');

  if (error) {
    console.error('Error fetching currencies:', error);
    return [];
  }

  return (data || []).map(item => ({
    ...item,
    description: item.description ?? '',
    is_active: true // Assuming active if returned
  }));
}

export async function getContainerTypes(): Promise<ContainerType[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('container_types')
    .select('*')
    .order('container_type');

  if (error) {
    console.error('Error fetching container types:', error);
    return [];
  }

  return (data || []).map(item => ({
    ...item,
    description: item.description ?? undefined,
    is_active: true,
    created_at: (item as { created_at?: string }).created_at || new Date().toISOString(),
    updated_at: (item as { last_modified?: string }).last_modified || new Date().toISOString()
  }));
}

export async function getContainerSizes(): Promise<ContainerSize[]> {
  const supabase = getSupabaseServerClient();
  const { data, error } = await supabase
    .from('container_sizes')
    .select('*')
    .order('size_code');

  if (error) {
    console.error('Error fetching container sizes:', error);
    return [];
  }

  return (data || []).map(item => ({
    id: item.id,
    container_size: item.size_code,
    description: item.description ?? undefined,
    is_active: item.is_active ?? true,
    created_at: item.created_at || new Date().toISOString(),
    updated_at: item.updated_at || new Date().toISOString()
  }));
}

export async function getChargeCodes(): Promise<ChargeCode[]> {
  const supabase = getSupabaseServerClient();

  try {
    const { data, error, count } = await supabase
      .from('charge_codes')
      .select('id, charge_code, charge_name, segment, category, sub_category', { count: 'exact' })
      .eq('is_active', true)
      .order('charge_code');

    if (error) {
      console.error('Error fetching charge codes:', error);
      return [];
    }

    if (!data || data.length === 0) {
      return [];
    }

    return (data || []).map(item => ({
      ...item,
      segment: item.segment as 'ORG' | 'PTP' | 'DEST' | 'MGMT',
      description: (item as { description?: string }).description ?? undefined,
      is_active: true,
      created_at: (item as { created_at?: string }).created_at || new Date().toISOString()
    }));
  } catch (error) {
    console.error('Unexpected error fetching charge codes:', error);
    return [];
  }
}

// TRZ-524: getLocations (`.limit(100)`, and a search that compared location_code with itself) is removed. Nothing
// called it: the rate-card location picker searches every location with searchLocations
// (_lib/server/location-search-actions.ts).

// ===== FILTER-SPECIFIC REFERENCE DATA =====

/** Every carrier, for the carrier filter on the rate-card lists (TRZ-524: was the first 50). */
/**
 * The carriers the rate-card lists can be filtered by: active ones and those still pending review, because a card can
 * sit on a carrier while it is reviewed. Rejected carriers are left out; a merge repoints its cards to the carrier
 * kept (TRZ-524 review).
 */
export async function getCarriersForFilter(): Promise<PickerCarrier[]> {
  try {
    return (await readAllCarriers('rate-cards:carriers-for-filter', ['active', 'pending_review'])).map(toPickerCarrier);
  } catch (error) {
    console.error('Error fetching carriers for filter:', error);
    return [];
  }
}

export async function getServiceTypesForFilter(): Promise<ServiceType[]> {
  const supabase = getSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('service_types')
    .select('*')
    .order('service_type');

  if (error) {
    console.error('Error fetching service types for filter:', error);
    return [];
  }

  return (data || []).map(item => ({
    ...item,
    description: item.description ?? undefined,
    is_active: true, // Assuming active if returned
    updated_at: (item as { last_modified?: string }).last_modified || new Date().toISOString()
  }));
}

export async function getCurrenciesForFilter(): Promise<Currency[]> {
  const supabase = getSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('currencies')
    .select('*')
    .order('currency_code');

  if (error) {
    console.error('Error fetching currencies for filter:', error);
    return [];
  }

  return (data || []).map(item => ({
    ...item,
    description: item.description ?? '',
    is_active: true // Assuming active if returned
  }));
}

export async function getCustomersForFilter(accountId: string): Promise<{ id: string; name: string }[]> {
  const supabase = getSupabaseServerClient();

  // Get distinct customer accounts from rate cards for LSP accounts
  // (cached — shared across the rate-card read path)
  const accountType = await getCachedAccountType(accountId);

  if (accountType === 'lsp') {
    // For LSP accounts, get customers from rate cards where vendor_account_id = LSP account
    const { data, error } = await supabase
      .from('rate_cards')
      .select('account:accounts!rate_cards_account_id_fkey(id, name)')
      .eq('vendor_account_id', accountId)
      .not('account', 'is', null);
    
    if (error) {
      console.error('Error fetching customers:', error);
      return [];
    }
    
    // Remove duplicates
    const uniqueCustomers = new Map();
    (data || []).forEach(item => {
      if (item.account) {
        uniqueCustomers.set(item.account.id, item.account);
      }
    });
    
    return Array.from(uniqueCustomers.values()).sort((a, b) => a.name.localeCompare(b.name));
  }
  
  // For shipper accounts, return empty array as they don't need customer filter
  return [];
}

// ===== BULK IMPORT OPERATIONS =====

export async function bulkImportRateCards(
  accountId: string, 
  rows: BulkImportRow[],
  userIsSuperAdmin: boolean
): Promise<BulkImportResult> {
  return bulkImportRateCardsFixed(accountId, rows as any, userIsSuperAdmin) as any;
}

export async function getIncoterms() {
  const supabase = getSupabaseServerClient();

  const { data, error } = await supabase
    .from('inco_terms')
    .select('*')
    .order('incoterm_code');

  if (error) {
    throw new Error(`Failed to fetch Incoterms: ${error.message}`);
  }

  return data;
}

export async function getAgreementTypes() {
  // Since agreement_type is an enum, we'll return the enum values as a structured array
  // These match the enum values in the database
  return [
    { id: 'spot_rate', agreement_type: 'spot_rate', description: 'Spot rate agreement' },
    { id: 'contract', agreement_type: 'contract', description: 'Contract rate agreement' },
    { id: 'tender', agreement_type: 'tender', description: 'Tender rate agreement' },
    { id: 'master_agreement', agreement_type: 'master_agreement', description: 'Master agreement' }
  ];
}

// ===== SPOT RATE OPERATIONS =====

export async function createSpotRate(
  lanePairId: string,
  chargeId: string,
  data: {
    customer_account_id: string;
    spot_reference: string;
    charge_amount: number;
    effective_from: Date;
    effective_to: Date;
    spot_notes?: string;
  }
) {
  const supabase = getSupabaseServerClient();
  
  try {
    // First, get the original lane pair and charge details
    const { data: originalLanePair, error: fetchError } = await supabase
      .from('rate_card_lane_pairs')
      .select(`
        *,
        charges: rate_card_charges!inner (*)
      `)
      .eq('id', lanePairId)
      .eq('charges.id', chargeId)
      .single();
      
    if (fetchError || !originalLanePair) {
      throw new Error('Original lane pair not found');
    }
    
    // Create a copy of the lane pair with spot rate details
    const spotLanePair = {
      ...originalLanePair,
      id: undefined, // Let DB generate new ID
      lane_type: 'spot',
      customer_account_id: data.customer_account_id,
      spot_reference: data.spot_reference,
      spot_notes: data.spot_notes,
      lane_valid_from: data.effective_from,
      lane_valid_to: data.effective_to,
      created_at: undefined,
      updated_at: undefined
    };
    
    // Insert the spot lane pair
    const { data: newLanePair, error: insertError } = await supabase
      .from('rate_card_lane_pairs')
      .insert(spotLanePair as any)
      .select()
      .single();

    if (insertError || !newLanePair) {
      throw new Error('Failed to create spot rate lane pair');
    }
    
    // Copy charges with the updated amount for the specified charge
    const spotCharges = originalLanePair.charges.map((charge: any) => ({
      ...charge,
      id: undefined, // Let DB generate new ID
      lane_pair_id: newLanePair.id,
      charge_amount: charge.id === chargeId ? data.charge_amount : charge.charge_amount,
      created_at: undefined,
      updated_at: undefined
    }));
    
    // Insert the spot charges
    const { error: chargeError } = await supabase
      .from('rate_card_charges')
      .insert(spotCharges);
      
    if (chargeError) {
      // Rollback - delete the created lane pair
      await supabase.from('rate_card_lane_pairs').delete().eq('id', newLanePair.id);
      throw new Error('Failed to create spot rate charges');
    }
    
    return { success: true, spotLanePairId: newLanePair.id };
  } catch (error) {
    console.error('Error creating spot rate:', error);
    throw error;
  }
}

export async function getSpotRatesForLanePair(
  lanePairId: string,
  includeExpired: boolean = false
) {
  const supabase = getSupabaseServerClient();
  
  let query = supabase
    .from('rate_card_lane_pairs')
    .select(`
      *,
      customer: customer_account_id (
        id,
        name,
        account_type
      ),
      charges: rate_card_charges (*)
    `)
    .eq('lane_type', 'spot')
    .eq('original_lane_pair_id', lanePairId)
    .order('lane_valid_from', { ascending: false });
    
  if (!includeExpired) {
    query = query.gte('lane_valid_to', new Date().toISOString());
  }
  
  const { data, error } = await query;
  
  if (error) {
    throw new Error(`Failed to fetch spot rates: ${error.message}`);
  }
  
  return data || [];
}

export async function updateSpotRate(
  spotLanePairId: string,
  updates: {
    charge_amount?: number;
    effective_to?: Date;
    spot_notes?: string;
  }
) {
  const supabase = getSupabaseServerClient();
  
  try {
    // Update lane pair if needed
    if (updates.effective_to || updates.spot_notes) {
      const lanePairUpdate: any = {};
      if (updates.effective_to) lanePairUpdate.lane_valid_to = updates.effective_to;
      if (updates.spot_notes) lanePairUpdate.spot_notes = updates.spot_notes;
      
      const { error: lanePairError } = await supabase
        .from('rate_card_lane_pairs')
        .update(lanePairUpdate)
        .eq('id', spotLanePairId)
        .eq('lane_type', 'spot');
        
      if (lanePairError) {
        throw new Error('Failed to update spot rate lane pair');
      }
    }
    
    // Update charge amount if provided
    if (updates.charge_amount !== undefined) {
      const { error: chargeError } = await supabase
        .from('rate_card_charges')
        .update({ charge_amount: updates.charge_amount })
        .eq('lane_pair_id', spotLanePairId);
        
      if (chargeError) {
        throw new Error('Failed to update spot rate charge');
      }
    }
    
    return { success: true };
  } catch (error) {
    console.error('Error updating spot rate:', error);
    throw error;
  }
}

export async function deleteSpotRate(spotLanePairId: string) {
  const supabase = getSupabaseServerClient();
  
  // Charges will be deleted automatically due to CASCADE
  const { error } = await supabase
    .from('rate_card_lane_pairs')
    .delete()
    .eq('id', spotLanePairId)
    .eq('lane_type', 'spot');
    
  if (error) {
    throw new Error(`Failed to delete spot rate: ${error.message}`);
  }
  
  return { success: true };
}

export async function getSpotRatesForRateCard(rateCardId: string) {
  const supabase = getSupabaseServerClient();
  
  const { data, error } = await supabase
    .from('rate_card_lane_pairs')
    .select(`
      *,
      customer: customer_account_id (
        id,
        name,
        account_type
      ),
      charges: rate_card_charges (
        id,
        charge_name,
        charge_amount,
        charge_currency,
        uom: unit_of_measure
      )
    `)
    .eq('rate_card_id', rateCardId)
    .eq('lane_type', 'spot')
    .order('created_at', { ascending: false });
    
  if (error) {
    console.error('Error fetching spot rates:', error);
    return [];
  }

  return data || [];
}

/**
 * Recalculate exchange_rate_to_base and base_currency_amount for all charges
 * in a rate card.  Useful for backfilling rate cards that were uploaded before
 * exchange rates were available, or when rates need refreshing.
 */
export async function recalculateRateCardExchangeRates(
  rateCardId: string,
): Promise<{ updated: number; skipped: number; error?: string }> {
  // TRZ-314: a server action any browser can call. Signed in, and the caller's own session reads the card, before
  // ExchangeRateService may refresh the shared exchange_rates cache through the service-role client. The charges are
  // updated through the caller's session below, so row security still decides what changes. A refusal comes back as
  // `error`, the shape both callers show in a toast.
  try {
    await assertRateCardAccess(rateCardId);
  } catch (error) {
    return { updated: 0, skipped: 0, error: error instanceof Error ? error.message : 'Not permitted' };
  }

  const supabase = getSupabaseServerClient();

  // 1. Get the rate card's base currency and account
  const { data: rc, error: rcErr } = await supabase
    .from('rate_cards')
    .select('id, base_currency, account_id')
    .eq('id', rateCardId)
    .single();

  if (rcErr || !rc) {
    return { updated: 0, skipped: 0, error: 'Rate card not found' };
  }

  const baseCurrency = rc.base_currency || 'AUD';
  const rateCardAccountId = rc.account_id;

  // 2. Fetch all charges for this rate card via lane pairs
  const { data: lanePairs } = await supabase
    .from('rate_card_lane_pairs')
    .select('id')
    .eq('rate_card_id', rateCardId);

  if (!lanePairs || lanePairs.length === 0) {
    return { updated: 0, skipped: 0 };
  }

  const lanePairIds = lanePairs.map((lp) => lp.id);

  const { data: charges, error: chargesErr } = await supabase
    .from('rate_card_charges')
    .select('id, charge_amount, charge_currency')
    .in('lane_pair_id', lanePairIds);

  if (chargesErr || !charges || charges.length === 0) {
    return { updated: 0, skipped: 0 };
  }

  // 3. Collect unique non-base currencies
  const uniqueCurrencies = new Set<string>();
  for (const ch of charges) {
    const cc = ch.charge_currency || baseCurrency;
    if (cc !== baseCurrency) uniqueCurrencies.add(cc);
  }

  // 4. Build exchange rate map using ExchangeRateService
  const exchangeRatesMap: Record<string, number> = {};

  if (uniqueCurrencies.size > 0) {
    const exchangeService = new ExchangeRateService();
    for (const currency of uniqueCurrencies) {
      exchangeRatesMap[currency] = await exchangeService.getRate(currency, baseCurrency, undefined, rateCardAccountId ?? undefined);
    }
  }

  // 6. Update each charge
  let updated = 0;
  let skipped = 0;

  for (const charge of charges) {
    const cc = charge.charge_currency || baseCurrency;
    let exchangeRate: number;
    let baseAmount: number;

    if (cc === baseCurrency) {
      exchangeRate = 1.0;
      baseAmount = charge.charge_amount;
    } else {
      const rate = exchangeRatesMap[cc];
      // `!rate` let getRate's 1.0 "no rates available" sentinel through, which
      // would repair a charge by converting it at parity — worse than leaving
      // it alone, because the result looks converted.
      if (!isUsableRate(rate)) {
        skipped++;
        continue;
      }
      exchangeRate = rate;
      baseAmount = Math.round(charge.charge_amount * rate * 100) / 100;
    }

    const { error: updateErr } = await supabase
      .from('rate_card_charges')
      .update({
        exchange_rate_to_base: exchangeRate,
        base_currency_amount: baseAmount,
      })
      .eq('id', charge.id);

    if (updateErr) {
      skipped++;
    } else {
      updated++;
    }
  }

  // Revalidate the rate card page
  revalidatePath(`/home`);

  return { updated, skipped };
}

/**
 * Clear the needs_review flag on a rate card.
 * Allows users to manually mark a rate card as reviewed without editing it.
 */
export async function clearNeedsReviewFlag(
  rateCardId: string,
): Promise<{ success: boolean; error?: string }> {
  const supabase = getSupabaseServerClient();

  try {
    const { data: currentRateCard, error: fetchError } = await supabase
      .from('rate_cards')
      .select('approval_metadata')
      .eq('id', rateCardId)
      .single();

    if (fetchError) {
      return { success: false, error: 'Rate card not found' };
    }

    const currentMetadata = (currentRateCard?.approval_metadata as Record<string, unknown>) || {};

    const updatedMetadata = {
      ...currentMetadata,
      needs_review: false,
      needs_review_reason: null,
      validation_warnings: null,
      last_reviewed_at: new Date().toISOString(),
      reviewed_manually: true,
    };

    const { data: changed, error: updateError } = await supabase
      .from('rate_cards')
      .update({ approval_metadata: updatedMetadata })
      .eq('id', rateCardId)
      .select('id');

    if (updateError) {
      return { success: false, error: 'Failed to update review status' };
    }
    // A seat outside the card's party matches no row (TRZ-562): report it, do not claim the flag was cleared.
    if (!changed || changed.length === 0) {
      return { success: false, error: 'You do not have permission to change this rate card' };
    }

    revalidatePath('/home/[account]/rate-cards', 'page');
    return { success: true };
  } catch (error) {
    console.error('Error clearing needs_review flag:', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error occurred',
    };
  }
}