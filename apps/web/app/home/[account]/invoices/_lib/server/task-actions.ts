'use server';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { Database } from '~/lib/database.types';
import { createTaskAssignmentNotification, createTaskCompletionNotification } from './task-notifications';
import { assertInvoiceAccess } from '~/lib/server/assert-access';

type TaskStatus = Database['public']['Enums']['task_status'];
type SupabaseClientType = SupabaseClient<Database>;

// ============================================
// SCHEMAS
// ============================================

const CreateTaskSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  accountSlug: z.string().min(1),
  content: z.string().min(1).max(5000),
  assigneeUserId: z.string().uuid().nullable().optional(),
  assigneeAccountId: z.string().uuid().nullable().optional(),
  dueDate: z.string().datetime().nullable().optional(),
  taskCategoryId: z.string().uuid(),
  lineItemId: z.string().uuid().nullable().optional(),
}).refine(
  (data) => data.assigneeUserId || data.assigneeAccountId,
  { message: 'Either assigneeUserId or assigneeAccountId must be provided' }
);

const UpdateTaskStatusSchema = z.object({
  taskId: z.string().uuid(),
  newStatus: z.enum(['open', 'in_progress', 'resolved', 'cancelled']),
});

const ResolveTaskSchema = z.object({
  taskId: z.string().uuid(),
  accountSlug: z.string().min(1),
  resolutionNotes: z.string().max(2000).optional(),
});

const OverrideTaskSchema = z.object({
  taskId: z.string().uuid(),
  newStatus: z.enum(['open', 'in_progress', 'resolved', 'cancelled']),
  overrideReason: z.string().min(1).max(1000),
});

const GetAssignableUsersSchema = z.object({
  accountId: z.string().uuid(),
  invoiceId: z.string().uuid(),
});

const GetTaskCategoriesSchema = z.object({
  accountId: z.string().uuid(),
});

const CreateTaskCategorySchema = z.object({
  accountId: z.string().uuid(),
  categoryName: z.string().min(1).max(100),
});

const CheckApprovalBlockingSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
});

// ============================================
// CREATE TASK ACTION
// ============================================

/** Roles on the invoice's account that the assign list offers (getAssignableUsersAction). */
const ASSIGNABLE_ROLES = new Set(['vendor', 'owner', 'admin', 'member']);

/**
 * The assignee must be one getAssignableUsersAction offers the caller, asked of the caller's own session: a member of
 * the invoice's account in an assignable role, or an active vendor of that account, and only the invoice's own vendor
 * when the invoice has one (TRZ-314). Without this, the notification the service-role client writes could go to any
 * user or account id the caller names.
 */
async function assertTaskAssignee(
  client: SupabaseClientType,
  invoiceId: string,
  accountId: string,
  assigneeUserId: string | null | undefined,
  assigneeAccountId: string | null | undefined,
) {
  if (assigneeUserId) {
    const { data: account } = await client.from('accounts').select('slug').eq('id', accountId).maybeSingle();
    const { data: members } = account?.slug
      ? await client.rpc('get_account_members', { account_slug: account.slug })
      : { data: null };
    const member = (members ?? []).find((m: { user_id: string }) => m.user_id === assigneeUserId);

    if (!member || !ASSIGNABLE_ROLES.has((member.role ?? '').toLowerCase())) {
      throw new Error('The assignee is not on this account');
    }
  }

  if (assigneeAccountId) {
    const { data: invoice } = await client.from('invoices').select('vendor_account_id').eq('id', invoiceId).maybeSingle();

    if (invoice?.vendor_account_id && invoice.vendor_account_id !== assigneeAccountId) {
      throw new Error("The assignee is not this invoice's vendor");
    }

    const { data: vendor } = await client
      .from('vendor_relationships')
      .select('id')
      .eq('shipper_account_id', accountId)
      .eq('vendor_account_id', assigneeAccountId)
      .eq('vendor_status', 'active')
      .limit(1)
      .maybeSingle();

    if (!vendor) {
      throw new Error('The assignee is not a vendor of this account');
    }
  }
}

