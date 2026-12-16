'use server';

import { filterUuid, isUuid } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import type { Database } from '~/lib/database.types';
import { type KeysetQuery, fetchAllRows } from '~/lib/server/fetch-all-rows';

import { type InvoiceListPaging, InvoiceListPagingSchema } from '../invoice-list-paging';
import type { InvoiceListPagingResult } from './invoice-queries';

type Invoice = Database['public']['Tables']['invoices']['Row'];

export interface LspInvoiceSummary {
  id: string;
  invoice_number: string | null;
  status: string | null;
  total_amount: number | null;
  currency_code: string | null;
  invoice_date: string | null;
  due_date: string | null;
  shipper: {
    id: string;
    name: string;
    slug: string | null;
  } | null;
  carrier_name: string | null;
  open_task_count: number;
  in_progress_task_count: number;
  resolved_task_count: number;
  total_task_count: number;
  my_assigned_tasks: number;
  created_at: string | null;
}

export interface LspInvoiceListData {
  invoices: LspInvoiceSummary[];
  summary: {
    total_invoices: number;
    invoices_with_open_tasks: number;
    total_open_tasks: number;
    total_assigned_tasks: number;
  };
  /**
   * TRZ-359 · true when the invoices with tasks assigned here outnumber what one request reads (fetchAllRows'
   * ceiling): the list and the summary cover only those invoices. The screen says so.
   */
  truncated: boolean;
  /** TRZ-523 · the page in `invoices`; `totalCount` is every invoice the LSP may see (summary.total_invoices). */
  paging: InvoiceListPagingResult;
}

/**
 * Load invoices visible to an LSP user/account.
 * An LSP can see invoices where:
 * 1. They have tasks assigned to them (via assignee_user_id)
 * 2. Their account has tasks assigned (via assignee_account_id)
 * 3. They have a vendor_relationship with the shipper account
 */
