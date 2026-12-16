import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { Database } from '~/lib/database.types';
import { getLogger } from '@kit/shared/logger';
import { getMailer } from '@kit/mailers';

// Module-load Zod-validated EMAIL_FROM (Phase 49 EMDOMAIN-02 / D-03 hard-fail).
// PATTERNS.md tripwire #4: read MUST live at module top, NOT inside getFromAddress().
// Sibling getSiteUrl() is intentionally untouched per D-07.
const EMAIL_FROM = z
  .string({ required_error: 'EMAIL_FROM is required' })
  .min(1)
  .parse(process.env.EMAIL_FROM);

interface ApprovalNotificationData {
  rateCardId: string;
  rateCardName: string;
  vendorName: string;
  shipperAccountId: string;
  approvers: Array<{
    email: string;
    name: string;
    role: string;
  }>;
}

export class RateCardNotificationService {
  private readonly namespace = 'rate-cards.notifications';

  constructor(private readonly client: SupabaseClient<Database>) {}

  private async getAccountSlug(accountId: string): Promise<string | null> {
    const { data, error } = await this.client
      .from('accounts')
      .select('slug')
      .eq('id', accountId)
      .single();

    if (error || !data) {
      return null;
    }

    return data.slug;
  }

  private getFromAddress(): string {
    return EMAIL_FROM;
  }

  private getSiteUrl(): string {
    return process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';
  }

  /**
   * Resolve the account members who hold the rate_cards.manage permission
   * on the given account — the recipients for expiry notifications.
   */
  private async getRateCardManagers(
    accountId: string,
  ): Promise<Array<{ email: string; name: string | null }>> {
    const { data: roles, error: rolesError } = await this.client
      .from('role_permissions')
      .select('role')
      .eq('permission', 'rate_cards.manage');

    if (rolesError || !roles || roles.length === 0) {
      return [];
    }

    const roleNames = roles.map((r) => r.role);

    const { data: members, error: membersError } = await this.client
      .from('accounts_memberships')
      .select('user_id')
      .eq('account_id', accountId)
      .in('account_role', roleNames);

    if (membersError || !members || members.length === 0) {
      return [];
    }

    const userIds = members.map((m) => m.user_id);

    const { data: people, error: peopleError } = await this.client
      .from('accounts')
      .select('id, name, email')
      .in('id', userIds)
      .not('email', 'is', null);

    if (peopleError || !people) {
      return [];
    }

    return people
      .filter((p): p is typeof p & { email: string } => Boolean(p.email))
      .map((p) => ({ email: p.email, name: p.name }));
  }

  async notifyApprovers(data: ApprovalNotificationData) {
    const logger = await getLogger();
    const ctx = {
      name: this.namespace,
      rateCardId: data.rateCardId,
      shipperAccountId: data.shipperAccountId
    };

    logger.info(ctx, `Sending approval notifications for rate card ${data.rateCardName}`);

    try {
      const mailer = await getMailer();
      const accountSlug = await this.getAccountSlug(data.shipperAccountId);
      const reviewLink = accountSlug
        ? `${this.getSiteUrl()}/home/${accountSlug}/rate-cards`
        : `${this.getSiteUrl()}/home`;

      const subject = `Rate Card Approval Required: ${data.rateCardName} from ${data.vendorName}`;

      const emailPromises = data.approvers.map(async (approver) => {
        const approverCtx = { ...ctx, approverEmail: approver.email };

        try {
          const html = `
            <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
              <h2>Rate Card Approval Required</h2>
              <p>Hello ${approver.name},</p>
              <p>A new rate card requires your approval as <strong>${approver.role}</strong>.</p>

              <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
                <h3 style="margin-top: 0;">Rate Card Details</h3>
                <p><strong>Rate Card:</strong> ${data.rateCardName}</p>
                <p><strong>Vendor:</strong> ${data.vendorName}</p>
              </div>

              <p>Please review the rate card and provide your approval or feedback.</p>

              <div style="text-align: center; margin: 30px 0;">
                <a href="${reviewLink}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
                  Review Rate Card
                </a>
              </div>

              <p style="color: #6b7280; font-size: 14px;">
                This is an automated notification from Trizel AI. Please do not reply to this email.
              </p>
            </div>
          `;

          await mailer.sendEmail({
            to: approver.email,
            from: this.getFromAddress(),
            subject,
            html,
          });

          logger.info(approverCtx, 'Approval notification sent successfully');
        } catch (error) {
          logger.error({ ...approverCtx, error }, 'Failed to send approval notification to approver');
        }
      });

      await Promise.all(emailPromises);

      return { success: true, notificationsSent: data.approvers.length };

    } catch (error) {
      logger.error({ ...ctx, error }, 'Error sending approval notifications');
      return { success: false, notificationsSent: 0 };
    }
  }