export const createTaskAction = enhanceAction(
  async function(data, user) {
    // TRZ-314: the caller's own session reads the invoice in that account, and the assignee is one the assign list
    // offers, before the service-role client writes the assignee a notification.
    await assertInvoiceAccess(data.invoiceId, data.accountId);

    const client = getSupabaseServerClient();
    await assertTaskAssignee(client, data.invoiceId, data.accountId, data.assigneeUserId, data.assigneeAccountId);

    // Create the task as a comment with is_action_item = true
    const { data: task, error } = await client
      .from('invoice_comments')
      .insert({
        invoice_id: data.invoiceId,
        comment_type: 'general',
        content: data.content,
        line_item_id: data.lineItemId || null,
        is_pinned: false,
        is_action_item: true,
        assignee_user_id: data.assigneeUserId || null,
        assignee_account_id: data.assigneeAccountId || null,
        due_date: data.dueDate || null,
        task_status: 'open' as TaskStatus,
        task_category_id: data.taskCategoryId,
        created_by: user.id,
      })
      .select(`
        *,
        task_category:task_categories(id, name)
      `)
      .single();

    if (error) {
      console.error('Failed to create task:', error);
      throw new Error('Failed to create task');
    }

    // Add audit trail entry
    await client.from('invoice_audit_trail').insert({
      invoice_id: data.invoiceId,
      table_name: 'invoice_comments',
      record_id: task.id,
      action: 'CREATE',
      changed_data: {
        type: 'task_created',
        content: data.content,
        assignee_user_id: data.assigneeUserId,
        assignee_account_id: data.assigneeAccountId,
        task_category_id: data.taskCategoryId,
      },
      user_id: user.id,
    });

    // Get invoice number for notification
    const { data: invoice } = await client
      .from('invoices')
      .select('invoice_number')
      .eq('id', data.invoiceId)
      .single();

    // Create task assignment notification (fire and forget - don't block on notification errors)
    createTaskAssignmentNotification({
      invoiceId: data.invoiceId,
      invoiceNumber: invoice?.invoice_number || undefined,
      taskId: task.id,
      taskDescription: data.content,
      accountSlug: data.accountSlug,
      assigneeUserId: data.assigneeUserId,
      assigneeAccountId: data.assigneeAccountId,
      dueDate: data.dueDate,
    }).catch((error) => {
      console.error('Failed to create task assignment notification:', error);
    });

    revalidatePath(`/home/[account]/invoices/${data.invoiceId}`);

    return {
      success: true,
      data: task,
    };
  },
  {
    auth: true,
    schema: CreateTaskSchema,
  }
);

// ============================================
// UPDATE TASK STATUS ACTION
// ============================================

export const updateTaskStatusAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();

    // Get the existing task
    const { data: existingTask, error: fetchError } = await client
      .from('invoice_comments')
      .select('*, invoice:invoices(account_id)')
      .eq('id', data.taskId)
      .eq('is_action_item', true)
      .single();

    if (fetchError || !existingTask) {
      throw new Error('Task not found');
    }

    // Check if user can update this task (assignee or account member)
    const canUpdate =
      existingTask.assignee_user_id === user.id ||
      (existingTask.assignee_account_id && await hasRoleOnAccount(client, existingTask.assignee_account_id));

    if (!canUpdate) {
      // Check if user has admin permission on the invoice's account
      const { data: hasPermission } = await client.rpc('has_permission', {
        user_id: user.id,
        account_id: existingTask.invoice?.account_id,
        permission_name: 'invoices.admin',
      });

      if (!hasPermission) {
        throw new Error('You do not have permission to update this task');
      }
    }

    // Prepare update data
    const updateData: Record<string, unknown> = {
      task_status: data.newStatus,
      updated_at: new Date().toISOString(),
      updated_by: user.id,
    };

    // Store current status as string to avoid type narrowing issues from eq filters
    const currentStatus: string = existingTask.task_status ?? '';

    // If resolving, set resolved_by and resolved_at
    if (data.newStatus === 'resolved') {
      updateData.resolved_by = user.id;
      updateData.resolved_at = new Date().toISOString();
    } else if (currentStatus === 'resolved') {
      // If reopening from resolved status, clear resolved fields
      updateData.resolved_by = null;
      updateData.resolved_at = null;
    }

    const { data: task, error } = await client
      .from('invoice_comments')
      .update(updateData)
      .eq('id', data.taskId)
      .select()
      .single();

    if (error) {
      console.error('Failed to update task status:', error);
      throw new Error('Failed to update task status');
    }

    // Add audit trail entry
    await client.from('invoice_audit_trail').insert({
      invoice_id: existingTask.invoice_id,
      table_name: 'invoice_comments',
      record_id: data.taskId,
      action: 'UPDATE',
      changed_data: {
        type: 'task_status_changed',
        old_status: existingTask.task_status,
        new_status: data.newStatus,
      },
      user_id: user.id,
    });

    revalidatePath(`/home/[account]/invoices/${existingTask.invoice_id}`);

    return { success: true, data: task };
  },
  {
    auth: true,
    schema: UpdateTaskStatusSchema,
  }
);

