'use server';

import { z } from 'zod';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { requireSuperAdmin } from '~/lib/server/require-super-admin';

import { type ApplicationDecisionEmailResult, sendApplicationDecisionEmail } from './application-decision-email';
import { createAccountFromApplication } from './create-account-from-application';
import {
  type AccountApplicationStatus,
  ApplicationNotOpenError,
  updateApplicationStatus,
} from './get-account-applications';

/** The statuses an application can be reviewed from; once approved or rejected it is decided (TRZ-528). */
const OPEN_FOR_REVIEW: AccountApplicationStatus[] = ['submitted', 'documents_pending', 'under_review'];

const ReviewApplicationSchema = z.object({
  applicationType: z.enum(['shipper', 'lsp']),
  applicationId: z.string().uuid(),
  status: z.enum(['approved', 'rejected', 'documents_pending', 'under_review']),
  /** Internal: recorded with the review, never sent to the applicant. */
  reviewNotes: z.string().max(5000).optional().default(''),
  /** The only text the applicant sees on a rejection. */
  rejectionReason: z.string().trim().max(2000).optional(),
});

/**
 * Record a super admin's review of a shipper or LSP account application. Approving creates the account; approving or
 * rejecting emails the applicant (TRZ-528).
 *
 * - Only an application still open for review can be changed, checked inside the update, so a second reviewer or a
 *   stale tab cannot flip a decided application or send the applicant a second, contradicting email.
 * - The email carries only `rejectionReason`; `reviewNotes` stay internal.
 * - The decision stands even if the email fails: `email.sent` is false and the screen tells the reviewer.
 * - The two refusals a reviewer can act on (already decided; account creation failed) come back as
 *   `{ success: false, error }`, not as a thrown error: Next.js hides a server action's error message in production.
 */
export async function reviewApplicationAction(
  input: z.input<typeof ReviewApplicationSchema>,
): Promise<
  | { success: true; email: ApplicationDecisionEmailResult | null }
  | { success: false; error: string; email: null }
> {
  await requireSuperAdmin();

  const { applicationType, applicationId, status, reviewNotes, rejectionReason } =
    ReviewApplicationSchema.parse(input);
  const reason = status === 'rejected' && rejectionReason ? rejectionReason : undefined;

  const logger = await getLogger();
  const { data: claims } = await getSupabaseServerClient().auth.getClaims();
  const adminId = claims?.claims.sub;
  const audit = {
    name: 'admin-audit',
    action: 'review-account-application',
    adminId,
    applicationType,
    targetId: applicationId,
    status,
  };

  try {
    await updateApplicationStatus(applicationType, applicationId, status, reviewNotes, {
      rejectionReason: reason,
      onlyFrom: OPEN_FOR_REVIEW,
      reviewedBy: adminId,
    });
  } catch (error) {
    if (error instanceof ApplicationNotOpenError) {
      logger.warn({ ...audit }, 'Application is no longer open for review; nothing changed');
      return { success: false, error: error.message, email: null };
    }
    throw error;
  }

  if (status === 'approved') {
    try {
      await createAccountFromApplication(applicationType, applicationId, adminId);
    } catch (error) {
      logger.error({ ...audit, error }, 'Account creation failed; the application goes back to under review');
      await updateApplicationStatus(
        applicationType,
        applicationId,
        'under_review',
        'Account creation failed. Please review the application again.',
        { reviewedBy: adminId },
      );
      return {
        success: false,
        error: 'The account could not be created, so the application is back under review. Please try again.',
        email: null,
      };
    }
  }

  // The applicant hears about a decision. Other statuses (under review, documents pending) send nothing.
  const email =
    status === 'approved' || status === 'rejected'
      ? await sendApplicationDecisionEmail({ applicationType, applicationId, decision: status, reason })
      : null;

  logger.info({ ...audit, emailSent: email?.sent ?? null }, 'Account application reviewed');

  return { success: true, email };
}
