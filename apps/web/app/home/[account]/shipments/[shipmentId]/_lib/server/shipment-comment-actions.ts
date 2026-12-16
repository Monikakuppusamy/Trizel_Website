'use server';

import 'server-only';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getCounterparties } from '../../../_lib/server/shipment-scope';

// ----------------------------------------------------------------
// Shared types
// ----------------------------------------------------------------

export type ShipmentCommentScope = 'shipment' | 'po';
export type ShipmentTaskStatus = 'open' | 'in_progress' | 'resolved' | 'cancelled';

export interface ShipmentCommentAssignee {
  kind: 'user' | 'account';
  id: string;
  name: string;
}

export interface ShipmentTaskCategory {
  id: string;
  name: string;
}

export interface ShipmentComment {
  id: string;
  shipmentId: string;
  scope: ShipmentCommentScope;
  purchaseOrderId: string | null;
  poNumber: string | null; // resolved display label, set only when scope = 'po'
  content: string;
  assignee: ShipmentCommentAssignee | null;
  authorName: string | null;
  createdAt: string;
  updatedAt: string | null;
  // Task fields — set only when isActionItem is true (see createShipmentTaskAction).
  isActionItem: boolean;
  dueDate: string | null;
  taskStatus: ShipmentTaskStatus | null;
  taskCategory: ShipmentTaskCategory | null;
  resolvedByName: string | null;
  resolvedAt: string | null;
}

export interface ShipmentLinkedPoOption {
  id: string;
  poNumber: string;
}

