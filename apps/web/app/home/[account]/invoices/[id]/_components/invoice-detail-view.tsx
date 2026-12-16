import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

import type { AuditTrailEntry, InvoiceComment, InvoiceTask, TaskReply } from '../../_lib/types';
import {
  getCorrectedFieldsForInvoice,
  correctedFieldsToRecord,
  type CorrectedFieldsRecord,
} from '../../_lib/server/audit-trail-helpers';
import { checkInvoiceEditable } from '../../_lib/server/check-invoice-editable';
import { enrichFxLineItems } from '../../_lib/server/enrich-fx-line-items';
import { normalizeLineItems } from '../../_lib/normalizers/extracted-data';
import type { CurrencyLineItem } from '../../_lib/schemas/enhanced-extracted-data.schema';
import { InvoiceDetailViewClient } from './invoice-detail-view-client';

interface InvoiceDetailViewProps {
  accountSlug: string;
  invoiceDetail: any;
  isLspViewing?: boolean;
}

async function getInvoiceTasks(invoiceId: string): Promise<InvoiceTask[]> {
  const client = getSupabaseServerClient();

  const { data: tasks, error } = await client
    .rpc('get_invoice_tasks', { p_invoice_id: invoiceId });

  if (error) {
    console.error('Failed to get invoice tasks:', error);
    return [];
  }

  // Get additional details for assignees
  const tasksWithDetails = await Promise.all(
    (tasks || []).map(async (task) => {
      let assigneeUser = null;
      let assigneeAccount = null;

      if (task.assignee_user_id) {
        const { data: userAccount } = await client
          .from('accounts')
          .select('id, name, email, picture_url')
          .eq('id', task.assignee_user_id)
          .eq('is_personal_account', true)
          .single();
        assigneeUser = userAccount;
      }

      if (task.assignee_account_id) {
        const { data: account } = await client
          .from('accounts')
          .select('id, name, email, picture_url')
          .eq('id', task.assignee_account_id)
          .single();
        assigneeAccount = account;
      }

      return {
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
        assignee_user: assigneeUser,
        assignee_account: assigneeAccount,
        task_category: task.category_name ? {
          id: task.task_category_id,
          name: task.category_name,
        } : null,
      } as InvoiceTask;
    })
  );

  // Fetch threaded replies for all tasks in a single query
  // Note: parent_comment_id is added by migration but types may not be regenerated yet
  const taskIds = tasksWithDetails.map(t => t.id);

  if (taskIds.length > 0) {
    type ReplyRow = {
      id: string;
      content: string;
      created_at: string;
      created_by: string;
      parent_comment_id: string;
    };

    const { data: replies } = await client
      .from('invoice_comments')
      .select('id, content, created_at, created_by, parent_comment_id')
      .in('parent_comment_id', taskIds)
      .eq('is_action_item', false)
      .order('created_at', { ascending: true })
      .returns<ReplyRow[]>();

    if (replies && replies.length > 0) {
      // Use admin client to fetch author info across organizations (RLS blocks cross-org reads)
      const adminClient = getSupabaseServerAdminClient();
      const uniqueAuthorIds = [...new Set(replies.map(r => r.created_by))];

      // Fetch personal accounts (names) and team memberships (org context) in parallel
      const [authorAccountsResult, membershipsResult] = await Promise.all([
        adminClient
          .from('accounts')
          .select('id, name, email, picture_url')
          .in('id', uniqueAuthorIds)
          .eq('is_personal_account', true),
        adminClient
          .from('accounts_memberships')
          .select('user_id, account:accounts!accounts_memberships_account_id_fkey(id, name, is_personal_account)')
          .in('user_id', uniqueAuthorIds),
      ]);

      const authorMap = new Map(
        (authorAccountsResult.data || []).map(a => [a.id, a])
      );

      // Build a map of user_id → team account name (first non-personal account)
      const orgMap = new Map<string, string>();
      for (const m of membershipsResult.data || []) {
        const acct = m.account as { id: string; name: string; is_personal_account: boolean } | null;
        if (acct && !acct.is_personal_account && !orgMap.has(m.user_id)) {
          orgMap.set(m.user_id, acct.name);
        }
      }

      // Attach replies to their parent tasks
      for (const task of tasksWithDetails) {
        task.replies = replies
          .filter(r => r.parent_comment_id === task.id)
          .map(r => {
            const author = authorMap.get(r.created_by);
            const orgName = orgMap.get(r.created_by);
            return {
              id: r.id,
              content: r.content,
              created_at: r.created_at,
              created_by: r.created_by,
              user: {
                name: author?.name || undefined,
                email: author?.email || undefined,
                picture_url: author?.picture_url || undefined,
                organization_name: orgName,
              },
            } as TaskReply;
          });
      }
    }
  }

  return tasksWithDetails;
}