export async function getLspInvoices(
  lspAccountId: string,
  options?: {
    taskStatus?: 'open' | 'in_progress' | 'resolved' | 'cancelled' | 'all';
    includeAllFromVendorRelationships?: boolean;
    /** TRZ-523 · which page to return. Parsed here: a value that does not parse falls back to its default. */
    paging?: Partial<InvoiceListPaging>;
  }
): Promise<LspInvoiceListData> {
  const client = getSupabaseServerClient();

  // Get current user
  const {
    data: { user },
  } = await client.auth.getUser();
  const userId = user?.id;

  // First, get shipper account IDs from vendor_relationships
  const { data: vendorRelationships } = await client
    .from('vendor_relationships')
    .select('shipper_account_id')
    .eq('vendor_account_id', lspAccountId)
    .eq('vendor_status', 'active');

  const shipperAccountIds =
    vendorRelationships?.map((vr) => vr.shipper_account_id) || [];

  // Get invoices where:
  // 1. Tasks are assigned to user
  // 2. Tasks are assigned to LSP account
  // 3. Invoice is from a shipper with active vendor relationship

  // Build the query for invoices with tasks assigned to user or account.
  // TRZ-359: a function, read a page at a time by fetchAllRows. One select stopped at PostgREST's 1,000-row cap, so
  // an LSP with more invoices than that lost the rest from the list and from every task count in the summary.
  const buildInvoicesWithTasksQuery = () => {
    let invoicesWithTasksQuery = client
      .from('invoices')
      .select(
        `
        id,
        invoice_number,
        status,
        total_amount,
        currency:currencies(currency_code),
        invoice_date,
        due_date,
        carrier:carriers(carrier_name),
        created_at,
        account:accounts!invoices_account_id_fkey(
          id,
          name,
          slug
        ),
        invoice_comments!inner(
          id,
          is_action_item,
          task_status,
          assignee_user_id,
          assignee_account_id
        )
      `
      )
      .eq('invoice_comments.is_action_item', true);

    // Add filter for tasks assigned to user or account.
    // TRZ-523: the `or` names the embedded table as `referencedTable`. Written with `invoice_comments.` inside the
    // expression, PostgREST refused it ("failed to parse logic tree"), so this read failed and the page errored for
    // every signed-in LSP user. With the `!inner` embed, an invoice is kept only when one of its tasks matches.
    if (userId) {
      invoicesWithTasksQuery = invoicesWithTasksQuery.or(
        `assignee_user_id.eq.${filterUuid(userId)},assignee_account_id.eq.${filterUuid(lspAccountId)}`,
        { referencedTable: 'invoice_comments' },
      );
    } else {
      invoicesWithTasksQuery = invoicesWithTasksQuery.eq(
        'invoice_comments.assignee_account_id',
        lspAccountId
      );
    }
    return invoicesWithTasksQuery;
  };

  // The rows feed the untyped processing below, as `invoicesWithTasks` always did (it was `any[]`).
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the embedded select has no generated row type
  type InvoiceWithTasksRow = { id: string } & Record<string, any>;
  let invoicesWithTasks: InvoiceWithTasksRow[];
  let truncated = false;
  try {
    const read = await fetchAllRows(
      // The embedded select's inferred row type is not { id: string }; the select names `id` (the cursor).
      buildInvoicesWithTasksQuery as unknown as () => KeysetQuery<InvoiceWithTasksRow>,
      { label: 'lsp-invoices:with-tasks' },
    );
    invoicesWithTasks = read.rows;
    truncated = read.truncated;
  } catch (tasksError) {
    console.error('Error fetching invoices with tasks:', tasksError);
    throw new Error('Failed to fetch invoices');
  }

  // Get invoices from vendor relationships (if enabled and no task filter).
  // TRZ-523: every one of them, read a page at a time by fetchAllRows. This read was `.limit(50)` newest first, so an
  // LSP saw at most the 50 newest invoices of its shippers and never the rest.
  let vendorRelationshipInvoices: InvoiceWithTasksRow[] = [];

  if (options?.includeAllFromVendorRelationships && shipperAccountIds.length > 0) {
    const buildVendorRelationshipInvoicesQuery = () =>
      client
        .from('invoices')
        .select(
        `
        id,
        invoice_number,
        status,
        total_amount,
        currency:currencies(currency_code),
        invoice_date,
        due_date,
        carrier:carriers(carrier_name),
        created_at,
        account:accounts!invoices_account_id_fkey(
          id,
          name,
          slug
        ),
        invoice_comments(
          id,
          is_action_item,
          task_status,
          assignee_user_id,
          assignee_account_id
        )
      `
      )
        .in('account_id', shipperAccountIds);

    try {
      const read = await fetchAllRows(
        // As above: the select names `id`, the cursor; the embedded select's inferred row type does not say so.
        buildVendorRelationshipInvoicesQuery as unknown as () => KeysetQuery<InvoiceWithTasksRow>,
        { label: 'lsp-invoices:vendor-relationships' },
      );
      vendorRelationshipInvoices = read.rows;
      truncated = truncated || read.truncated;
    } catch (vrError) {
      // Unchanged behaviour: the invoices with tasks still show when this read fails.
      console.error('Error fetching vendor relationship invoices:', vrError);
    }
  }

  // Merge and deduplicate invoices
  const invoiceMap = new Map<string, any>();

  // Add invoices with tasks first (priority)
  for (const invoice of invoicesWithTasks || []) {
    invoiceMap.set(invoice.id, invoice);
  }

  // Add vendor relationship invoices
  for (const invoice of vendorRelationshipInvoices || []) {
    if (!invoiceMap.has(invoice.id)) {
      invoiceMap.set(invoice.id, invoice);
    }
  }

  // Process and format invoices
  const processedInvoices: LspInvoiceSummary[] = [];
  let totalOpenTasks = 0;
  let totalAssignedTasks = 0;
  let invoicesWithOpenTasks = 0;

  for (const invoice of invoiceMap.values()) {
    const comments = invoice.invoice_comments || [];
    const tasks = comments.filter((c: any) => c.is_action_item);

    // Count tasks by status
    const openCount = tasks.filter((t: any) => t.task_status === 'open').length;
    const inProgressCount = tasks.filter(
      (t: any) => t.task_status === 'in_progress'
    ).length;
    const resolvedCount = tasks.filter(
      (t: any) => t.task_status === 'resolved'
    ).length;

    // Count tasks assigned to this user/account
    const myAssignedCount = tasks.filter(
      (t: any) =>
        t.assignee_user_id === userId ||
        t.assignee_account_id === lspAccountId
    ).length;

    // Apply task status filter if specified
    if (options?.taskStatus && options.taskStatus !== 'all') {
      const hasMatchingTask = tasks.some(
        (t: any) => t.task_status === options.taskStatus
      );
      if (!hasMatchingTask) {
        continue;
      }
    }

    // Update summary counters
    if (openCount > 0 || inProgressCount > 0) {
      invoicesWithOpenTasks++;
      totalOpenTasks += openCount + inProgressCount;
    }
    totalAssignedTasks += myAssignedCount;

    const accountData = invoice.account as { id: string; name: string; slug: string | null } | null;

    processedInvoices.push({
      id: invoice.id,
      invoice_number: invoice.invoice_number,
      status: invoice.status,
      total_amount: invoice.total_amount,
      currency_code: invoice.currency?.currency_code ?? null,
      invoice_date: invoice.invoice_date,
      due_date: invoice.due_date,
      shipper: accountData
        ? {
            id: accountData.id,
            name: accountData.name,
            slug: accountData.slug,
          }
        : null,
      carrier_name: invoice.carrier?.carrier_name ?? null,
      open_task_count: openCount,
      in_progress_task_count: inProgressCount,
      resolved_task_count: resolvedCount,
      total_task_count: tasks.length,
      my_assigned_tasks: myAssignedCount,
      created_at: invoice.created_at,
    });
  }

  // Sort by urgency (open tasks first, then by created date)
  processedInvoices.sort((a, b) => {
    // First by open task count (descending)
    const openDiff = b.open_task_count - a.open_task_count;
    if (openDiff !== 0) return openDiff;

    // Then by created date (most recent first)
    const dateDiff =
      new Date(b.created_at || 0).getTime() -
      new Date(a.created_at || 0).getTime();
    if (dateDiff !== 0) return dateDiff;

    // TRZ-523: then by id, so invoices created together keep one order and no invoice shows on two pages or none.
    return b.id.localeCompare(a.id);
  });

  // TRZ-523: one page of the sorted list. A page past the end shows the last page, as the shipper list does (TRZ-522).
  // The list is merged from two reads and ordered by open-task count, so it is paged here, after the sort, rather than
  // with `.range()` in one query.
  const { page: requestedPage, pageSize } = InvoiceListPagingSchema.parse(options?.paging ?? {});
  const totalCount = processedInvoices.length;
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(totalCount / pageSize)));
  const start = (page - 1) * pageSize;
  const paginatedInvoices = processedInvoices.slice(start, start + pageSize);

  return {
    invoices: paginatedInvoices,
    paging: { page, pageSize, totalCount },
    summary: {
      total_invoices: processedInvoices.length,
      invoices_with_open_tasks: invoicesWithOpenTasks,
      total_open_tasks: totalOpenTasks,
      total_assigned_tasks: totalAssignedTasks,
    },
    truncated,
  };
}