export interface ShipmentAssignableOption {
  kind: 'user' | 'account';
  id: string;
  name: string;
  group: 'team' | 'lsp';
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

/**
 * Resolve a batch of ids (auth user ids or account ids -- both resolve via
 * `accounts`, since a personal account's id equals its auth user id) to
 * display names in one query.
 */
async function resolveNames(
  client: ReturnType<typeof getSupabaseServerClient>,
  ids: string[],
): Promise<Map<string, string>> {
  if (ids.length === 0) return new Map();

  const { data } = await (client as any)
    .from('accounts')
    .select('id, name')
    .in('id', ids);

  return new Map((data ?? []).map((a: { id: string; name: string }) => [a.id, a.name]));
}

// ----------------------------------------------------------------
// fetchShipmentCommentsAction
// ----------------------------------------------------------------

const FetchShipmentCommentsSchema = z.object({
  shipmentId: z.string().uuid(),
  accountId: z.string().uuid(),
});

/**
 * fetchShipmentCommentsAction — all comments visible on a shipment's detail page:
 *   - shipment-scoped comments created on this shipment
 *   - PO-scoped comments for any PO this shipment is linked to (via
 *     po_shipment_links) — these are shared across every shipment linked to
 *     that PO, not just the one they were created on (see shipment_comments RLS).
 */
export const fetchShipmentCommentsAction = enhanceAction(
  async function (data): Promise<ShipmentComment[]> {
    const { shipmentId, accountId } = data;
    const client = getSupabaseServerClient();

    const { data: links } = await client
      .from('po_shipment_links')
      .select('purchase_order_id')
      .eq('shipment_id', shipmentId);

    const linkedPoIds = [
      ...new Set((links ?? []).map((l) => l.purchase_order_id)),
    ];

    const orFilter =
      linkedPoIds.length > 0
        ? `and(scope.eq.shipment,shipment_id.eq.${shipmentId}),and(scope.eq.po,purchase_order_id.in.(${linkedPoIds.join(',')}))`
        : `and(scope.eq.shipment,shipment_id.eq.${shipmentId})`;

    const { data: rows, error } = await client
      .from('shipment_comments')
      .select(
        'id, shipment_id, scope, purchase_order_id, content, assignee_user_id, assignee_account_id, created_by, created_at, updated_at, is_action_item, due_date, task_status, task_category_id, resolved_by, resolved_at',
      )
      .eq('account_id', accountId)
      .or(orFilter)
      .order('created_at', { ascending: false });

    if (error) {
      throw new Error(`Failed to fetch shipment comments: ${error.message}`);
    }

    const commentRows = rows ?? [];

    // Batch-resolve display names: authors, user-assignees, account-assignees, resolvers.
    const nameIds = [
      ...new Set(
        commentRows.flatMap((r) =>
          [r.created_by, r.assignee_user_id, r.assignee_account_id, r.resolved_by].filter(
            (v): v is string => Boolean(v),
          ),
        ),
      ),
    ];
    const nameById = await resolveNames(client as any, nameIds);

    // Batch-resolve PO numbers for po-scoped comments.
    const poIds = [
      ...new Set(
        commentRows.map((r) => r.purchase_order_id).filter((v): v is string => Boolean(v)),
      ),
    ];
    let poNumberById = new Map<string, string>();
    if (poIds.length > 0) {
      const { data: pos } = await client
        .from('purchase_orders')
        .select('id, po_number')
        .in('id', poIds);
      poNumberById = new Map((pos ?? []).map((p) => [p.id, p.po_number]));
    }

    // Batch-resolve task category names.
    const categoryIds = [
      ...new Set(
        commentRows.map((r) => r.task_category_id).filter((v): v is string => Boolean(v)),
      ),
    ];
    let categoryById = new Map<string, string>();
    if (categoryIds.length > 0) {
      const { data: categories } = await (client as any)
        .from('task_categories')
        .select('id, name')
        .in('id', categoryIds);
      categoryById = new Map(
        ((categories ?? []) as Array<{ id: string; name: string }>).map((c) => [c.id, c.name]),
      );
    }

    return commentRows.map((row) => {
      let assignee: ShipmentCommentAssignee | null = null;
      if (row.assignee_user_id) {
        assignee = {
          kind: 'user',
          id: row.assignee_user_id,
          name: nameById.get(row.assignee_user_id) ?? 'Unknown user',
        };
      } else if (row.assignee_account_id) {
        assignee = {
          kind: 'account',
          id: row.assignee_account_id,
          name: nameById.get(row.assignee_account_id) ?? 'Unknown LSP',
        };
      }

      return {
        id: row.id,
        shipmentId: row.shipment_id,
        scope: row.scope as ShipmentCommentScope,
        purchaseOrderId: row.purchase_order_id,
        poNumber: row.purchase_order_id
          ? (poNumberById.get(row.purchase_order_id) ?? null)
          : null,
        content: row.content,
        assignee,
        authorName: row.created_by ? (nameById.get(row.created_by) ?? 'Unknown user') : null,
        createdAt: row.created_at ?? '',
        updatedAt: row.updated_at ?? null,
        isActionItem: row.is_action_item,
        dueDate: row.due_date,
        taskStatus: row.is_action_item ? (row.task_status as ShipmentTaskStatus) : null,
        taskCategory: row.task_category_id
          ? { id: row.task_category_id, name: categoryById.get(row.task_category_id) ?? 'Uncategorized' }
          : null,
        resolvedByName: row.resolved_by ? (nameById.get(row.resolved_by) ?? 'Unknown user') : null,
        resolvedAt: row.resolved_at,
      };
    });
  },
  {
    auth: true,
    schema: FetchShipmentCommentsSchema,
  },
);

// ----------------------------------------------------------------
// getShipmentLinkedPurchaseOrdersAction
// ----------------------------------------------------------------

const GetLinkedPosSchema = z.object({
  shipmentId: z.string().uuid(),
  accountId: z.string().uuid(),
});

/**
 * getShipmentLinkedPurchaseOrdersAction — the POs this shipment is linked to,
 * used to populate the PO picker when a comment's scope is toggled to "PO
 * specific" (auto-selected when there's exactly one; otherwise the user
 * chooses which linked PO the comment belongs to).
 */
export const getShipmentLinkedPurchaseOrdersAction = enhanceAction(
  async function (data): Promise<ShipmentLinkedPoOption[]> {
    const { shipmentId } = data;
    const client = getSupabaseServerClient();

    const { data: links } = await client
      .from('po_shipment_links')
      .select('purchase_order_id')
      .eq('shipment_id', shipmentId);

    const poIds = [...new Set((links ?? []).map((l) => l.purchase_order_id))];
    if (poIds.length === 0) return [];

    const { data: pos } = await client
      .from('purchase_orders')
      .select('id, po_number')
      .in('id', poIds);

    return (pos ?? []).map((p) => ({ id: p.id, poNumber: p.po_number }));
  },
  {
    auth: true,
    schema: GetLinkedPosSchema,
  },
);

// ----------------------------------------------------------------
// getShipmentAssignableUsersAction
// ----------------------------------------------------------------

const GetAssignableUsersSchema = z.object({
  accountId: z.string().uuid(),
});

/**
 * getShipmentAssignableUsersAction — assignee dropdown options for a shipment
 * comment: the current account's own team members, plus its LSP/vendor
 * partners (mirrors the invoice task system's Team Members / LSP Partners
 * grouping — see task-actions.ts#getAssignableUsersAction).
 */
export const getShipmentAssignableUsersAction = enhanceAction(
  async function (data): Promise<ShipmentAssignableOption[]> {
    const { accountId } = data;
    const client = getSupabaseServerClient();

    const { data: account } = await client
      .from('accounts')
      .select('slug')
      .eq('id', accountId)
      .single();

    const team: ShipmentAssignableOption[] = [];
    if (account?.slug) {
      const { data: members } = await client.rpc('get_account_members', {
        account_slug: account.slug,
      });

      for (const m of members ?? []) {
        team.push({
          kind: 'user',
          id: m.user_id,
          name: m.name || m.email || 'Unknown user',
          group: 'team',
        });
      }
    }

    const counterparties = await getCounterparties(client as any, accountId);
    const lsp: ShipmentAssignableOption[] = counterparties
      .filter((c) => c.role === 'lsp')
      .map((c) => ({
        kind: 'account',
        id: c.counterpartyAccountId,
        name: c.counterpartyName,
        group: 'lsp',
      }));

    return [...team, ...lsp];
  },
  {
    auth: true,
    schema: GetAssignableUsersSchema,
  },
);

// ----------------------------------------------------------------
// addShipmentCommentAction
// ----------------------------------------------------------------

const AddShipmentCommentSchema = z
  .object({
    shipmentId: z.string().uuid(),
    accountId: z.string().uuid(),
    content: z.string().min(1, 'Comment cannot be empty').max(4000),
    scope: z.enum(['shipment', 'po']),
    purchaseOrderId: z.string().uuid().optional(),
  })
  .refine((v) => v.scope !== 'po' || Boolean(v.purchaseOrderId), {
    message: 'A PO-specific comment must specify purchaseOrderId',
    path: ['purchaseOrderId'],
  });

/**
 * addShipmentCommentAction — create a plain comment on a shipment (no
 * assignee — that's a task-only concept, see createShipmentTaskAction). When
 * scope is 'po', the insert RLS policy independently verifies
 * purchaseOrderId is actually linked to shipmentId via po_shipment_links —
 * this both prevents spoofing an unrelated PO and is what lets any shipment
 * sharing that PO post/reply to the same thread.
 */
export const addShipmentCommentAction = enhanceAction(
  async function (data, user): Promise<ShipmentComment> {
    const { shipmentId, accountId, content, scope, purchaseOrderId } = data;

    const client = getSupabaseServerClient();

    const { data: row, error } = await client
      .from('shipment_comments')
      .insert({
        shipment_id: shipmentId,
        account_id: accountId,
        content,
        scope,
        purchase_order_id: scope === 'po' ? purchaseOrderId : null,
      })
      .select('id, shipment_id, scope, purchase_order_id, content, created_by, created_at, updated_at')
      .single();

    if (error || !row) {
      throw new Error(`Failed to add comment: ${error?.message ?? 'unknown error'}`);
    }

    // Resolve the author's display name for the immediate optimistic-UI response.
    const nameById = await resolveNames(client as any, row.created_by ? [row.created_by] : []);

    let poNumber: string | null = null;
    if (row.purchase_order_id) {
      const { data: po } = await client
        .from('purchase_orders')
        .select('po_number')
        .eq('id', row.purchase_order_id)
        .single();
      poNumber = po?.po_number ?? null;
    }

    revalidatePath('/home/[account]/shipments/[shipmentId]', 'page');

    return {
      id: row.id,
      shipmentId: row.shipment_id,
      scope: row.scope as ShipmentCommentScope,
      purchaseOrderId: row.purchase_order_id,
      poNumber,
      content: row.content,
      assignee: null,
      authorName: row.created_by ? (nameById.get(row.created_by) ?? user.email ?? 'You') : null,
      createdAt: row.created_at ?? new Date().toISOString(),
      updatedAt: row.updated_at ?? null,
      isActionItem: false,
      dueDate: null,
      taskStatus: null,
      taskCategory: null,
      resolvedByName: null,
      resolvedAt: null,
    };
  },
  {
    auth: true,
    schema: AddShipmentCommentSchema,
  },
);

// ----------------------------------------------------------------
// getShipmentTaskCategoriesAction / createShipmentTaskCategoryAction
// ----------------------------------------------------------------

const GetTaskCategoriesSchema = z.object({
  accountId: z.string().uuid(),
});

/**
 * getShipmentTaskCategoriesAction — task categories for the account. Reuses
 * the same public.task_categories table the invoice task system already
 * writes to (account_id-scoped, no per-module partition — see the
 * shipment_comment_tasks migration), so any categories an account already
 * created for invoice tasks show up here too.
 */
export const getShipmentTaskCategoriesAction = enhanceAction(
  async function (data): Promise<ShipmentTaskCategory[]> {
    const { accountId } = data;
    const client = getSupabaseServerClient();

    const { data: categories, error } = await (client as any)
      .from('task_categories')
      .select('id, name')
      .eq('account_id', accountId)
      .order('name', { ascending: true });

    if (error) {
      throw new Error(`Failed to fetch task categories: ${error.message}`);
    }

    return (categories ?? []) as ShipmentTaskCategory[];
  },
  {
    auth: true,
    schema: GetTaskCategoriesSchema,
  },
);

const CreateTaskCategorySchema = z.object({
  accountId: z.string().uuid(),
  name: z.string().min(1, 'Category name is required').max(100),
});

/**
 * createShipmentTaskCategoryAction — add a new task category for the account.
 */
export const createShipmentTaskCategoryAction = enhanceAction(
  async function (data): Promise<ShipmentTaskCategory> {
    const { accountId, name } = data;
    const client = getSupabaseServerClient();

    const { data: category, error } = await (client as any)
      .from('task_categories')
      .insert({ account_id: accountId, name })
      .select('id, name')
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new Error(`A category named "${name}" already exists`);
      }
      throw new Error(`Failed to create category: ${error.message}`);
    }