export async function InvoiceDetailView({ accountSlug, invoiceDetail, isLspViewing = false }: InvoiceDetailViewProps) {
  const client = getSupabaseServerClient();
  const user = await requireUserInServerComponent();

  // Phase 50 Plan 06 Task 1 — parallel fetch of:
  //  - corrected-field map for the inline edit "corrected" badges (W-03 serialized)
  //  - status gate (canEdit derivation)
  //  - invoices.process permission for the canEdit gate (D-07)
  //  - team members, approval requests, tasks (pre-existing parallel fetches)
  //
  // Phase 50-14 (UAT Gap C): also enrich multi-currency line items with FX
  // rates from ExchangeRateService so the client-side grand total reflects
  // base-currency math rather than naively summing raw foreign amounts.
  const baseCurrency: string =
    (invoiceDetail.extracted_data as { currency?: string } | null)?.currency ??
    invoiceDetail.currency?.currency_code ??
    'USD';

  // Plan 50-16 — read-boundary normalization. Legacy seed invoices
  // (INV-VAL-006/007/008) store line items with `unit_rate` and `currency`
  // aliases; normalizeLineItems maps them to canonical `rate` and
  // `currency_code` so every downstream consumer (FX enrichment, edit form,
  // dual-write to extracted_data.line_items) sees the same shape. The
  // normalizer is idempotent on canonical input (new uploads pass through
  // unchanged), and the persisted JSONB stays in its legacy shape until the
  // user saves an edit (which writes the canonical shape back via Plan 50-13's
  // dual-write).
  const rawLineItemsUnsafe: unknown[] =
    ((invoiceDetail.extracted_data as { line_items?: unknown[] } | null)
      ?.line_items as unknown[] | undefined) ?? [];
  const rawLineItems: CurrencyLineItem[] = normalizeLineItems(rawLineItemsUnsafe);

  const [
    correctedFieldsMap,
    editCheck,
    hasProcessPermissionResult,
    teamMembersResult,
    approvalRequestsResult,
    tasks,
    fxEnrichment,
  ] = await Promise.all([
    getCorrectedFieldsForInvoice(client, invoiceDetail.id),
    checkInvoiceEditable(invoiceDetail.id),
    client.rpc('has_permission', {
      user_id: user.id,
      account_id: invoiceDetail.account_id,
      permission_name: 'invoices.process',
    }),
    client.rpc('get_account_members', { account_slug: accountSlug }),
    client.from('invoice_approval_requests')
      .select('*')
      .eq('invoice_id', invoiceDetail.id)
      .order('created_at', { ascending: false }),
    getInvoiceTasks(invoiceDetail.id),
    enrichFxLineItems({
      lineItems: rawLineItems,
      baseCurrency,
      accountId: invoiceDetail.account_id,
      invoiceDate: invoiceDetail.invoice_date ?? undefined,
    }),
  ]);

  // Replace extracted_data.line_items with the FX-enriched copy so the
  // client sees hydrated converted_amount / exchange_rate values. Non-
  // mutating — we build a new extracted_data object.
  const enrichedExtractedData = {
    ...((invoiceDetail.extracted_data as Record<string, unknown> | null) ?? {}),
    line_items: fxEnrichment.lineItems,
  };
  const enrichedInvoiceDetail = {
    ...invoiceDetail,
    extracted_data: enrichedExtractedData,
  };

  const hasProcessPermission = Boolean(hasProcessPermissionResult.data);
  const canEdit = editCheck.isEditable && hasProcessPermission;

  // W-03: Map → plain Record so it can cross the server/client boundary.
  // Client components must receive the serialized `CorrectedFieldsRecord`.
  const correctedFields: CorrectedFieldsRecord = correctedFieldsToRecord(correctedFieldsMap);

  const teamMembers = teamMembersResult.data;
  const approvalRequests = approvalRequestsResult.data;
  const approvalError = approvalRequestsResult.error;

  if (approvalError) {
    console.error('Error fetching approval requests:', approvalError);
  }

  console.log('Fetched approval requests for invoice:', invoiceDetail.id, approvalRequests);
  console.log('Fetched tasks for invoice:', invoiceDetail.id, tasks.length);

  // Debug: Check if we're getting the right invoice
  console.log('Invoice details:', {
    id: invoiceDetail.id,
    invoice_number: invoiceDetail.invoice_number,
    account_id: invoiceDetail.account_id
  });

  // Use real data from the invoice detail
  const auditTrail: AuditTrailEntry[] = (invoiceDetail.invoice_audit_trail || []).map((entry: any) => ({
    id: entry.id,
    invoice_id: entry.invoice_id,
    table_name: entry.table_name,
    record_id: entry.record_id,
    action: entry.action || 'System Action',
    changed_data: entry.changed_data,
    description: entry.description,
    timestamp: entry.timestamp || entry.created_at,
    user_id: entry.user_id,
    // User data comes from the enriched audit trail (entry.user) from invoice-queries.ts
    user: entry.user ? {
      name: entry.user.name,
      email: entry.user.email,
    } : undefined
  }));

  // Filter out threaded replies (comments with parent_comment_id) from the main comments list
  // so they only appear inline under their parent task card
  const comments: InvoiceComment[] = (invoiceDetail.invoice_comments || [])
    .filter((comment: any) => !comment.parent_comment_id)
    .map((comment: any) => ({
      id: comment.id,
      invoice_id: comment.invoice_id,
      comment_type: comment.comment_type || 'general',
      content: comment.content,
      is_pinned: comment.is_pinned || false,
      created_at: comment.created_at,
      created_by: comment.created_by,
      user: {
        email: comment.user_email || 'user@trizel.ai',
        raw_user_meta_data: {
          full_name: comment.user_name || 'User',
          avatar_url: undefined
        }
      }
    }));

  return (
    <InvoiceDetailViewClient
      accountSlug={accountSlug}
      invoiceDetail={enrichedInvoiceDetail}
      auditTrail={auditTrail}
      comments={comments}
      tasks={tasks}
      teamMembers={teamMembers || []}
      approvalRequests={(approvalRequests || []) as any}
      isLspViewing={isLspViewing}
      canEdit={canEdit}
      invoiceStatus={editCheck.invoiceStatus}
      correctedFields={correctedFields}
      fxRates={fxEnrichment.rates}
      fxMissingRates={fxEnrichment.missingRates}
    />
  );
}