  async notifyVendorOfApproval(data: {
    rateCardId: string;
    rateCardName: string;
    vendorAccountId: string;
    vendorEmail: string;
    status: 'approved' | 'rejected';
    comments?: string;
  }) {
    const logger = await getLogger();
    const ctx = {
      name: this.namespace,
      rateCardId: data.rateCardId,
      vendorAccountId: data.vendorAccountId,
      status: data.status
    };

    logger.info(ctx, `Notifying vendor of rate card ${data.status}`);

    try {
      const mailer = await getMailer();
      const vendorSlug = await this.getAccountSlug(data.vendorAccountId);
      const rateCardsLink = vendorSlug
        ? `${this.getSiteUrl()}/home/${vendorSlug}/rate-cards`
        : `${this.getSiteUrl()}/home`;

      const statusLabel = data.status === 'approved' ? 'Approved' : 'Rejected';
      const statusColor = data.status === 'approved' ? '#16a34a' : '#dc2626';
      const subject = `Rate Card ${statusLabel}: ${data.rateCardName}`;

      const commentsSection = data.comments
        ? `
          <div style="background-color: #fef3c7; padding: 16px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #f59e0b;">
            <h4 style="margin-top: 0;">Comments</h4>
            <p>${data.comments}</p>
          </div>
        `
        : '';

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Rate Card ${statusLabel}</h2>
          <p>Your rate card <strong>${data.rateCardName}</strong> has been <span style="color: ${statusColor}; font-weight: bold;">${data.status}</span>.</p>

          <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="margin-top: 0;">Rate Card Details</h3>
            <p><strong>Rate Card:</strong> ${data.rateCardName}</p>
            <p><strong>Status:</strong> <span style="color: ${statusColor};">${statusLabel}</span></p>
          </div>

          ${commentsSection}

          <div style="text-align: center; margin: 30px 0;">
            <a href="${rateCardsLink}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
              View Rate Cards
            </a>
          </div>

          <p style="color: #6b7280; font-size: 14px;">
            This is an automated notification from Trizel AI. Please do not reply to this email.
          </p>
        </div>
      `;

      await mailer.sendEmail({
        to: data.vendorEmail,
        from: this.getFromAddress(),
        subject,
        html,
      });

      logger.info(ctx, `Vendor ${data.status} notification sent successfully`);

      return { success: true };

    } catch (error) {
      logger.error({ ...ctx, error }, 'Error notifying vendor');
      return { success: false };
    }
  }

  async notifyOfRevisionRequest(data: {
    rateCardId: string;
    rateCardName: string;
    vendorAccountId: string;
    vendorEmail: string;
    revisionComments: string;
    requestedBy: string;
  }) {
    const logger = await getLogger();
    const ctx = {
      name: this.namespace,
      rateCardId: data.rateCardId,
      vendorAccountId: data.vendorAccountId
    };

    logger.info(ctx, 'Sending revision request notification');

    try {
      const mailer = await getMailer();
      const vendorSlug = await this.getAccountSlug(data.vendorAccountId);
      const rateCardsLink = vendorSlug
        ? `${this.getSiteUrl()}/home/${vendorSlug}/rate-cards`
        : `${this.getSiteUrl()}/home`;

      const subject = `Rate Card Revision Requested: ${data.rateCardName}`;

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Rate Card Revision Requested</h2>
          <p>A revision has been requested for your rate card <strong>${data.rateCardName}</strong>.</p>

          <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
            <h3 style="margin-top: 0;">Revision Details</h3>
            <p><strong>Rate Card:</strong> ${data.rateCardName}</p>
            <p><strong>Requested by:</strong> ${data.requestedBy}</p>
          </div>

          <div style="background-color: #fef3c7; padding: 16px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #f59e0b;">
            <h4 style="margin-top: 0;">Revision Comments</h4>
            <p>${data.revisionComments}</p>
          </div>

          <p>Please review the comments and submit an updated rate card.</p>

          <div style="text-align: center; margin: 30px 0;">
            <a href="${rateCardsLink}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
              View Rate Cards
            </a>
          </div>

          <p style="color: #6b7280; font-size: 14px;">
            This is an automated notification from Trizel AI. Please do not reply to this email.
          </p>
        </div>
      `;

      await mailer.sendEmail({
        to: data.vendorEmail,
        from: this.getFromAddress(),
        subject,
        html,
      });

      logger.info(ctx, 'Revision request notification sent successfully');

      return { success: true };

    } catch (error) {
      logger.error({ ...ctx, error }, 'Error sending revision notification');
      return { success: false };
    }
  }

