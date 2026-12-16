'use client';

import { useState, useTransition } from 'react';

import { Mail, Loader2 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';

import { triggerProcessIncomingEmailsAction } from '../_lib/server/trigger-process-emails-action';

interface ProcessPendingEmailsButtonProps {
  accountId: string;
}

/**
 * Manually invoke `process-incoming-emails` from the invoices dashboard.
 *
 * Vercel cron only fires on Production deployments, so dev + qa never
 * auto-process their `incoming_emails` rows. This button is the operator
 * escape hatch for those envs. It hides itself entirely on production.
 *
 * Permission is enforced server-side (`invoices.process`); the button is
 * shown to everyone in non-prod and the server returns a friendly error
 * if the caller lacks permission.
 */
export function ProcessPendingEmailsButton({
  accountId,
}: ProcessPendingEmailsButtonProps) {
  const [isPending, startTransition] = useTransition();
  const [lastResult, setLastResult] = useState<{
    processed: number;
    succeeded: number;
    failed: number;
  } | null>(null);

  // NEXT_PUBLIC_* vars are inlined at build time so this check runs at
  // bundle time and the component is tree-shaken on prod builds.
  if (process.env.NEXT_PUBLIC_VERCEL_ENV === 'production') {
    return null;
  }

  const handleClick = () => {
    startTransition(async () => {
      try {
        const result = await triggerProcessIncomingEmailsAction({ accountId });
        setLastResult({
          processed: result.processed,
          succeeded: result.succeeded,
          failed: result.failed,
        });
        if (result.processed === 0) {
          toast.info(result.message);
        } else if (result.failed === 0) {
          toast.success(result.message);
        } else {
          toast.warning(result.message);
        }
      } catch (error) {
        toast.error(
          error instanceof Error ? error.message : 'Failed to process emails',
        );
      }
    });
  };

  return (
    <div className="flex items-center gap-3">
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={handleClick}
        disabled={isPending}
        data-test="process-pending-emails-button"
      >
        {isPending ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <Mail className="mr-2 h-4 w-4" />
        )}
        {isPending ? 'Processing…' : 'Process pending emails'}
      </Button>

      {lastResult ? (
        <span className="text-muted-foreground text-xs" data-test="process-pending-emails-result">
          Last run: {lastResult.processed} processed · {lastResult.succeeded}{' '}
          succeeded · {lastResult.failed} failed
        </span>
      ) : (
        <span className="text-muted-foreground text-xs">
          Dev/QA only — invokes the Supabase edge function (batch of 5)
        </span>
      )}
    </div>
  );
}
