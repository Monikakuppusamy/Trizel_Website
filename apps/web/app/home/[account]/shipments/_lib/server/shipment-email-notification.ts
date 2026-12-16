import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';
import { z } from 'zod';

import { getMailer } from '@kit/mailers';
import { renderShipmentEmailOutcomeEmail } from '@kit/email-templates';
import { createNotificationsApi } from '@kit/notifications/api';
import { getLogger } from '@kit/shared/logger';
import { Database } from '~/lib/database.types';

const PRODUCT_NAME = process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI';
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

// Same sender env the upload-notification service validates at module load.
const NOTIFY_FROM = z
  .string({ required_error: 'EMAIL_SENDER is required' })
  .min(1)
  .parse(process.env.EMAIL_SENDER);

export interface ShipmentEmailOutcome {
  accountId: string;
  accountSlug: string;
  sender: string | null;
  fileName: string;
  status: 'processed' | 'rejected' | 'failed';
  /** Human-readable outcome line (summary or error/rejection reason). */
  detail: string;
  /**
   * Optional annotated copy of the sender's original file (same format —
   * CSV/XLSX — with a per-row "Import Status" column appended), attached to
   * the reply so the sender can see exactly which rows succeeded or failed.
   */
  attachment?: {
    filename: string;
    content: string; // base64
    contentType: string;
  };
}

/**
 * Notify on the result of an email-driven shipment import: a reply to the
 * external sender (best-effort) and an in-app notification for account
 * managers. Never throws — notification failure must not fail the import.
 */
export async function notifyShipmentEmailOutcome(
  client: SupabaseClient<Database>,
  outcome: ShipmentEmailOutcome,
): Promise<void> {
  const logger = await getLogger();
  const ctx = {
    name: 'shipments.email.notify',
    accountId: outcome.accountId,
    fileName: outcome.fileName,
    status: outcome.status,
  };

  const ok = outcome.status === 'processed';

  // (1) Reply to the sender (best-effort).
  if (outcome.sender) {
    try {
      const { html, subject } = await renderShipmentEmailOutcomeEmail({
        fileName: outcome.fileName,
        status: outcome.status,
        detail: outcome.detail,
        attachmentFileName: outcome.attachment?.filename,
        shipmentsLink: `${SITE_URL}/home/${outcome.accountSlug}/shipments`,
        productName: PRODUCT_NAME,
      });

      const mailer = await getMailer();
      await mailer.sendEmail({
        to: outcome.sender,
        from: NOTIFY_FROM,
        subject,
        html,
        ...(outcome.attachment ? { attachments: [outcome.attachment] } : {}),
      });
    } catch (error) {
      logger.warn({ ...ctx, error }, 'Failed to email shipment import outcome to sender');
    }
  }

  // (2) In-app notification for account managers (best-effort).
  try {
    const notifications = createNotificationsApi(client);
    await notifications.createNotification({
      account_id: outcome.accountId,
      type: ok ? 'info' : 'warning',
      channel: 'in_app',
      body: `Email shipment upload (${outcome.fileName}): ${outcome.detail}`,
      link: `/home/${outcome.accountSlug}/shipments`,
    });
  } catch (error) {
    logger.warn({ ...ctx, error }, 'Failed to create in-app notification for shipment email outcome');
  }
}