// ============================================
// RESOLVE TASK ACTION
// ============================================

export const resolveTaskAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();

    // Get the existing task
    const { data: existingTask, error: fetchError } = await client
      .from('invoice_comments')
      .select('*, invoice:invoices(account_id)')
      .eq('id', data.taskId)
      .eq('is_action_item', true)
      .single();

    if (fetchError || !existingTask) {
      throw new Error('Task not found');
    }

    // Check if user can resolve this task
    const canResolve =
      existingTask.assignee_user_id === user.id ||
      (existingTask.assignee_account_id && await hasRoleOnAccount(client, existingTask.assignee_account_id));

    if (!canResolve) {
      throw new Error('You do not have permission to resolve this task');
    }

    // Update task to resolved
    const { data: task, error } = await client
      .from('invoice_comments')
      .update({
        task_status: 'resolved' as TaskStatus,
        resolved_by: user.id,
        resolved_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('id', data.taskId)
      .select()
      .single();

    if (error) {
      console.error('Failed to resolve task:', error);
      throw new Error('Failed to resolve task');
    }

    // If resolution notes provided, add as a comment
    if (data.resolutionNotes) {
      await client.from('invoice_comments').insert({
        invoice_id: existingTask.invoice_id,
        comment_type: 'general',
        content: `Task resolved: ${data.resolutionNotes}`,
        line_item_id: existingTask.line_item_id,
        is_pinned: false,
        is_action_item: false,
        created_by: user.id,
      });
    }

    // Add audit trail entry
    await client.from('invoice_audit_trail').insert({
      invoice_id: existingTask.invoice_id,
      table_name: 'invoice_comments',
      record_id: data.taskId,
      action: 'UPDATE',
      changed_data: {
        type: 'task_resolved',
        resolution_notes: data.resolutionNotes,
      },
      user_id: user.id,
    });

    // Get invoice number and resolver name for notification
    const { data: invoice } = await client
      .from('invoices')
      .select('invoice_number')
      .eq('id', existingTask.invoice_id)
      .single();

    // Get resolver's name
    const { data: resolver } = await client
      .from('accounts')
      .select('name')
      .eq('id', user.id)
      .eq('is_personal_account', true)
      .single();

    // Notify task creator if they're different from the resolver
    if (existingTask.created_by && existingTask.created_by !== user.id) {
      createTaskCompletionNotification({
        invoiceId: existingTask.invoice_id,
        invoiceNumber: invoice?.invoice_number || undefined,
        taskId: data.taskId,
        taskDescription: existingTask.content || '',
        accountSlug: data.accountSlug,
        creatorUserId: existingTask.created_by,
        resolverName: resolver?.name || undefined,
        resolutionNotes: data.resolutionNotes,
      }).catch((error) => {
        console.error('Failed to create task completion notification:', error);
      });
    }

    revalidatePath(`/home/[account]/invoices/${existingTask.invoice_id}`);

    return { success: true, data: task };
  },
  {
    auth: true,
    schema: ResolveTaskSchema,
  }
);

// ============================================
// OVERRIDE TASK ACTION (Admin Only)
// ============================================

export const overrideTaskAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();

    // Get the existing task
    const { data: existingTask, error: fetchError } = await client
      .from('invoice_comments')
      .select('*, invoice:invoices(account_id)')
      .eq('id', data.taskId)
      .eq('is_action_item', true)
      .single();

    if (fetchError || !existingTask) {
      throw new Error('Task not found');
    }

    const invoiceAccountId = existingTask.invoice?.account_id;

    // Check if user has admin permission or is account owner
    const { data: hasAdminPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: invoiceAccountId,
      permission_name: 'invoices.admin',
    });

    const { data: isOwner } = await client.rpc('is_account_owner', {
      account_id: invoiceAccountId,
    });

    if (!hasAdminPermission && !isOwner) {
      throw new Error('Only admins or account owners can override tasks');
    }

    // Prepare update data
    const updateData: Record<string, unknown> = {
      task_status: data.newStatus,
      updated_at: new Date().toISOString(),
      updated_by: user.id,
    };

    // Store current status as string to avoid type narrowing issues from eq filters
    const currentStatus: string = existingTask.task_status ?? '';

    if (data.newStatus === 'resolved') {
      updateData.resolved_by = user.id;
      updateData.resolved_at = new Date().toISOString();
    } else if (currentStatus === 'resolved') {
      updateData.resolved_by = null;
      updateData.resolved_at = null;
    }

    const { data: task, error } = await client
      .from('invoice_comments')
      .update(updateData)
      .eq('id', data.taskId)
      .select()
      .single();

    if (error) {
      console.error('Failed to override task:', error);
      throw new Error('Failed to override task');
    }

    // Add system comment documenting the override
    await client.from('invoice_comments').insert({
      invoice_id: existingTask.invoice_id,
      comment_type: 'system',
      content: `Task status overridden from "${existingTask.task_status}" to "${data.newStatus}". Reason: ${data.overrideReason}`,
      line_item_id: existingTask.line_item_id,
      is_pinned: false,
      is_action_item: false,
      created_by: user.id,
    });

    // Add audit trail entry with override reason
    await client.from('invoice_audit_trail').insert({
      invoice_id: existingTask.invoice_id,
      table_name: 'invoice_comments',
      record_id: data.taskId,
      action: 'UPDATE',
      changed_data: {
        type: 'task_override',
        old_status: existingTask.task_status,
        new_status: data.newStatus,
        override_reason: data.overrideReason,
        is_admin_override: true,
      },
      user_id: user.id,
    });

    revalidatePath(`/home/[account]/invoices/${existingTask.invoice_id}`);

    return { success: true, data: task };
  },
  {
    auth: true,
    schema: OverrideTaskSchema,
  }
);

