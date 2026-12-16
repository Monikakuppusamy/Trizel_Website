'use client';

import { Pencil } from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { useTranslation } from 'react-i18next';

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { Trans } from '@kit/ui/trans';

export interface CorrectedFieldBadgeProps {
  /** Email of the user who made the correction. Null if the user record is no longer accessible. */
  userEmail: string | null;
  /** ISO timestamp of the most recent correction to this field. */
  timestamp: string;
  /** Optional field name for accessibility / debugging. */
  fieldName?: string;
}

/**
 * Phase 50 D-09: "Corrected" badge per field.
 *
 * Small amber pencil icon rendered inline next to a field whose audit-trail history
 * contains a `is_user_correction=true` row. Hover reveals a tooltip:
 *
 *   "Corrected by {{user}} {{timeAgo}}"
 *
 * Data is sourced server-side from `getCorrectedFieldsForInvoice` (plan 50-02 helper)
 * and passed in as the `CorrectedFieldsRecord` wire-format. The badge itself is a
 * pure presentation component.
 *
 * W-07 compliance: uses Trans + useTranslation('invoices') — no hardcoded English.
 */
export function CorrectedFieldBadge({
  userEmail,
  timestamp,
  fieldName,
}: CorrectedFieldBadgeProps) {
  const { t } = useTranslation('invoices');
  const timeAgo = formatDistanceToNow(new Date(timestamp), { addSuffix: true });
  const userLabel = userEmail ?? t('correctedBadge.unknownUser');

  return (
    <TooltipProvider>
      <Tooltip>
        {/* Phase 50 gap closure (50-12): wrap the Pencil in a <span> host element.
            Radix asChild + a bare lucide-react SVG causes the tooltip to misanchor.
            Same pattern as editable-section-wrapper.tsx:154-163 (known-working). */}
        <TooltipTrigger asChild>
          <span
            className="inline-flex items-center cursor-help ml-1 align-baseline"
            data-test="corrected-field-badge"
            data-testid="corrected-field-badge"
            data-field={fieldName ?? ''}
            aria-label={`Corrected field${fieldName ? ` ${fieldName}` : ''}`}
          >
            <Pencil className="h-3 w-3 text-amber-600 dark:text-amber-400" />
          </span>
        </TooltipTrigger>
        <TooltipContent className="max-w-xs">
          <p className="text-xs">
            <Trans
              i18nKey="invoices:correctedBadge.tooltip"
              values={{ user: userLabel, timeAgo }}
            />
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
