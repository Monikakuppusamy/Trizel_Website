import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { Database } from '~/lib/database.types';
import { getLogger } from '@kit/shared/logger';
import { getMailer } from '@kit/mailers';
import { renderInvoiceApprovalEmail } from '@kit/email-templates';

// Module-load Zod-validated EMAIL_FROM (Phase 49 EMDOMAIN-02 / D-03 hard-fail).
const EMAIL_FROM = z
  .string({ required_error: 'EMAIL_FROM is required' })
  .min(1)
  .parse(process.env.EMAIL_FROM);

interface ApprovalEmailData {
  approverEmail: string;
  approverName?: string;
  invoiceNumber: string;
  invoiceAmount: number;
  currency: string;
  approvalType: 'discrepancy_resolution' | 'invoice_approval' | 'status_change';
  message?: string;
  magicLink: string;
  expiresAt: string;
  requesterName: string;
  requesterEmail: string;
  accountName: string;
}

export class ApprovalEmailService {
  private readonly namespace = 'approval.email.service';

  constructor(private readonly client: SupabaseClient<Database>) {}

  async sendApprovalRequestEmail(data: ApprovalEmailData) {
    const logger = await getLogger();
    const ctx = {
      name: this.namespace,
      approverEmail: data.approverEmail,
    };

    logger.info(ctx, 'Sending approval request email...');

    try {
      // Use the new email template
      const { html, subject } = await renderInvoiceApprovalEmail({
        ...data,
        productName: process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI',
        language: 'en', // You can make this dynamic based on user preferences
      });
      
      // Use the configured mailer service
      const mailer = await getMailer();
      
      const result = await mailer.sendEmail({
        to: data.approverEmail,
        from: EMAIL_FROM,
        subject,
        html,
      });
      
      logger.info(ctx, 'Email sent successfully', { result });
      
      // Still log for development
      if (process.env.NODE_ENV === 'development') {
        console.log('\n🔗 APPROVAL MAGIC LINK FOR TESTING:');
        console.log(`To: ${data.approverEmail}`);
        console.log(`Link: ${data.magicLink}`);
        console.log(`Expires: ${data.expiresAt}\n`);
      }

      return { success: true, result };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Failed to send approval email');
      
      // In development, don't throw - just log
      if (process.env.NODE_ENV === 'development') {
        console.log('\n⚠️  EMAIL WOULD BE SENT IN PRODUCTION:');
        console.log(`To: ${data.approverEmail}`);
        console.log(`Link: ${data.magicLink}`);
        console.log(`Expires: ${data.expiresAt}\n`);
        return { success: true, result: 'dev-mode' };
      }
      
      throw error;
    }
  }

  // Remove the generateApprovalEmailHtml method as we're now using the template
}