  async notifyRateCardExpiringSoon(data: {
    rateCardId: string;
    rateCardName: string;
    vendorName: string;
    accountId: string;
    effectiveTo: string;
    daysRemaining: number;
  }) {
    const logger = await getLogger();
    const ctx = {
      name: this.namespace,
      rateCardId: data.rateCardId,
      accountId: data.accountId,
    };

    logger.info(ctx, `Sending expiring-soon notification for rate card ${data.rateCardName}`);

    try {
      const recipients = await this.getRateCardManagers(data.accountId);

      if (recipients.length === 0) {
        logger.warn(ctx, 'No rate_cards.manage recipients found for expiring-soon notification');
        return { success: true, notificationsSent: 0 };
      }

      const mailer = await getMailer();
      const accountSlug = await this.getAccountSlug(data.accountId);
      const rateCardsLink = accountSlug
        ? `${this.getSiteUrl()}/home/${accountSlug}/rate-cards`
        : `${this.getSiteUrl()}/home`;

      const subject = `Rate Card Expiring Soon: ${data.rateCardName}`;

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Rate Card Expiring Soon</h2>
          <p>Your rate card <strong>${data.rateCardName}</strong> is expiring in <strong>${data.daysRemaining} day${data.daysRemaining === 1 ? '' : 's'}</strong>.</p>

          <div style="background-color: #fef3c7; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #f59e0b;">
            <h3 style="margin-top: 0;">Rate Card Details</h3>
            <p><strong>Rate Card:</strong> ${data.rateCardName}</p>
            <p><strong>Vendor:</strong> ${data.vendorName}</p>
            <p><strong>Expires On:</strong> ${data.effectiveTo}</p>
          </div>

          <p>Please review and renew this rate card if needed before it expires.</p>

          <div style="text-align: center; margin: 30px 0;">
            <a href="${rateCardsLink}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
              View Rate Cards
            </a>
          </div>

          <p style="color: #6b7280; font-size: 14px;">
            This is an automated notification from Trizel AI. Please do not reply to this email.
          </p>
        </div>
      `;

      const emailPromises = recipients.map(async (recipient) => {
        const recipientCtx = { ...ctx, recipientEmail: recipient.email };

        try {
          await mailer.sendEmail({
            to: recipient.email,
            from: this.getFromAddress(),
            subject,
            html,
          });

          logger.info(recipientCtx, 'Expiring-soon notification sent successfully');
        } catch (error) {
          logger.error({ ...recipientCtx, error }, 'Failed to send expiring-soon notification');
          throw error;
        }
      });

      await Promise.all(emailPromises);

      return { success: true, notificationsSent: recipients.length };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error sending expiring-soon notifications');
      return { success: false, notificationsSent: 0 };
    }
  }

  async notifyRateCardExpired(data: {
    rateCardId: string;
    rateCardName: string;
    vendorName: string;
    accountId: string;
    effectiveTo: string;
  }) {
    const logger = await getLogger();
    const ctx = {
      name: this.namespace,
      rateCardId: data.rateCardId,
      accountId: data.accountId,
    };

    logger.info(ctx, `Sending expired notification for rate card ${data.rateCardName}`);

    try {
      const recipients = await this.getRateCardManagers(data.accountId);

      if (recipients.length === 0) {
        logger.warn(ctx, 'No rate_cards.manage recipients found for expired notification');
        return { success: true, notificationsSent: 0 };
      }

      const mailer = await getMailer();
      const accountSlug = await this.getAccountSlug(data.accountId);
      const rateCardsLink = accountSlug
        ? `${this.getSiteUrl()}/home/${accountSlug}/rate-cards`
        : `${this.getSiteUrl()}/home`;

      const subject = `Rate Card Expired: ${data.rateCardName}`;

      const html = `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <h2>Rate Card Expired</h2>
          <p>Your rate card <strong>${data.rateCardName}</strong> has expired.</p>

          <div style="background-color: #fee2e2; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #dc2626;">
            <h3 style="margin-top: 0;">Rate Card Details</h3>
            <p><strong>Rate Card:</strong> ${data.rateCardName}</p>
            <p><strong>Vendor:</strong> ${data.vendorName}</p>
            <p><strong>Expired On:</strong> ${data.effectiveTo}</p>
          </div>

          <p>Please submit a renewed rate card to keep pricing up to date.</p>

          <div style="text-align: center; margin: 30px 0;">
            <a href="${rateCardsLink}" style="background-color: #2563eb; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">
              View Rate Cards
            </a>
          </div>

          <p style="color: #6b7280; font-size: 14px;">
            This is an automated notification from Trizel AI. Please do not reply to this email.
          </p>
        </div>
      `;

      const emailPromises = recipients.map(async (recipient) => {
        const recipientCtx = { ...ctx, recipientEmail: recipient.email };

        try {
          await mailer.sendEmail({
            to: recipient.email,
            from: this.getFromAddress(),
            subject,
            html,
          });

          logger.info(recipientCtx, 'Expired notification sent successfully');
        } catch (error) {
          logger.error({ ...recipientCtx, error }, 'Failed to send expired notification');
          throw error;
        }
      });

      await Promise.all(emailPromises);

      return { success: true, notificationsSent: recipients.length };
    } catch (error) {
      logger.error({ ...ctx, error }, 'Error sending expired notifications');
      return { success: false, notificationsSent: 0 };
    }
  }
}

export function createRateCardNotificationService(client: SupabaseClient<Database>) {
  return new RateCardNotificationService(client);
}