// ============================================
// GET ASSIGNABLE USERS ACTION
// ============================================

export const getAssignableUsersAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();

    // Get invoice to find the shipper account, its slug, and matched vendor
    const { data: invoice } = await client
      .from('invoices')
      .select('account_id, vendor_account_id, account:accounts!invoices_account_id_fkey(slug)')
      .eq('id', data.invoiceId)
      .single();

    if (!invoice) {
      throw new Error('Invoice not found');
    }

    const shipperAccountId = invoice.account_id;
    const accountSlug = (invoice.account as { slug: string | null })?.slug;

    // 1. Get internal team members using the RPC function
    let assignableInternal: Array<{
      type: 'internal';
      userId: string;
      accountId: null;
      name: string;
      email: string;
      role: string;
      isDefault: boolean;
    }> = [];

    if (accountSlug) {
      const { data: internalMembers } = await client.rpc('get_account_members', {
        account_slug: accountSlug,
      });

      // Filter to those with relevant roles
      assignableInternal = (internalMembers || [])
        .filter((m: { role: string }) => {
          const role = m.role?.toLowerCase() || '';
          return role === 'vendor' || role === 'owner' || role === 'admin' || role === 'member';
        })
        .map((m: { user_id: string; name: string; email: string; role: string }) => ({
          type: 'internal' as const,
          userId: m.user_id,
          accountId: null,
          name: m.name || 'Unknown',
          email: m.email || '',
          role: m.role,
          isDefault: m.role === 'owner' || m.role === 'admin',
        }));
    }

    // 2. Get external LSP accounts from vendor_relationships
    // If the invoice has a matched vendor (from rate card validation), only show that vendor.
    // If no vendor matched, show all active vendors so user can ask them to fix ABN/tax ID.
    const invoiceVendorId = invoice.vendor_account_id || null;

    let vendorQuery = client
      .from('vendor_relationships')
      .select(`
        id,
        vendor_account_id,
        vendor_name
      `)
      .eq('shipper_account_id', shipperAccountId)
      .eq('vendor_status', 'active');

    if (invoiceVendorId) {
      vendorQuery = vendorQuery.eq('vendor_account_id', invoiceVendorId);
    }

    const { data: vendorRelationships } = await vendorQuery;

    // Get LSP account details separately
    const lspAccountIds = (vendorRelationships || []).map(vr => vr.vendor_account_id);
    let lspAccounts: Record<string, { name: string; email: string | null }> = {};

    if (lspAccountIds.length > 0) {
      const { data: accounts } = await client
        .from('accounts')
        .select('id, name, email')
        .in('id', lspAccountIds);

      lspAccounts = (accounts || []).reduce((acc, a) => {
        acc[a.id] = { name: a.name, email: a.email };
        return acc;
      }, {} as Record<string, { name: string; email: string | null }>);
    }

    const assignableLSPs = (vendorRelationships || []).map(vr => ({
      type: 'lsp' as const,
      userId: null,
      accountId: vr.vendor_account_id,
      name: vr.vendor_name || lspAccounts[vr.vendor_account_id]?.name || 'Unknown LSP',
      email: lspAccounts[vr.vendor_account_id]?.email || '',
      role: 'LSP Partner',
      // When vendor is matched from rate card, mark as default so it's pre-selected
      isDefault: invoiceVendorId === vr.vendor_account_id,
    }));

    // Combine and sort (defaults first)
    const assignableUsers = [...assignableInternal, ...assignableLSPs].sort((a, b) => {
      if (a.isDefault && !b.isDefault) return -1;
      if (!a.isDefault && b.isDefault) return 1;
      return a.name.localeCompare(b.name);
    });

    return {
      success: true,
      data: {
        internal: assignableInternal,
        lsp: assignableLSPs,
        all: assignableUsers,
        defaultAssignee: assignableUsers.find(u => u.isDefault) || assignableUsers[0] || null,
        invoiceVendorId,
      }
    };
  },
  {
    auth: true,
    schema: GetAssignableUsersSchema,
  }
);

