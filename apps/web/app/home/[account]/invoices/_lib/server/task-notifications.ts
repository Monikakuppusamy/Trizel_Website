import 'server-only';

import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getLogger } from '@kit/shared/logger';

interface TaskNotificationParams {
  invoiceId: string;
  invoiceNumber?: string;
  taskId: string;
  taskDescription: string;
  accountSlug: string;
}

interface AssignmentNotificationParams extends TaskNotificationParams {
  assigneeUserId?: string | null;
  assigneeAccountId?: string | null;
  dueDate?: string | null;
}

interface CompletionNotificationParams extends TaskNotificationParams {
  creatorUserId: string;
  resolverName?: string;
  resolutionNotes?: string;
}

interface ReplyNotificationParams {
  invoiceId: string;
  invoiceNumber?: string;
  taskId: string;
  taskDescription: string;
  replyContent: string;
  replierUserId: string;
  replierName?: string;
}

/**
 * Creates an in-app notification for task assignment.
 * Notifies either a specific user or all members of an LSP account.
 */
export async function createTaskAssignmentNotification(
  params: AssignmentNotificationParams
): Promise<{ success: boolean; error?: string }> {
  const logger = await getLogger();
  const ctx = {
    name: 'task_notification.assignment',
    taskId: params.taskId,
    invoiceId: params.invoiceId,
    assigneeUserId: params.assigneeUserId,
    assigneeAccountId: params.assigneeAccountId,
  };

  try {
    // Notifications must be inserted using admin client (service_role has insert permission)
    const adminClient = getSupabaseServerAdminClient();
    const client = getSupabaseServerClient();

    // Get invoice number if not provided
    let invoiceNumber = params.invoiceNumber;
    if (!invoiceNumber) {
      const { data: invoice } = await client
        .from('invoices')
        .select('invoice_number')
        .eq('id', params.invoiceId)
        .single();
      invoiceNumber = invoice?.invoice_number || 'Unknown';
    }

    // Truncate task description for notification body
    const maxDescriptionLength = 100;
    const truncatedDescription = params.taskDescription.length > maxDescriptionLength
      ? params.taskDescription.substring(0, maxDescriptionLength) + '...'
      : params.taskDescription;

    // Resolve the recipient's account slug for the notification link
    // When a task is assigned to an LSP account, the link should use the LSP's slug, not the shipper's
    let linkSlug = params.accountSlug;
    if (params.assigneeAccountId) {
      const { data: assigneeAccount } = await adminClient
        .from('accounts')
        .select('slug')
        .eq('id', params.assigneeAccountId)
        .single();
      if (assigneeAccount?.slug) {
        linkSlug = assigneeAccount.slug;
      }
    }

    // Build notification link
    const notificationLink = `/home/${linkSlug}/invoices/${params.invoiceId}?tab=comments&task=${params.taskId}`;

    // Determine notification recipient and body
    let accountId: string;
    let notificationBody: string;

    if (params.assigneeUserId) {
      // Assigned to a specific user - use their personal account ID
      accountId = params.assigneeUserId;
      notificationBody = `You have been assigned a task on Invoice #${invoiceNumber}: "${truncatedDescription}"`;
    } else if (params.assigneeAccountId) {
      // Assigned to an LSP account - notify the account
      accountId = params.assigneeAccountId;
      notificationBody = `Your team has been assigned a task on Invoice #${invoiceNumber}: "${truncatedDescription}"`;
    } else {
      logger.warn(ctx, 'No assignee specified for task notification');
      return { success: false, error: 'No assignee specified' };
    }

    // Add due date to notification if present
    if (params.dueDate) {
      const dueDate = new Date(params.dueDate);
      const formattedDate = dueDate.toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
      notificationBody += ` Due by ${formattedDate}.`;
    }

    // Create the notification
    const { error } = await adminClient.from('notifications').insert({
      account_id: accountId,
      type: 'info',
      body: notificationBody,
      link: notificationLink,
      channel: 'in_app',
      dismissed: false,
    });

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to create task assignment notification');
      return { success: false, error: error.message };
    }

    logger.info(ctx, 'Task assignment notification created successfully');
    return { success: true };
  } catch (error) {
    logger.error({ ...ctx, error }, 'Error creating task assignment notification');
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/**
 * Creates an in-app notification for task completion.
 * Notifies the task creator when their task has been resolved.
 */
export async function createTaskCompletionNotification(
  params: CompletionNotificationParams
): Promise<{ success: boolean; error?: string }> {
  const logger = await getLogger();
  const ctx = {
    name: 'task_notification.completion',
    taskId: params.taskId,
    invoiceId: params.invoiceId,
    creatorUserId: params.creatorUserId,
  };

  try {
    // Notifications must be inserted using admin client
    const adminClient = getSupabaseServerAdminClient();
    const client = getSupabaseServerClient();

    // Get invoice number if not provided
    let invoiceNumber = params.invoiceNumber;
    if (!invoiceNumber) {
      const { data: invoice } = await client
        .from('invoices')
        .select('invoice_number')
        .eq('id', params.invoiceId)
        .single();
      invoiceNumber = invoice?.invoice_number || 'Unknown';
    }

    // Resolve the creator's account slug for the notification link
    // The completion notification goes to the task creator; params.accountSlug may be the LSP's slug
    // so we need to find the creator's team account slug that owns the invoice
    let completionLinkSlug = params.accountSlug;
    try {
      const { data: invoiceData } = await client
        .from('invoices')
        .select('account:accounts!invoices_account_id_fkey(slug)')
        .eq('id', params.invoiceId)
        .single();
      const invoiceAccountSlug = (invoiceData?.account as { slug: string | null })?.slug;
      if (invoiceAccountSlug) {
        completionLinkSlug = invoiceAccountSlug;
      }
    } catch {
      // Fall back to params.accountSlug
    }

    // Build notification link
    const notificationLink = `/home/${completionLinkSlug}/invoices/${params.invoiceId}?tab=comments&task=${params.taskId}`;

    // Build notification body
    let notificationBody = `A task you created on Invoice #${invoiceNumber} has been resolved`;

    if (params.resolverName) {
      notificationBody = `Your task on Invoice #${invoiceNumber} was resolved by ${params.resolverName}`;
    }

    if (params.resolutionNotes) {
      // Truncate resolution notes if too long
      const maxNotesLength = 50;
      const truncatedNotes = params.resolutionNotes.length > maxNotesLength
        ? params.resolutionNotes.substring(0, maxNotesLength) + '...'
        : params.resolutionNotes;
      notificationBody += `: "${truncatedNotes}"`;
    }

    // Create the notification for the task creator
    const { error } = await adminClient.from('notifications').insert({
      account_id: params.creatorUserId,
      type: 'info',
      body: notificationBody,
      link: notificationLink,
      channel: 'in_app',
      dismissed: false,
    });

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to create task completion notification');
      return { success: false, error: error.message };
    }

    logger.info(ctx, 'Task completion notification created successfully');
    return { success: true };
  } catch (error) {
    logger.error({ ...ctx, error }, 'Error creating task completion notification');
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/**
 * Creates in-app notifications when someone replies to a task.
 * Notifies the task creator, task assignee, and previous repliers — excluding the replier.
 */
export async function createTaskReplyNotification(
  params: ReplyNotificationParams
): Promise<{ success: boolean; error?: string }> {
  const logger = await getLogger();
  const ctx = {
    name: 'task_notification.reply',
    taskId: params.taskId,
    invoiceId: params.invoiceId,
    replierUserId: params.replierUserId,
  };

  try {
    const adminClient = getSupabaseServerAdminClient();

    // Get invoice number if not provided
    let invoiceNumber = params.invoiceNumber;
    if (!invoiceNumber) {
      const { data: invoice } = await adminClient
        .from('invoices')
        .select('invoice_number')
        .eq('id', params.invoiceId)
        .single();
      invoiceNumber = invoice?.invoice_number || 'Unknown';
    }

    // Get the parent task to find creator and assignee
    const { data: parentTask } = await adminClient
      .from('invoice_comments')
      .select('created_by, assignee_user_id, assignee_account_id, content')
      .eq('id', params.taskId)
      .single();

    if (!parentTask) {
      logger.warn(ctx, 'Parent task not found for reply notification');
      return { success: false, error: 'Parent task not found' };
    }

    // Get all previous repliers on this task
    const { data: previousReplies } = await adminClient
      .from('invoice_comments')
      .select('created_by')
      .eq('parent_comment_id', params.taskId)
      .neq('created_by', params.replierUserId);

    // Collect unique account IDs to notify (excluding replier)
    const recipientIds = new Set<string>();

    // Task creator
    if (parentTask.created_by && parentTask.created_by !== params.replierUserId) {
      recipientIds.add(parentTask.created_by);
    }

    // Task assignee (user)
    if (parentTask.assignee_user_id && parentTask.assignee_user_id !== params.replierUserId) {
      recipientIds.add(parentTask.assignee_user_id);
    }

    // Task assignee (account — e.g. LSP team)
    if (parentTask.assignee_account_id && parentTask.assignee_account_id !== params.replierUserId) {
      recipientIds.add(parentTask.assignee_account_id);
    }

    // Previous repliers
    if (previousReplies) {
      for (const reply of previousReplies) {
        if (reply.created_by) {
          recipientIds.add(reply.created_by);
        }
      }
    }

    if (recipientIds.size === 0) {
      logger.info(ctx, 'No recipients for reply notification (replier is the only participant)');
      return { success: true };
    }

    // Build the replier display name
    const replierName = params.replierName || 'Someone';

    // Truncate reply content
    const maxLen = 80;
    const truncatedReply = params.replyContent.length > maxLen
      ? params.replyContent.substring(0, maxLen) + '...'
      : params.replyContent;

    const notificationBody = `${replierName} replied to a task on Invoice #${invoiceNumber}: "${truncatedReply}"`;

    // For each recipient, resolve their link slug and insert notification
    const notifications = [...recipientIds].map(async (accountId) => {
      // Resolve link slug — find a team account slug the recipient has access to
      let linkSlug: string | undefined;

      // Check if recipient is in the invoice's account (shipper)
      const { data: invoiceAccount } = await adminClient
        .from('invoices')
        .select('account:accounts!invoices_account_id_fkey(slug)')
        .eq('id', params.invoiceId)
        .single();

      const invoiceSlug = (invoiceAccount?.account as { slug: string | null })?.slug;

      // Check if the recipient has membership on the invoice's account
      const { data: membership } = await adminClient
        .from('accounts_memberships')
        .select('account_id')
        .eq('user_id', accountId)
        .eq('account_id', (invoiceAccount?.account as { id?: string })?.id || '')
        .maybeSingle();

      if (membership && invoiceSlug) {
        linkSlug = invoiceSlug;
      } else {
        // Recipient is likely an LSP — find their team account slug
        const { data: recipientAccount } = await adminClient
          .from('accounts')
          .select('slug')
          .eq('id', accountId)
          .eq('is_personal_account', false)
          .maybeSingle();
        linkSlug = recipientAccount?.slug || invoiceSlug || undefined;
      }

      if (!linkSlug) {
        logger.warn({ ...ctx, accountId }, 'Could not resolve link slug for reply notification');
        return;
      }

      const link = `/home/${linkSlug}/invoices/${params.invoiceId}?tab=comments&task=${params.taskId}`;

      await adminClient.from('notifications').insert({
        account_id: accountId,
        type: 'info' as const,
        body: notificationBody,
        link,
        channel: 'in_app' as const,
        dismissed: false,
      });
    });

    await Promise.all(notifications);

    logger.info({ ...ctx, recipientCount: recipientIds.size }, 'Task reply notifications created');
    return { success: true };
  } catch (error) {
    logger.error({ ...ctx, error }, 'Error creating task reply notification');
    return { success: false, error: error instanceof Error ? error.message : 'Unknown error' };
  }
}

/**
 * Prepares email notification data for task assignment.
 * Returns the data needed to send an email notification.
 */
export async function prepareTaskAssignmentEmailData(
  params: AssignmentNotificationParams & { siteUrl: string }
): Promise<{
  to: string | null;
  subject: string;
  templateId: string;
  variables: Record<string, unknown>;
}> {
  const client = getSupabaseServerClient();

  // Get invoice number if not provided
  let invoiceNumber = params.invoiceNumber;
  if (!invoiceNumber) {
    const { data: invoice } = await client
      .from('invoices')
      .select('invoice_number')
      .eq('id', params.invoiceId)
      .single();
    invoiceNumber = invoice?.invoice_number || 'Unknown';
  }

  // Get assignee email
  let assigneeEmail: string | null = null;
  let assigneeName = 'Team Member';

  if (params.assigneeUserId) {
    const { data: assignee } = await client
      .from('accounts')
      .select('email, name')
      .eq('id', params.assigneeUserId)
      .eq('is_personal_account', true)
      .single();

    if (assignee) {
      assigneeEmail = assignee.email;
      assigneeName = assignee.name || 'Team Member';
    }
  } else if (params.assigneeAccountId) {
    // For LSP accounts, get the account's email
    const { data: lspAccount } = await client
      .from('accounts')
      .select('email, name')
      .eq('id', params.assigneeAccountId)
      .single();

    if (lspAccount) {
      assigneeEmail = lspAccount.email;
      assigneeName = lspAccount.name || 'Team';
    }
  }

  const viewLink = `${params.siteUrl}/home/${params.accountSlug}/invoices/${params.invoiceId}?tab=comments&task=${params.taskId}`;

  return {
    to: assigneeEmail,
    subject: `New Task Assigned - Invoice #${invoiceNumber}`,
    templateId: 'task_assignment',
    variables: {
      assigneeName,
      invoiceNumber,
      taskDescription: params.taskDescription,
      dueDate: params.dueDate
        ? new Date(params.dueDate).toLocaleDateString('en-US', {
            month: 'short',
            day: 'numeric',
            year: 'numeric',
          })
        : null,
      viewLink,
    },
  };
}

/**
 * Prepares email notification data for task completion.
 * Returns the data needed to send an email notification.
 */
export async function prepareTaskCompletionEmailData(
  params: CompletionNotificationParams & { siteUrl: string }
): Promise<{
  to: string | null;
  subject: string;
  templateId: string;
  variables: Record<string, unknown>;
}> {
  const client = getSupabaseServerClient();

  // Get invoice number if not provided
  let invoiceNumber = params.invoiceNumber;
  if (!invoiceNumber) {
    const { data: invoice } = await client
      .from('invoices')
      .select('invoice_number')
      .eq('id', params.invoiceId)
      .single();
    invoiceNumber = invoice?.invoice_number || 'Unknown';
  }

  // Get creator email
  let creatorEmail: string | null = null;
  let creatorName = 'User';

  const { data: creator } = await client
    .from('accounts')
    .select('email, name')
    .eq('id', params.creatorUserId)
    .eq('is_personal_account', true)
    .single();

  if (creator) {
    creatorEmail = creator.email;
    creatorName = creator.name || 'User';
  }

  const viewLink = `${params.siteUrl}/home/${params.accountSlug}/invoices/${params.invoiceId}?tab=comments&task=${params.taskId}`;

  return {
    to: creatorEmail,
    subject: `Task Resolved - Invoice #${invoiceNumber}`,
    templateId: 'task_resolved',
    variables: {
      creatorName,
      invoiceNumber,
      taskDescription: params.taskDescription,
      resolvedBy: params.resolverName || 'Team Member',
      resolutionNotes: params.resolutionNotes || null,
      viewLink,
    },
  };
}
