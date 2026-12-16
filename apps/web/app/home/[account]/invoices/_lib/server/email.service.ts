import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { renderInvoiceValidationEmail } from '@kit/email-templates';
import { getMailer } from '@kit/mailers';
import { getLogger } from '@kit/shared/logger';
import { Database } from '~/lib/database.types';

interface SendValidationEmailParams {
  recipientEmail: string;
  recipientName: string;
  invoiceNumber: string;
  discrepancyCount: number;
  totalSavings: number;
  invoiceId: string;
  accountSlug: string;
  accountName: string;
  validationDetails?: {
    matchedItems: number;
    totalItems: number;
    overchargeAmount: number;
    underchargeAmount: number;
  };
}

export async function sendInvoiceValidationEmail(params: SendValidationEmailParams) {
  const logger = await getLogger();
  const ctx = {
    name: 'email.invoice-validation',
    invoiceId: params.invoiceId,
    recipientEmail: params.recipientEmail,
  };

  try {
    logger.info(ctx, 'Sending invoice validation email...');

    const mailer = await getMailer();
    
    const reviewLink = `${process.env.NEXT_PUBLIC_SITE_URL}/home/${params.accountSlug}/invoices/${params.invoiceId}`;
    
    const { html, subject } = await renderInvoiceValidationEmail({
      recipientName: params.recipientName,
      invoiceNumber: params.invoiceNumber,
      discrepancyCount: params.discrepancyCount,
      totalSavings: params.totalSavings,
      reviewLink,
      productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI',
      accountName: params.accountName,
      validationDetails: params.validationDetails,
    });
    
    await mailer.sendEmail({
      to: params.recipientEmail,
      from: process.env.EMAIL_FROM!,
      subject,
      html,
    });

    logger.info(ctx, 'Invoice validation email sent successfully');
  } catch (error) {
    logger.error({ ...ctx, error }, 'Failed to send invoice validation email');
    throw error;
  }
}

export class InvoiceEmailService {
  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Send validation emails to account managers
   */
  async sendValidationNotifications(
    validationResultId: string,
    accountId: string,
  ) {
    const logger = await getLogger();
    const ctx = {
      name: 'invoice-email-service',
      validationResultId,
      accountId,
    };

    try {
      // Get validation result details
      const { data: validation, error: validationError } = await this.client
        .from('invoice_validation_results')
        .select(`
          *,
          invoice:invoices!inner(
            invoice_number,
            account:accounts!inner(
              id,
              name,
              slug
            )
          )
        `)
        .eq('id', validationResultId)
        .single() as { data: any; error: any };

      if (validationError || !validation) {
        throw new Error('Validation result not found');
      }

      // Get account managers (users with billing.manage permission)
      const { data: accountManagers, error: managersError } = await this.client
        .rpc('get_account_members', { account_slug: validation.invoice.account.slug })
        .eq('has_permission', true);

      if (managersError) {
        logger.error({ ...ctx, error: managersError }, 'Failed to get account managers');
        return;
      }

      // Send email to each account manager
      const emailPromises = accountManagers.map(async (manager: any) => {
        try {
          await sendInvoiceValidationEmail({
            recipientEmail: manager.email,
            recipientName: manager.name || manager.email.split('@')[0],
            invoiceNumber: validation.invoice.invoice_number || '',
            discrepancyCount: validation.total_discrepancies || 0,
            totalSavings: validation.total_savings_amount || 0,
            invoiceId: validation.invoice_id,
            accountSlug: validation.invoice.account.slug,
            accountName: validation.invoice.account.name,
            validationDetails: {
              matchedItems: validation.matched_line_items || 0,
              totalItems: validation.total_line_items || 0,
              overchargeAmount: validation.total_overcharge_amount || 0,
              underchargeAmount: validation.total_undercharge_amount || 0,
            },
          });
        } catch (error) {
          logger.error(
            { ...ctx, error, managerEmail: manager.email },
            'Failed to send email to manager',
          );
        }
      });

      await Promise.all(emailPromises);

      logger.info(
        { ...ctx, emailsSent: accountManagers.length },
        'Validation notifications sent',
      );
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to send validation notifications');
      throw error;
    }
  }

  /**
   * Send resolution invitation email
   */
  async sendResolutionInvitation(params: {
    inviterName: string;
    inviterEmail: string;
    approverEmail: string;
    approverName: string;
    invoiceNumber: string;
    discrepancyCount: number;
    resolutionLink: string;
    accountName: string;
  }) {
    const logger = await getLogger();
    const mailer = await getMailer();

    try {
      const subject = `Action Required: Approve resolution for Invoice ${params.invoiceNumber}`;
      
      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Invoice Discrepancy Resolution Request</h2>
          <p>Hello ${params.approverName},</p>
          <p>${params.inviterName} has requested your approval to resolve ${params.discrepancyCount} discrepancies found in invoice <strong>${params.invoiceNumber}</strong> for ${params.accountName}.</p>
          
          <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="margin-top: 0;">Resolution Summary</h3>
            <p><strong>Invoice:</strong> ${params.invoiceNumber}</p>
            <p><strong>Discrepancies:</strong> ${params.discrepancyCount}</p>
            <p><strong>Requested by:</strong> ${params.inviterName}</p>
          </div>
          
          <p>Please review the proposed resolutions and provide your approval.</p>
          
          <div style="text-align: center; margin: 30px 0;">
            <a href="${params.resolutionLink}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
              Review & Approve
            </a>
          </div>
          
          <p style="color: #6b7280; font-size: 14px;">
            This is an automated notification. If you have questions, please contact ${params.inviterName} at ${params.inviterEmail}.
          </p>
        </div>
      `;

      await mailer.sendEmail({
        to: params.approverEmail,
        from: process.env.EMAIL_FROM!,
        subject,
        html,
      });

      logger.info(
        {
          approverEmail: params.approverEmail,
          invoiceNumber: params.invoiceNumber,
        },
        'Resolution invitation sent',
      );
    } catch (error) {
      logger.error({ error }, 'Failed to send resolution invitation');
      throw error;
    }
  }
}