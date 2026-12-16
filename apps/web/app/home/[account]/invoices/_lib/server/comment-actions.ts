'use server';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { z } from 'zod';
import { revalidatePath } from 'next/cache';
import { assertInvoiceAccess } from '~/lib/server/assert-access';
import { createTaskReplyNotification } from './task-notifications';

const AddCommentSchema = z.object({
  invoiceId: z.string().uuid(),
  accountId: z.string().uuid(),
  content: z.string().min(1).max(5000),
  commentType: z.enum(['general', 'discrepancy', 'approval', 'system']),
  lineItemId: z.string().uuid().optional(),
  parentCommentId: z.string().uuid().optional(),
});

const UpdateCommentSchema = z.object({
  commentId: z.string().uuid(),
  content: z.string().min(1).max(5000),
});

const TogglePinSchema = z.object({
  commentId: z.string().uuid(),
  isPinned: z.boolean(),
});

export const addCommentAction = enhanceAction(
  async function(data, user) {
    // TRZ-314: the caller's own session reads the invoice in that account before anything is written.
    await assertInvoiceAccess(data.invoiceId, data.accountId);

    const client = getSupabaseServerClient();
    
    const { data: comment, error } = await client
      .from('invoice_comments')
      .insert({
        invoice_id: data.invoiceId,
        comment_type: data.commentType,
        content: data.content,
        line_item_id: data.lineItemId,
        parent_comment_id: data.parentCommentId,
        is_pinned: false,
        created_by: user.id,
      })
      .select()
      .single();

    if (error) {
      throw new Error('Failed to add comment');
    }

    // Add audit trail entry
    await client.from('invoice_audit_trail').insert({
      invoice_id: data.invoiceId,
      table_name: 'invoice_comments',
      record_id: comment.id,
      action: 'CREATE',
      changed_data: { comment_type: data.commentType, content: data.content },
      user_id: user.id,
    });

    revalidatePath(`/home/${data.accountId}/invoices/${data.invoiceId}`);

    // Get user info for the response
    const { data: accountData } = await client
      .from('accounts')
      .select('name, email')
      .eq('id', user.id)
      .single();

    // Fire reply notification if this is a threaded reply to a task (fire and forget)
    if (data.parentCommentId) {
      // Fetch the parent task description for the notification
      // The reply notification reads the task with the service-role client, so it fires only for a task the caller's own
      // session reads on this same invoice (TRZ-314).
      client
        .from('invoice_comments')
        .select('content')
        .eq('id', data.parentCommentId)
        .eq('invoice_id', data.invoiceId)
        .maybeSingle()
        .then(({ data: parentTask }) => {
          if (!parentTask) return;
          createTaskReplyNotification({
            invoiceId: data.invoiceId,
            taskId: data.parentCommentId!,
            taskDescription: parentTask.content || '',
            replyContent: data.content,
            replierUserId: user.id,
            replierName: accountData?.name || undefined,
          }).catch((error) => {
            console.error('Failed to create task reply notification:', error);
          });
        });
    }

    return {
      success: true,
      data: {
        ...comment,
        user_email: accountData?.email || user.email || 'Unknown',
        user_name: accountData?.name || 'User'
      }
    };
  },
  {
    auth: true,
    schema: AddCommentSchema,
  }
);

export const updateCommentAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();
    
    // Check if user can update this comment
    const { data: existingComment } = await client
      .from('invoice_comments')
      .select('created_by, invoice_id')
      .eq('id', data.commentId)
      .single();

    if (!existingComment || existingComment.created_by !== user.id) {
      throw new Error('You can only edit your own comments');
    }

    const { data: comment, error } = await client
      .from('invoice_comments')
      .update({
        content: data.content,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('id', data.commentId)
      .select()
      .single();

    if (error) {
      throw new Error('Failed to update comment');
    }

    // Add audit trail entry
    await client.from('invoice_audit_trail').insert({
      invoice_id: existingComment.invoice_id,
      table_name: 'invoice_comments',
      record_id: data.commentId,
      action: 'UPDATE',
      changed_data: { content: data.content },
      user_id: user.id,
    });

    return { success: true, comment };
  },
  {
    auth: true,
    schema: UpdateCommentSchema,
  }
);

export const togglePinCommentAction = enhanceAction(
  async function(data, user) {
    const client = getSupabaseServerClient();
    
    // Get the comment to find invoice_id
    const { data: existingComment } = await client
      .from('invoice_comments')
      .select('invoice_id')
      .eq('id', data.commentId)
      .single();

    if (!existingComment) {
      throw new Error('Comment not found');
    }

    const { data: comment, error } = await client
      .from('invoice_comments')
      .update({
        is_pinned: data.isPinned,
        updated_at: new Date().toISOString(),
        updated_by: user.id,
      })
      .eq('id', data.commentId)
      .select()
      .single();

    if (error) {
      throw new Error('Failed to update comment pin status');
    }

    // Add audit trail entry
    await client.from('invoice_audit_trail').insert({
      invoice_id: existingComment.invoice_id,
      table_name: 'invoice_comments',
      record_id: data.commentId,
      action: 'UPDATE',
      changed_data: { is_pinned: data.isPinned },
      user_id: user.id,
    });

    return { success: true, comment };
  },
  {
    auth: true,
    schema: TogglePinSchema,
  }
);