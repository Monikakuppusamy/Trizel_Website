import { AlertTriangle } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { cn } from '@kit/ui/cn';

import { getExpiryPromptLabel } from './rate-card-status-badge';
import { RateCardQuickUpdateDialog } from './rate-card-quick-update-dialog';

interface RateCardExpiringUpdatePromptProps {
  rateCard: {
    effective_from: string;
    effective_to: string | null;
    is_active?: boolean;
    approval_status?: string;
  };
  rateCardId: string;
  accountId: string;
  accountSlug: string;
  lanePairs: any[];
}

/**
 * Inline "Expires in Nd — want to update?" prompt shown next to the display
 * currency selector on the rate card detail page. Renders for approved,
 * non-archived cards that are either within the 5-day warning window or have
 * already expired (getExpiryPromptLabel) — an expired card is exactly the one a
 * user most wants to renew. Clicking it opens the quick update dialog in
 * "creates new version" mode, since approved cards can't be edited in place.
 */
export function RateCardExpiringUpdatePrompt({
  rateCard,
  rateCardId,
  accountId,
  accountSlug,
  lanePairs,
}: RateCardExpiringUpdatePromptProps) {
  const expiry = getExpiryPromptLabel(rateCard);

  if (!expiry || lanePairs.length === 0) {
    return null;
  }

  return (
    <RateCardQuickUpdateDialog
      rateCardId={rateCardId}
      accountId={accountId}
      accountSlug={accountSlug}
      lanePairs={lanePairs}
      createsNewVersion
      trigger={
        <Button
          type="button"
          variant="outline"
          size="sm"
          className={cn(
            'cursor-pointer',
            expiry.expired
              ? 'border-destructive/40 bg-destructive/10 text-destructive hover:bg-destructive/20 hover:text-destructive'
              : 'border-amber-500/40 bg-amber-500/10 text-amber-700 hover:bg-amber-500/20 hover:text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-400 dark:hover:bg-amber-500/20 dark:hover:text-amber-300',
          )}
          data-test="rate-card-expiring-update-prompt"
          data-expired={expiry.expired ? 'true' : 'false'}
        >
          <AlertTriangle className="mr-1.5 h-4 w-4" />
          {expiry.label} — {expiry.expired ? 'renew it?' : 'want to update?'}
        </Button>
      }
    />
  );
}
