import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { getInvoiceComments } from '../../_lib/server/invoice-actions';
import { InvoiceCommentsClient } from './invoice-comments-client';
import type { InvoiceTask } from '../../_lib/types';
import { AlertCircle } from 'lucide-react';
import { Card, CardContent } from '@kit/ui/card';

interface InvoiceCommentsProps {
  invoiceId: string;
  accountId: string;
  accountSlug: string;
  isLspViewing?: boolean;
  lineItems?: Array<{ id: string; description: string }>;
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

  return tasksWithDetails;
}

export async function InvoiceComments({
  invoiceId,
  accountId,
  accountSlug,
  isLspViewing = false,
  lineItems = [],
}: InvoiceCommentsProps) {
  const [commentsResult, tasks] = await Promise.all([
    getInvoiceComments(invoiceId, accountId),
    getInvoiceTasks(invoiceId),
  ]);

  // AT-CRIT-014: a failed read renders as a failure, never as sample comments.
  if (!commentsResult.ok) {
    return (
      <Card data-test="invoice-comments-error">
        <CardContent className="py-8 text-center" role="alert">
          <AlertCircle className="h-10 w-10 mx-auto mb-3 text-destructive opacity-70" />
          <p className="text-sm font-medium text-destructive">
            {commentsResult.error}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            Comments and tasks are not being shown because they could not be
            read. Reload to try again.
          </p>
        </CardContent>
      </Card>
    );
  }

  const comments = commentsResult.data;

  return (
    <InvoiceCommentsClient
      invoiceId={invoiceId}
      accountId={accountId}
      accountSlug={accountSlug}
      initialComments={comments}
      initialTasks={tasks}
      isLspViewing={isLspViewing}
      lineItems={lineItems}
    />
  );
}
