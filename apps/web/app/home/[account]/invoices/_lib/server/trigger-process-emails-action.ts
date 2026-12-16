'use server';

import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

const TriggerProcessEmailsSchema = z.object({
  accountId: z.string().uuid(),
});

/**
 * Manually invoke the `process-incoming-emails` Supabase Edge Function.
 *
 * Why this exists: the Vercel cron `/api/cron/process-emails` runs against
 * Production deployments only. Dev + QA never auto-process their
 * `incoming_emails` rows, so the gated email flow stays "stuck in
 * processing" forever without an operator click. This action gives
 * permitted users a manual escape hatch in non-production envs.
 *
 * Refuses to run in production — Production has the scheduled cron and
 * should not need a manual trigger.
 */
export const triggerProcessIncomingEmailsAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const ctx = {
      name: 'triggerProcessIncomingEmailsAction',
      userId: user.id,
      accountId: data.accountId,
    };

    // Env guard: refuse on production. NEXT_PUBLIC_VERCEL_ENV is the
    // canonical Vercel system var; on local dev it's undefined (allowed).
    const vercelEnv = process.env.NEXT_PUBLIC_VERCEL_ENV;
    if (vercelEnv === 'production') {
      logger.warn(ctx, 'Refusing manual invoke on production');
      throw new Error(
        'Manual email processing is disabled on production. Use the scheduled cron.',
      );
    }

    const client = getSupabaseServerClient();

    const { data: hasPermission } = await client.rpc('has_permission', {
      user_id: user.id,
      account_id: data.accountId,
      permission_name: 'invoices.process',
    });

    if (!hasPermission) {
      throw new Error(
        'You do not have permission to process invoices for this account',
      );
    }

    logger.info(ctx, 'Invoking process-incoming-emails edge function');

    // The function processes only the account named here, and checks invoices.process on it again itself (TRZ-314):
    // without an accountId a user token is refused, so the button cannot process other tenants' mail.
    const { data: result, error } = await client.functions.invoke(
      'process-incoming-emails',
      { body: { accountId: data.accountId } },
    );

    if (error) {
      logger.error({ ...ctx, error }, 'Edge function invoke failed');
      throw new Error(error.message ?? 'Edge function failed');
    }

    const results = Array.isArray(result?.results) ? result.results : [];
    const processed = results.length;
    const succeeded = results.filter(
      (r: { status?: string }) => r.status === 'success',
    ).length;
    const failed = results.filter(
      (r: { status?: string }) => r.status === 'failed',
    ).length;

    logger.info(
      { ...ctx, processed, succeeded, failed },
      'process-incoming-emails returned',
    );

    return {
      success: true,
      processed,
      succeeded,
      failed,
      message:
        processed === 0
          ? 'No pending emails to process'
          : `Processed ${processed} email${processed === 1 ? '' : 's'} (${succeeded} succeeded, ${failed} failed)`,
    };
  },
  {
    auth: true,
    schema: TriggerProcessEmailsSchema,
  },
);
