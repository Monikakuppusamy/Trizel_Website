import 'server-only';

import { z } from 'zod';

import { renderAccountApplicationDecisionEmail } from '@kit/email-templates';
import { getMailer } from '@kit/mailers';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import pathsConfig from '~/config/paths.config';

const PRODUCT_NAME = process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI';
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000';

export interface ApplicationDecisionEmail {
  applicationType: 'shipper' | 'lsp';
  applicationId: string;
  decision: 'approved' | 'rejected';
  /** The applicant-facing reason on a rejection. Never the reviewer's internal notes. */
  reason?: string | null;
}

export type ApplicationDecisionEmailResult = { sent: true; to: string } | { sent: false; reason: string };

/**
 * Email the applicant the decision on their shipper or LSP account application (TRZ-528), through the app's mail
 * path (`@kit/mailers`, sender `EMAIL_SENDER`).
 *
 * The recipient is the applicant's sign-in address (`auth.users`, looked up by id), or the company email on the
 * application when the user has none. Never throws: the decision is already saved and must stand even when mail is
 * down, so a failure is logged and returned for the reviewer to see.
 *
 * Called only from `reviewApplicationAction`, after `requireSuperAdmin()`; the admin client reads the application
 * and the applicant's address, which a super admin may see across every account.
 */
export async function sendApplicationDecisionEmail(
  email: ApplicationDecisionEmail,
): Promise<ApplicationDecisionEmailResult> {
  const logger = await getLogger();
  // No reason and no address in the logs: both are the applicant's business.
  const ctx = {
    name: 'admin.application-decision-email',
    applicationType: email.applicationType,
    applicationId: email.applicationId,
    decision: email.decision,
  };

  try {
    const sender = z.string().min(1).safeParse(process.env.EMAIL_SENDER);
    if (!sender.success) {
      logger.error(ctx, 'EMAIL_SENDER is not set; the application decision email was not sent');
      return { sent: false, reason: 'EMAIL_SENDER is not set' };
    }

    const admin = getSupabaseServerAdminClient();
    const application =
      email.applicationType === 'shipper'
        ? await admin
            .from('shipper_account_applications')
            .select('company_name, company_email, user_id')
            .eq('id', email.applicationId)
            .maybeSingle()
            .then(({ data, error }) => ({ error, row: data && { ...data, applicantUserId: data.user_id } }))
        : await admin
            .from('lsp_account_applications')
            .select('company_name, company_email, applicant_user_id')
            .eq('id', email.applicationId)
            .maybeSingle()
            .then(({ data, error }) => ({ error, row: data && { ...data, applicantUserId: data.applicant_user_id } }));

    if (application.error || !application.row) {
      logger.error({ ...ctx, error: application.error }, 'Application not found; the decision email was not sent');
      return { sent: false, reason: 'application not found' };
    }

    const { row } = application;
    let to: string | null = null;
    if (row.applicantUserId) {
      const { data, error } = await admin.auth.admin.getUserById(row.applicantUserId);
      if (error) logger.warn({ ...ctx, error }, 'Could not read the applicant; falling back to the company email');
      to = data?.user?.email ?? null;
    }
    to ??= row.company_email ?? null;

    if (!to) {
      logger.error(ctx, 'The application has no applicant or company email; the decision email was not sent');
      return { sent: false, reason: 'no email address on the application' };
    }

    const { html, subject } = await renderAccountApplicationDecisionEmail({
      decision: email.decision,
      applicationType: email.applicationType,
      companyName: row.company_name,
      reason: email.reason,
      signInLink: new URL(pathsConfig.auth.signIn, SITE_URL).href,
      productName: PRODUCT_NAME,
    });

    const mailer = await getMailer();
    await mailer.sendEmail({ to, from: sender.data, subject, html });

    logger.info(ctx, 'Application decision email sent');
    return { sent: true, to };
  } catch (error) {
    logger.error({ ...ctx, error }, 'Sending the application decision email failed');
    return { sent: false, reason: 'the mail service refused or failed' };
  }
}