    return category as ShipmentTaskCategory;
  },
  {
    auth: true,
    schema: CreateTaskCategorySchema,
  },
);

// ----------------------------------------------------------------
// createShipmentTaskAction
// ----------------------------------------------------------------

const CreateShipmentTaskSchema = z
  .object({
    shipmentId: z.string().uuid(),
    accountId: z.string().uuid(),
    content: z.string().min(1, 'Task description is required').max(4000),
    scope: z.enum(['shipment', 'po']),
    purchaseOrderId: z.string().uuid().optional(),
    assigneeUserId: z.string().uuid().optional(),
    assigneeAccountId: z.string().uuid().optional(),
    taskCategoryId: z.string().uuid().optional(),
    dueDate: z.string().optional(),
  })
  .refine((v) => v.scope !== 'po' || Boolean(v.purchaseOrderId), {
    message: 'A PO-specific task must specify purchaseOrderId',
    path: ['purchaseOrderId'],
  })
  .refine((v) => Boolean(v.assigneeUserId) !== Boolean(v.assigneeAccountId), {
    message: 'A task must have exactly one assignee',
    path: ['assigneeUserId'],
  });

/**
 * createShipmentTaskAction — create a task on a shipment (a shipment_comments
 * row with is_action_item = true). Same scope/PO rules as a plain comment —
 * a PO-specific task is shared across every shipment linked to that PO, and
 * an assignee is required (enforced by the shipment_comments_task_assignee_check
 * constraint as well, so this is defence-in-depth, not the only guard).
 */
