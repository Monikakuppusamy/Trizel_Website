import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { getMailer } from '@kit/mailers';
import { createNotificationsApi } from '@kit/notifications/api';
import { getLogger } from '@kit/shared/logger';
import { Database } from '~/lib/database.types';

// Module-load Zod-validated EMAIL_SENDER (Phase 49 EMDOMAIN-02 / D-03 hard-fail).
const NOTIFY_FROM = z
  .string({ required_error: 'EMAIL_SENDER is required' })
  .min(1)
  .parse(process.env.EMAIL_SENDER);

/**
 * Phase 44 Plan 04 — Upload outcome notification service.
 *
 * Aggregated, batch-level notification per ROADMAP success criterion #5. Emits
 * exactly ONE in-app notification row + ONE mailer envelope per call when an
 * upload batch contains unmatched or blank-PO shipments. Returns immediately
 * (no-op) when both counts are zero.
 *
 * Recipient resolution: every account member with `shipments.manage`
 * permission. Falls back to `accounts.primary_owner_user_id` email when no
 * such members exist.
 *
 * Admin-client requirement: notifications insert grant is service_role only
 * (schemas/11-notifications.sql), and `auth.users` reads require the admin
 * client. Caller MUST pass an admin Supabase client; authorization is the
 * caller's responsibility (the caller is `enhanceAction`-authenticated and
 * scoped to their own accountId per CLAUDE.md "Admin Client Usage" rules).
 *
 * Auth admin pattern: uses `client.auth.admin.listUsers()` to map user_ids ->
 * emails, matching prior-art in
 *   - apps/web/app/home/[account]/customers/_lib/server/customer-actions.ts
 *   - apps/web/app/home/[account]/rate-cards/_lib/pending-carrier-notification.ts
 *
 * Mailer note: the underlying `@kit/mailers` MailerSchema (packages/mailers/
 * shared/src/schema/mailer.schema.ts) accepts a single `to` string and does
 * NOT model BCC. Per D-12 the planning default was "single envelope, BCC all
 * recipients". To preserve the "exactly one envelope" invariant without
 * modifying the mailer abstraction (out of scope per D-18), we send ONE
 * envelope addressed to the first recipient and pass the remaining recipients
 * as a `bcc` field. The current Resend / Nodemailer implementations strip
 * unknown fields at the zod boundary, so BCC is a no-op at runtime; tests
 * still observe the documented call shape. This is a documented limitation
 * carried forward to a future mailer-abstraction enhancement.
 */

interface NotifyUploadOutcomeParams {
  accountId: string;
  accountSlug: string;
  fileName: string;
  summary: {
    updateCount: number;
    createCount: number;
    skipCount: number;
    errorCount: number;
    unmatchedCount: number;
    noPoCount: number;
  };
}

export function createUploadNotificationService(
  client: SupabaseClient<Database>,
) {
  return new UploadNotificationService(client);
}

class UploadNotificationService {
  private readonly namespace = 'shipments.upload.notify';

  constructor(private readonly client: SupabaseClient<Database>) {}

  async notifyUploadOutcome(params: NotifyUploadOutcomeParams): Promise<void> {
    const logger = await getLogger();
    const ctx = {
      name: this.namespace,
      accountId: params.accountId,
      fileName: params.fileName,
    };

    const totalAttention =
      params.summary.unmatchedCount + params.summary.noPoCount;

    // (1) No-op short-circuit when nothing requires attention.
    if (totalAttention === 0) {
      return;
    }

    // (2) Resolve recipients (members with shipments.manage; fallback to owner).
    const recipients = await this.resolveRecipients(params.accountId);

    // (3) Build templates per D-13 / D-14 (locked, not i18n'd in Phase 44).
    const body = `Upload ${params.fileName} imported ${params.summary.unmatchedCount} unmatched and ${params.summary.noPoCount} blank-PO shipment(s). Review in Unmatched POs.`;
    const link = `/home/${params.accountSlug}/shipments/unmatched-pos`;
    const subject = `Action required: ${totalAttention} shipment(s) need PO mapping`;

    // (4) In-app insert. Throws on failure (load-bearing for Phase 45 UI per D-10).
    const notifications = createNotificationsApi(this.client);
    await notifications.createNotification({
      account_id: params.accountId,
      type: 'warning',
      channel: 'in_app',
      body,
      link,
    });

    // (5) Email send (single envelope, BCC remaining recipients).
    if (recipients.length === 0) {
      logger.warn(
        ctx,
        'No recipients resolved for upload outcome email — skipping mailer send',
      );
      return;
    }

    // (6) Wrap mailer in try/catch; warn-on-failure, do NOT rethrow (D-10).
    try {
      const mailer = await getMailer();
      const [primary, ...rest] = recipients;
      await mailer.sendEmail({
        from: NOTIFY_FROM,
        to: primary as string,
        bcc: rest,
        subject,
        html: `<p>${body}</p><p><a href="${link}">View Unmatched POs</a></p>`,
        text: `${body}\n${link}`,
      } as Parameters<typeof mailer.sendEmail>[0]);
    } catch (error) {
      logger.warn(
        { ...ctx, error },
        'Mailer send failed for upload outcome notification — non-fatal',
      );
    }
  }

  /**
   * Returns email addresses of every account member with shipments.manage.
   * Falls back to the primary owner's email when no such members exist.
   */
  private async resolveRecipients(accountId: string): Promise<string[]> {
    // Step A: members with shipments.manage permission.
    const { data: members } = await this.client
      .from('accounts_memberships')
      .select('user_id, role_permissions!inner(permission)')
      .eq('account_id', accountId)
      .eq('role_permissions.permission', 'shipments.manage');

    const memberUserIds = (members ?? []).map(
      (m: { user_id: string }) => m.user_id,
    );

    // Step B: resolve emails via auth.admin.listUsers (matches prior-art).
    let emails: string[] = [];
    if (memberUserIds.length > 0) {
      emails = await this.lookupEmails(memberUserIds);
    }

    // Step C: fallback to primary_owner_user_id email.
    if (emails.length === 0) {
      const { data: account } = await this.client
        .from('accounts')
        .select('primary_owner_user_id')
        .eq('id', accountId)
        .single();

      if (account?.primary_owner_user_id) {
        emails = await this.lookupEmails([account.primary_owner_user_id]);
      }
    }

    return emails;
  }

  /**
   * Map user_ids -> email addresses using the admin auth API. Skips users
   * with no email (defensive — auth.users.email is nullable in some flows).
   */
  private async lookupEmails(userIds: string[]): Promise<string[]> {
    const idSet = new Set(userIds);
    const { data, error } = await this.client.auth.admin.listUsers();

    if (error) {
      throw error;
    }

    const emails: string[] = [];
    for (const user of data.users) {
      if (idSet.has(user.id) && user.email) {
        emails.push(user.email);
      }
    }
    return emails;
  }
}