// ============================================
// GET ACCOUNT TASK CATEGORIES ACTION
// ============================================

export const getAccountTaskCategoriesAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();

    // First ensure default categories exist
    await client.rpc('ensure_default_task_categories', {
      p_account_id: data.accountId,
    });

    // Get all categories for the account
    const { data: categories, error } = await client
      .from('task_categories')
      .select('*')
      .eq('account_id', data.accountId)
      .order('is_default', { ascending: false })
      .order('name', { ascending: true });

    if (error) {
      console.error('Failed to get task categories:', error);
      throw new Error('Failed to get task categories');
    }

    return { success: true, data: categories };
  },
  {
    auth: true,
    schema: GetTaskCategoriesSchema,
  }
);

// ============================================
// CREATE TASK CATEGORY ACTION
// ============================================

export const createTaskCategoryAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();

    // Check if user has permission to create categories
    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'invoices.process',
    });

    const { data: hasAdminPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'invoices.admin',
    });

    if (!hasPermission && !hasAdminPermission) {
      throw new Error('You do not have permission to create task categories');
    }

    // Create the category
    const { data: category, error } = await client
      .from('task_categories')
      .insert({
        account_id: data.accountId,
        name: data.categoryName,
        is_default: false,
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      if (error.code === '23505') {
        throw new Error('A category with this name already exists');
      }
      console.error('Failed to create task category:', error);
      throw new Error('Failed to create task category');
    }

    return { success: true, data: category };
  },
  {
    auth: true,
    schema: CreateTaskCategorySchema,
  }
);

// ============================================
// CHECK APPROVAL BLOCKING ACTION
// ============================================

export const checkApprovalBlockingAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();

    // Check if there are open tasks
    const { data: hasOpenTasks, error: openTasksError } = await client
      .rpc('has_open_tasks', { p_invoice_id: data.invoiceId });

    if (openTasksError) {
      console.error('Failed to check open tasks:', openTasksError);
      throw new Error('Failed to check open tasks');
    }

    // Get count of open tasks
    const { data: openTaskCount, error: countError } = await client
      .rpc('get_open_task_count', { p_invoice_id: data.invoiceId });

    if (countError) {
      console.error('Failed to get open task count:', countError);
    }

    // Check if user can override (has invoices.admin or is owner)
    const { data: hasAdminPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'invoices.admin',
    });

    const { data: isOwner } = await client.rpc('is_account_owner', {
      account_id: data.accountId,
    });

    const canOverride = hasAdminPermission || isOwner;

    return {
      success: true,
      data: {
        blocked: hasOpenTasks || false,
        openTaskCount: openTaskCount || 0,
        canOverride,
      }
    };
  },
  {
    auth: true,
    schema: CheckApprovalBlockingSchema,
  }
);

// ============================================
// GET INVOICE TASKS ACTION
// ============================================

const GetInvoiceTasksSchema = z.object({
  invoiceId: z.string().uuid(),
});

export const getInvoiceTasksAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();

    // Get tasks for the invoice using the RPC function
    const { data: tasks, error } = await client
      .rpc('get_invoice_tasks', { p_invoice_id: data.invoiceId });

    if (error) {
      console.error('Failed to get invoice tasks:', error);
      throw new Error('Failed to get invoice tasks');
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
          ...task,
          assignee_user: assigneeUser,
          assignee_account: assigneeAccount,
          task_category: task.category_name ? {
            id: task.task_category_id,
            name: task.category_name,
          } : null,
        };
      })
    );

    return { success: true, data: tasksWithDetails };
  },
  {
    auth: true,
    schema: GetInvoiceTasksSchema,
  }
);

// ============================================
// HELPER FUNCTIONS
// ============================================

async function hasRoleOnAccount(client: SupabaseClientType, accountId: string): Promise<boolean> {
  const { data } = await client.rpc('has_role_on_account', {
    account_id: accountId,
  });
  return data || false;
}