export const createShipmentTaskAction = enhanceAction(
  async function (data, user): Promise<ShipmentComment> {
    const {
      shipmentId,
      accountId,
      content,
      scope,
      purchaseOrderId,
      assigneeUserId,
      assigneeAccountId,
      taskCategoryId,
      dueDate,
    } = data;

    const client = getSupabaseServerClient();

    const { data: row, error } = await client
      .from('shipment_comments')
      .insert({
        shipment_id: shipmentId,
        account_id: accountId,
        content,
        scope,
        purchase_order_id: scope === 'po' ? purchaseOrderId : null,
        assignee_user_id: assigneeUserId ?? null,
        assignee_account_id: assigneeAccountId ?? null,
        is_action_item: true,
        task_status: 'open',
        task_category_id: taskCategoryId ?? null,
        due_date: dueDate ? new Date(dueDate).toISOString() : null,
      })
      .select(
        'id, shipment_id, scope, purchase_order_id, content, assignee_user_id, assignee_account_id, created_by, created_at, updated_at, is_action_item, due_date, task_status, task_category_id, resolved_by, resolved_at',
      )
      .single();

    if (error || !row) {
      throw new Error(`Failed to create task: ${error?.message ?? 'unknown error'}`);
    }

    const nameIds = [row.created_by, row.assignee_user_id, row.assignee_account_id].filter(
      (v): v is string => Boolean(v),
    );
    const nameById = await resolveNames(client as any, nameIds);

    let poNumber: string | null = null;
    if (row.purchase_order_id) {
      const { data: po } = await client
        .from('purchase_orders')
        .select('po_number')
        .eq('id', row.purchase_order_id)
        .single();
      poNumber = po?.po_number ?? null;
    }

    let categoryName: string | null = null;
    if (row.task_category_id) {
      const { data: category } = await (client as any)
        .from('task_categories')
        .select('name')
        .eq('id', row.task_category_id)
        .single();
      categoryName = category?.name ?? null;
    }

    let assignee: ShipmentCommentAssignee | null = null;
    if (row.assignee_user_id) {
      assignee = {
        kind: 'user',
        id: row.assignee_user_id,
        name: nameById.get(row.assignee_user_id) ?? 'Unknown user',
      };
    } else if (row.assignee_account_id) {
      assignee = {
        kind: 'account',
        id: row.assignee_account_id,
        name: nameById.get(row.assignee_account_id) ?? 'Unknown LSP',
      };
    }

    revalidatePath('/home/[account]/shipments/[shipmentId]', 'page');

    return {
      id: row.id,
      shipmentId: row.shipment_id,
      scope: row.scope as ShipmentCommentScope,
      purchaseOrderId: row.purchase_order_id,
      poNumber,
      content: row.content,
      assignee,
      authorName: row.created_by ? (nameById.get(row.created_by) ?? user.email ?? 'You') : null,
      createdAt: row.created_at ?? new Date().toISOString(),
      updatedAt: row.updated_at ?? null,
      isActionItem: true,
      dueDate: row.due_date,
      taskStatus: row.task_status as ShipmentTaskStatus,
      taskCategory: row.task_category_id
        ? { id: row.task_category_id, name: categoryName ?? 'Uncategorized' }
        : null,
      resolvedByName: null,
      resolvedAt: null,
    };
  },
  {
    auth: true,
    schema: CreateShipmentTaskSchema,
  },
);

