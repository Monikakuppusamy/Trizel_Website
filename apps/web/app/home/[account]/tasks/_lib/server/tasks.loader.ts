'use server';

import { filterUuid } from '~/lib/postgrest-filter';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { type KeysetQuery, compareNullable, fetchAllRows } from '~/lib/server/fetch-all-rows';
import type { TaskStatus, InvoiceTask } from '../../../invoices/_lib/types';

export interface DashboardTask extends InvoiceTask {
  invoice_number: string;
  invoice_status: string;
  shipper_name?: string;
  account_slug?: string;
}

export interface TaskFilters {
  status?: TaskStatus | 'all';
  categoryId?: string;
  dueDateFilter?: 'all' | 'overdue' | 'today' | 'this_week';
}

export interface TaskDashboardData {
  tasks: DashboardTask[];
  totalCount: number;
  openCount: number;
  overdueCount: number;
  categories: Array<{ id: string; name: string }>;
  /**
   * TRZ-359 · true when the matching tasks outnumber what one request reads (fetchAllRows' ceiling): the list and
   * the counts cover only those tasks. The screen says so.
   */
  truncated: boolean;
}

/** TRZ-359 · the most tasks the dashboard list reads in one request. */
const TASK_LIST_MAX_ROWS = 20_000;

/**
 * Load tasks for the task dashboard
 * For shipper accounts: Shows all tasks across all account invoices
 * For LSP/vendor accounts: Shows only tasks assigned to the user or their account
 */
export async function loadTaskDashboardData(
  accountId: string,
  accountType: string,
  userId: string,
  filters: TaskFilters = {}
): Promise<TaskDashboardData> {
  const client = getSupabaseServerClient();
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = new Date(todayStart);
  todayEnd.setDate(todayEnd.getDate() + 1);
  const weekEnd = new Date(todayStart);
  weekEnd.setDate(weekEnd.getDate() + 7);

  // Build the base query depending on account type.
  // TRZ-359: a function, read a page at a time by fetchAllRows and sorted after. One select stopped at PostgREST's
  // 1,000-row cap, so the list, its total and the open and overdue counts all stopped there.
  const buildTasksQuery = () => {
    let tasksQuery;

    if (accountType === 'shipper') {
      // Shipper sees all tasks on their invoices. `!inner`, so the invoice filter below drops the task when its
      // invoice is not this account's: without it PostgREST only nulls the embedded invoice and keeps the task.
      tasksQuery = client
        .from('invoice_comments')
        .select(`
          *,
          invoice:invoice_id!inner (
            id,
            invoice_number,
            status,
            account_id,
            accounts:account_id (
              id,
              name,
              slug
            )
          ),
          task_category:task_category_id (
            id,
            name
          )
        `)
        .eq('is_action_item', true)
        .eq('invoice.account_id', accountId);
    } else {
      // LSP/Vendor sees only tasks assigned to them or their account
      tasksQuery = client
        .from('invoice_comments')
        .select(`
          *,
          invoice:invoice_id (
            id,
            invoice_number,
            status,
            account_id,
            accounts:account_id (
              id,
              name,
              slug
            )
          ),
          task_category:task_category_id (
            id,
            name
          )
        `)
        .eq('is_action_item', true)
        .or(`assignee_user_id.eq.${filterUuid(userId)},assignee_account_id.eq.${filterUuid(accountId)}`);
    }

    // Apply status filter
    if (filters.status && filters.status !== 'all') {
      tasksQuery = tasksQuery.eq('task_status', filters.status);
    }

    // Apply category filter
    if (filters.categoryId) {
      tasksQuery = tasksQuery.eq('task_category_id', filters.categoryId);
    }

    // Apply due date filter
    if (filters.dueDateFilter && filters.dueDateFilter !== 'all') {
      switch (filters.dueDateFilter) {
        case 'overdue':
          tasksQuery = tasksQuery
            .lt('due_date', todayStart.toISOString())
            .in('task_status', ['open', 'in_progress']);
          break;
        case 'today':
          tasksQuery = tasksQuery
            .gte('due_date', todayStart.toISOString())
            .lt('due_date', todayEnd.toISOString());
          break;
        case 'this_week':
          tasksQuery = tasksQuery
            .gte('due_date', todayStart.toISOString())
            .lt('due_date', weekEnd.toISOString());
          break;
      }
    }

    return tasksQuery;
  };

  // The rows feed the untyped mapping below, as `tasksData` always did; the cursor and sort columns are typed.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- the embedded select has no generated row type
  type TaskRow = { id: string; due_date: string | null; created_at: string | null } & Record<string, any>;
  let tasksData: TaskRow[];
  let truncated = false;
  try {
    const read = await fetchAllRows(
      // The embedded select's inferred row type is not { id: string }; `*` includes `id` (the cursor).
      buildTasksQuery as unknown as () => KeysetQuery<TaskRow>,
      { label: 'task-dashboard', maxRows: TASK_LIST_MAX_ROWS },
    );
    tasksData = read.rows;
    truncated = read.truncated;
  } catch (tasksError) {
    console.error('Error loading tasks:', tasksError);
    throw new Error('Failed to load tasks');
  }

  // Order by due date (nulls last) then created_at, newest first, as the query used to ask the database.
  tasksData.sort(
    (a, b) => compareNullable(a.due_date, b.due_date, true) || compareNullable(a.created_at, b.created_at, false),
  );

  // Load categories for the account
  const { data: categoriesData } = await client
    .from('task_categories')
    .select('id, name')
    .eq('account_id', accountId)
    .order('name');

  // Get assignee details in parallel
  const userIds = new Set<string>();
  const accountIds = new Set<string>();

  (tasksData || []).forEach((task: any) => {
    if (task.assignee_user_id) userIds.add(task.assignee_user_id);
    if (task.assignee_account_id) accountIds.add(task.assignee_account_id);
  });

  const [usersResult, accountsResult] = await Promise.all([
    userIds.size > 0
      ? client
          .from('accounts')
          .select('id, name, email, picture_url')
          .eq('is_personal_account', true)
          .in('id', Array.from(userIds))
      : { data: [] },
    accountIds.size > 0
      ? client
          .from('accounts')
          .select('id, name, email, picture_url')
          .in('id', Array.from(accountIds))
      : { data: [] },
  ]);

  const usersMap = new Map((usersResult.data || []).map((u: any) => [u.id, u]));
  const accountsMap = new Map((accountsResult.data || []).map((a: any) => [a.id, a]));

  // Transform tasks to DashboardTask format
  const tasks: DashboardTask[] = (tasksData || []).map((task: any) => ({
    id: task.id,
    invoice_id: task.invoice_id,
    line_item_id: task.line_item_id,
    content: task.content,
    is_action_item: task.is_action_item,
    assignee_user_id: task.assignee_user_id,
    assignee_account_id: task.assignee_account_id,
    due_date: task.due_date,
    task_status: task.task_status,
    task_category_id: task.task_category_id,
    resolved_by: task.resolved_by,
    resolved_at: task.resolved_at,
    created_at: task.created_at,
    created_by: task.created_by,
    invoice_number: task.invoice?.invoice_number || 'Unknown',
    invoice_status: task.invoice?.status || 'unknown',
    shipper_name: task.invoice?.accounts?.name,
    account_slug: task.invoice?.accounts?.slug,
    assignee_user: task.assignee_user_id ? usersMap.get(task.assignee_user_id) : null,
    assignee_account: task.assignee_account_id ? accountsMap.get(task.assignee_account_id) : null,
    task_category: task.task_category,
  }));

  // Calculate counts
  const openCount = tasks.filter(t => t.task_status === 'open' || t.task_status === 'in_progress').length;
  const overdueCount = tasks.filter(t => {
    if (!t.due_date) return false;
    const dueDate = new Date(t.due_date);
    return dueDate < todayStart && (t.task_status === 'open' || t.task_status === 'in_progress');
  }).length;

  return {
    tasks,
    totalCount: tasks.length,
    openCount,
    overdueCount,
    categories: categoriesData || [],
    truncated,
  };
}

