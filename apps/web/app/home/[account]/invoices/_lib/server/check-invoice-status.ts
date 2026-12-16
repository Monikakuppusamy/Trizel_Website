'use server';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

export interface InvoiceStatusCheck {
  canValidate: boolean;
  canApprove: boolean;
  unresolvedDiscrepancies: number;
  unresolvedAmount: number;
  openTaskCount: number;
  canOverrideTaskBlock: boolean;
  reasons: string[];
}

export async function checkInvoiceStatus(invoiceId: string): Promise<InvoiceStatusCheck> {
  const client = getSupabaseServerClient();
  
  // Get invoice with line items and resolutions
  const { data: invoice, error } = await client
    .from('invoices')
    .select(`
      id,
      status,
      account_id,
      invoice_line_items(
        id,
        total_amount,
        line_item_validations(
          validation_status,
          expected_amount,
          line_item_id
        ),
        discrepancy_resolutions(
          id,
          status
        )
      )
    `)
    .eq('id', invoiceId)
    .single();
    
  if (error) {
    console.error('Error fetching invoice:', error);
    throw new Error(`Database error: ${error.message}`);
  }
  
  if (!invoice) {
    throw new Error('Invoice not found');
  }
  
  // Check for unresolved discrepancies
  const lineItems = invoice.invoice_line_items || [];
  const unresolvedItems = lineItems.filter((item: any) => {
    // Get validation info for this line item
    const validation = item.line_item_validations?.[0];
    if (!validation) return false;
    
    const hasDiscrepancy = validation.validation_status === 'discrepancy' || 
                          validation.validation_status === 'unmatched';
    
    // Check if resolved
    const hasApprovedResolution = item.discrepancy_resolutions?.some(
      (res: any) => res.status === 'approved'
    );
    
    return hasDiscrepancy && !hasApprovedResolution;
  });
  
  const unresolvedDiscrepancies = unresolvedItems.length;
  const unresolvedAmount = unresolvedItems.reduce((sum: number, item: any) => {
    const validation = item.line_item_validations?.[0];
    if (!validation) return sum;
    
    const discrepancyAmount = Math.abs((item.total_amount || 0) - (validation.expected_amount || 0));
    return sum + discrepancyAmount;
  }, 0);
  
  const reasons: string[] = [];
  let canValidate = true;
  let canApprove = false;

  // Check validation rules
  if (unresolvedDiscrepancies > 0) {
    canValidate = false;
    reasons.push(`${unresolvedDiscrepancies} line items have unresolved discrepancies`);
  }

  if (invoice.status === 'disputed') {
    canValidate = false;
    reasons.push('Invoice is in disputed status');
  }

  if (invoice.status === 'received') {
    canValidate = false;
    reasons.push('Invoice needs to be processed first');
  }

  // Can only approve if validated and no discrepancies
  if (invoice.status === 'validated' && unresolvedDiscrepancies === 0) {
    canApprove = true;
  }

  // Check for open tasks blocking approval
  let openTaskCount = 0;
  let canOverrideTaskBlock = false;

  try {
    // Get open task count
    const { data: taskCount } = await client.rpc('get_open_task_count', {
      p_invoice_id: invoiceId,
    });
    openTaskCount = taskCount || 0;

    if (openTaskCount > 0) {
      canApprove = false;
      reasons.push(`${openTaskCount} open task(s) require resolution`);

      // Check if current user can override
      const { data: user } = await client.auth.getUser();
      if (user?.user) {
        // Get invoice account_id for permission check
        const accountId = invoice.account_id;
        if (accountId) {
          const { data: hasAdminPermission } = await client.rpc('has_permission', {
            user_id: user.user.id,
            account_id: accountId,
            permission_name: 'invoices.admin',
          });

          const { data: isOwner } = await client.rpc('is_account_owner', {
            account_id: accountId,
          });

          canOverrideTaskBlock = hasAdminPermission || isOwner || false;
        }
      }
    }
  } catch (error) {
    // If task check fails, don't block approval but log the error
    console.error('Error checking open tasks:', error);
  }

  return {
    canValidate,
    canApprove,
    unresolvedDiscrepancies,
    unresolvedAmount,
    openTaskCount,
    canOverrideTaskBlock,
    reasons
  };
}