'use server';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  SEVERITY_LABELS,
  SEVERITY_TO_PRIORITY,
  SubmitFeedbackSchema,
  deriveModuleFromUrl,
  type SubmitFeedbackData,
} from '../schemas/feedback.schema';
import {
  GitHubApiError,
  addIssueComment,
  buildLabels,
  createIssue,
} from './github-issue.service';

export const submitFeedbackAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = { name: 'feedback.submit', userId: user.id };

    logger.info(ctx, 'Submitting feedback to GitHub');

    // Derive module from page URL
    const feedbackModule = deriveModuleFromUrl(data.pageUrl);

    // Derive priority from severity
    const priority = SEVERITY_TO_PRIORITY[data.severity];

    // Resolve user role from accounts_memberships
    let userRole = 'Unknown';
    if (data.accountSlug) {
      try {
        const client = getSupabaseServerClient();
        const { data: account } = await client
          .from('accounts')
          .select('id')
          .eq('slug', data.accountSlug)
          .maybeSingle();

        if (account) {
          const { data: membership } = await client
            .from('accounts_memberships')
            .select('account_role')
            .eq('user_id', user.id)
            .eq('account_id', account.id)
            .maybeSingle();
          userRole = membership?.account_role ?? 'Unknown';
        }
      } catch (err) {
        logger.warn({ ...ctx, err }, 'failed to resolve user role');
      }
    }

    const body = buildIssueBody(data, feedbackModule, priority, userRole);
    const labels = buildLabels(data, feedbackModule, priority);

    try {
      const issue = await createIssue({ title: data.title, body, labels });
      logger.info(
        { ...ctx, issueNumber: issue.number, issueUrl: issue.html_url },
        'GitHub issue created successfully',
      );

      // Best-effort screenshot comment
      if (data.screenshot) {
        if (data.screenshot.length < 60000) {
          try {
            await addIssueComment(issue.number, `![screenshot](${data.screenshot})`);
          } catch (err) {
            logger.warn({ ...ctx, err }, 'screenshot comment failed');
          }
        } else {
          try {
            await addIssueComment(
              issue.number,
              '_[screenshot exceeded size limit, omitted]_',
            );
          } catch {
            // swallow
          }
        }
      }

      return { success: true as const, issueUrl: issue.html_url };
    } catch (err) {
      logger.error({ ...ctx, err }, 'feedback submission failed');
      if (err instanceof GitHubApiError) {
        return {
          success: false as const,
          error: `GitHub ${err.status}: ${err.message}`,
        };
      }
      return {
        success: false as const,
        error: err instanceof Error ? err.message : 'Unknown error',
      };
    }
  },
  {
    auth: true,
    schema: SubmitFeedbackSchema,
  },
);

function buildIssueBody(
  data: SubmitFeedbackData,
  module: string,
  priority: string,
  userRole: string,
): string {
  const severityLabel = SEVERITY_LABELS[data.severity];
  const env = process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT ?? 'unknown';
  const timestamp = new Date().toISOString();

  return `## Summary

${data.description}

## Details

| Field | Value |
|-------|-------|
| Module | ${module} |
| Type | ${data.type} |
| Severity | ${severityLabel} |
| Priority | ${priority} |

## Reporter

| Field | Value |
|-------|-------|
| Name | ${data.userName} |
| Email | ${data.userEmail} |
| Role | ${userRole} |
| Account Slug | ${data.accountSlug ?? 'N/A'} |
| Account Type | ${data.accountType ?? 'N/A'} |
| Page URL | ${data.pageUrl} |
| Environment | ${env} |
| Timestamp | ${timestamp} |

---
_Submitted via UAT Feedback Button_`;
}