/**
 * Get a summary of tasks for the dashboard widget
 */
export async function getTaskSummary(
  accountId: string,
  accountType: string,
  userId: string
): Promise<{ openCount: number; overdueCount: number; dueTodayCount: number }> {
  const client = getSupabaseServerClient();
  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayEnd = new Date(todayStart);
  todayEnd.setDate(todayEnd.getDate() + 1);

  // TRZ-359: three counts computed by the database (`count: 'exact', head: true`), so no row reaches this server and
  // no cap applies. It used to read every invoice id of the account, then the open tasks of those invoices in one
  // `.in(...)`, and count them here: both reads stopped at PostgREST's 1,000-row cap, and with thousands of invoices
  // the id list also overflowed the request URL and the error path showed zeros.
  const countOpenTasks = (window?: { before?: string; from?: string }) => {
    let query =
      accountType === 'shipper'
        ? client
            .from('invoice_comments')
            .select('id, invoice:invoice_id!inner(account_id)', { count: 'exact', head: true })
            .eq('invoice.account_id', accountId)
        : client
            .from('invoice_comments')
            .select('id', { count: 'exact', head: true })
            .or(`assignee_user_id.eq.${filterUuid(userId)},assignee_account_id.eq.${filterUuid(accountId)}`);
    query = query.eq('is_action_item', true).in('task_status', ['open', 'in_progress']);
    if (window?.before) query = query.lt('due_date', window.before);
    if (window?.from) query = query.gte('due_date', window.from);
    return query;
  };

  try {
    const [open, overdue, dueToday] = await Promise.all([
      countOpenTasks(),
      countOpenTasks({ before: todayStart.toISOString() }),
      countOpenTasks({ from: todayStart.toISOString(), before: todayEnd.toISOString() }),
    ]);
    const failed = open.error ?? overdue.error ?? dueToday.error;
    if (failed) {
      console.error(`Error getting ${accountType === 'shipper' ? 'shipper' : 'LSP'} task summary:`, failed);
      return { openCount: 0, overdueCount: 0, dueTodayCount: 0 };
    }
    return { openCount: open.count ?? 0, overdueCount: overdue.count ?? 0, dueTodayCount: dueToday.count ?? 0 };
  } catch (error) {
    console.error('Error calculating task summary:', error);
    return { openCount: 0, overdueCount: 0, dueTodayCount: 0 };
  }
}
