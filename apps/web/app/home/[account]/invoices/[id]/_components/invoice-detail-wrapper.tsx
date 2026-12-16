'use client';

/**
 * Invoice Detail Wrapper
 *
 * Provides a manual Refresh button in the top-right of the invoice detail
 * page. Auto-refresh on a 30-second interval used to live here and was
 * removed because it disrupted user input (form edits, OTP entry, dispute
 * resolution dialogs would lose state mid-interaction whenever the
 * router.refresh() fired).
 *
 * After this change, server-prop derived state on the detail page (status
 * transitions, validation_summary, approval requests, comments authored
 * by other users) no longer auto-updates — the user must click Refresh
 * to pick those changes up. Realtime hooks for the detail page exist in
 * `_lib/hooks/use-invoice-realtime.ts` but are NOT wired into the detail
 * view at the moment; wiring them in (status + validation_summary +
 * comments) would be the proper follow-up to restore live updates
 * without dragging the whole server component graph back through
 * router.refresh() every 30 seconds. Tracked separately.
 *
 * If you need scheduled background refresh, prefer a targeted React
 * Query invalidation on a single subtree rather than re-running the
 * page's server component graph.
 */

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@kit/ui/button';
import { RefreshCw } from 'lucide-react';
import { cn } from '@kit/ui/utils';

interface InvoiceDetailWrapperProps {
  children: React.ReactNode;
}

export function InvoiceDetailWrapper({ children }: InvoiceDetailWrapperProps) {
  const router = useRouter();
  const [isRefreshing, setIsRefreshing] = useState(false);

  const refresh = useCallback(() => {
    setIsRefreshing(true);
    router.refresh();

    // Reset the spinner state after a short delay so the user sees the
    // animation even when the server response is near-instant.
    setTimeout(() => {
      setIsRefreshing(false);
    }, 1000);
  }, [router]);

  return (
    <div className="relative">
      <div className="absolute top-4 right-4 z-10">
        <Button
          variant="ghost"
          size="sm"
          onClick={refresh}
          disabled={isRefreshing}
          className="gap-2"
          data-test="invoice-detail-refresh"
        >
          <RefreshCw
            className={cn('h-4 w-4', isRefreshing && 'animate-spin')}
          />
          {isRefreshing ? 'Refreshing...' : 'Refresh'}
        </Button>
      </div>

      {children}
    </div>
  );
}
