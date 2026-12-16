import 'server-only';

import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getLogger } from '@kit/shared/logger';

import featuresFlagConfig from '~/config/feature-flags.config';

interface ValidationResultForNotification {
  id: string;
  invoice_id: string;
  validation_status: string;
  total_discrepancies: number;
  total_overcharge_amount: number;
  total_line_items: number;
  matched_line_items: number;
}

interface SendValidationNotificationParams {
  accountId: string;
  invoiceId: string;
  validationResult: ValidationResultForNotification;
  invoiceNumber?: string;
  vendorName?: string;
}

/**
 * Builds the notification message based on validation outcome.
 */
function buildNotificationMessage(
  invoiceNumber: string,
  validationResult: ValidationResultForNotification,
): { body: string; type: 'info' | 'warning' } {
  const totalDiscrepancies = validationResult.total_discrepancies || 0;
  const totalOvercharge = validationResult.total_overcharge_amount || 0;

  if (totalDiscrepancies === 0) {
    return {
      body: `Invoice #${invoiceNumber} validated successfully. All charges match approved rate card.`,
      type: 'info',
    };
  }

  const formattedAmount = new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
  }).format(Math.abs(totalOvercharge));

  return {
    body: `Invoice #${invoiceNumber} has ${totalDiscrepancies} discrepancies totaling ${formattedAmount} in potential overcharges. Review required.`,
    type: 'warning',
  };
}

/**
 * Sends an in-app notification when validation completes.
 *
 * Checks the `enableNotifications` feature flag before sending.
 * Inserts into the `notifications` table using the admin client
 * (service_role has insert permission on notifications).
 *
 * @param params - The notification parameters
 * @returns A promise resolving to success/error result
 */
export async function sendValidationNotification(
  params: SendValidationNotificationParams,
): Promise<{ success: boolean; error?: string }> {
  const logger = await getLogger();
  const ctx = {
    name: 'validation_notification',
    invoiceId: params.invoiceId,
    accountId: params.accountId,
    validationResultId: params.validationResult.id,
  };

  // Check feature flag
  if (!featuresFlagConfig.enableNotifications) {
    logger.info(ctx, 'Notifications disabled by feature flag, skipping validation notification');
    return { success: true };
  }

  try {
    const adminClient = getSupabaseServerAdminClient();

    // Resolve invoice number if not provided
    let invoiceNumber = params.invoiceNumber;
    if (!invoiceNumber) {
      const { data: invoice } = await adminClient
        .from('invoices')
        .select('invoice_number')
        .eq('id', params.invoiceId)
        .single();
      invoiceNumber = invoice?.invoice_number || 'Unknown';
    }

    // Build the notification message
    const { body, type } = buildNotificationMessage(
      invoiceNumber,
      params.validationResult,
    );

    // Build the notification link to the invoice detail page
    // We use the accountId directly since the notification may be created
    // from a cron context where we don't have the slug readily available.
    // The notifications system resolves the link at display time.
    const notificationLink = `/home/${params.accountId}/invoices/${params.invoiceId}`;

    // Insert the notification
    const { error } = await adminClient.from('notifications').insert({
      account_id: params.accountId,
      type: type,
      body: body,
      link: notificationLink,
      channel: 'in_app',
      dismissed: false,
    });

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to create validation notification');
      return { success: false, error: error.message };
    }

    logger.info(ctx, 'Validation notification created successfully');
    return { success: true };
  } catch (error) {
    logger.error({ ...ctx, error }, 'Error creating validation notification');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}

/**
 * Sends an in-app notification when an invoice is set to pending_rate_card status.
 *
 * @param accountId - The account that owns the invoice
 * @param invoiceId - The invoice ID
 * @param invoiceNumber - The invoice number for display
 * @param vendorName - The vendor name for the notification message
 */
export async function sendPendingRateCardNotification(
  accountId: string,
  invoiceId: string,
  invoiceNumber?: string,
  vendorName?: string,
): Promise<{ success: boolean; error?: string }> {
  const logger = await getLogger();
  const ctx = {
    name: 'validation_notification.pending_rate_card',
    invoiceId,
    accountId,
  };

  // Check feature flag
  if (!featuresFlagConfig.enableNotifications) {
    logger.info(ctx, 'Notifications disabled by feature flag, skipping pending rate card notification');
    return { success: true };
  }

  try {
    const adminClient = getSupabaseServerAdminClient();

    // Resolve invoice number if not provided
    let resolvedInvoiceNumber = invoiceNumber;
    if (!resolvedInvoiceNumber) {
      const { data: invoice } = await adminClient
        .from('invoices')
        .select('invoice_number')
        .eq('id', invoiceId)
        .single();
      resolvedInvoiceNumber = invoice?.invoice_number || 'Unknown';
    }

    const resolvedVendorName = vendorName || 'Unknown vendor';

    const body = `Invoice #${resolvedInvoiceNumber} awaiting rate card approval for vendor ${resolvedVendorName}.`;
    const notificationLink = `/home/${accountId}/invoices/${invoiceId}`;

    const { error } = await adminClient.from('notifications').insert({
      account_id: accountId,
      type: 'info',
      body: body,
      link: notificationLink,
      channel: 'in_app',
      dismissed: false,
    });

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to create pending rate card notification');
      return { success: false, error: error.message };
    }

    logger.info(ctx, 'Pending rate card notification created successfully');
    return { success: true };
  } catch (error) {
    logger.error({ ...ctx, error }, 'Error creating pending rate card notification');
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Unknown error',
    };
  }
}