// ----------------------------------------------------------------
// updateShipmentTaskStatusAction
// ----------------------------------------------------------------

const UpdateShipmentTaskStatusSchema = z.object({
  commentId: z.string().uuid(),
  taskStatus: z.enum(['open', 'in_progress', 'resolved', 'cancelled']),
});

/**
 * updateShipmentTaskStatusAction — change a task's status. Authorization is
 * enforced by the shipment_comments_update RLS policy (the assignee, the
 * comment's author, or the account owner) — this action just performs the
 * write and derives resolved_by/resolved_at from the new status. Returns the
 * resolver's display name so the caller can update its optimistic UI without
 * a full refetch.
 */
export const updateShipmentTaskStatusAction = enhanceAction(
  async function (
    data,
    user,
  ): Promise<{ success: true; resolvedByName: string | null; resolvedAt: string | null }> {
    const { commentId, taskStatus } = data;
    const client = getSupabaseServerClient();

    const isResolved = taskStatus === 'resolved';
    const resolvedAt = isResolved ? new Date().toISOString() : null;

    const { error } = await client
      .from('shipment_comments')
      .update({
        task_status: taskStatus,
        resolved_by: isResolved ? user.id : null,
        resolved_at: resolvedAt,
      })
      .eq('id', commentId)
      .eq('is_action_item', true);

    if (error) {
      throw new Error(`Failed to update task status: ${error.message}`);
    }

    let resolvedByName: string | null = null;
    if (isResolved) {
      const nameById = await resolveNames(client as any, [user.id]);
      resolvedByName = nameById.get(user.id) ?? user.email ?? 'You';
    }

    revalidatePath('/home/[account]/shipments/[shipmentId]', 'page');

    return { success: true, resolvedByName, resolvedAt };
  },
  {
    auth: true,
    schema: UpdateShipmentTaskStatusSchema,
  },
);