/**
 * Get the count of open tasks assigned to an LSP user/account.
 * Used for navigation badges.
 */
export async function getLspOpenTaskCount(
  lspAccountId: string
): Promise<number> {
  const client = getSupabaseServerClient();

  // Get current user
  const {
    data: { user },
  } = await client.auth.getUser();
  const userId = user?.id;

  // Count open tasks assigned to user or account
  const { data, error } = await client.rpc('get_user_assigned_tasks', {
    p_user_id: userId || '',
    p_account_id: lspAccountId,
  });

  if (error) {
    console.error('Error getting open task count:', error);
    return 0;
  }

  // Count open and in_progress tasks
  const openCount = (data || []).filter(
    (t: { task_status: string }) =>
      t.task_status === 'open' || t.task_status === 'in_progress'
  ).length;

  return openCount;
}

/**
 * Check if an LSP can access a specific invoice.
 * Returns true if:
 * 1. They have tasks assigned on the invoice
 * 2. They have a vendor_relationship with the shipper
 */
export async function canLspAccessInvoice(
  lspAccountId: string,
  invoiceId: string
): Promise<boolean> {
  const client = getSupabaseServerClient();

  // Get current user
  const {
    data: { user },
  } = await client.auth.getUser();
  const userId = user?.id;

  // Both ids reach a filter string, so a value that is not a uuid gets no access (not a widened query).
  if (!isUuid(lspAccountId)) {
    return false;
  }

  // Check if user has tasks assigned on this invoice. With no signed-in user there is nothing to match (the
  // empty id this used to send was refused by the database), so the task check is skipped.
  const { data: tasks } = userId
    ? await client
        .from('invoice_comments')
        .select('id')
        .eq('invoice_id', invoiceId)
        .eq('is_action_item', true)
        .or(
          `assignee_user_id.eq.${filterUuid(userId)},assignee_account_id.eq.${filterUuid(lspAccountId)}`
        )
        .limit(1)
    : { data: null };

  if (tasks && tasks.length > 0) {
    return true;
  }

  // Check if there's a vendor relationship with the invoice's shipper
  const { data: invoice } = await client
    .from('invoices')
    .select('account_id')
    .eq('id', invoiceId)
    .single();

  if (!invoice) {
    return false;
  }

  const { data: vendorRelation } = await client
    .from('vendor_relationships')
    .select('id')
    .eq('vendor_account_id', lspAccountId)
    .eq('shipper_account_id', invoice.account_id)
    .eq('vendor_status', 'active')
    .limit(1);

  return !!vendorRelation && vendorRelation.length > 0;
}
