'use client';

import { useState, useEffect, useTransition } from 'react';

import { FileText, Loader2 } from 'lucide-react';

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { Badge } from '@kit/ui/badge';

import { getAvailableRateCardsAction } from '../../_lib/server/validation-actions';

interface AvailableRateCard {
  id: string;
  rate_card_name: string;
  effective_from: string;
  effective_to: string;
  lane_pair_count: number;
  approval_status: string;
  base_currency?: string;
}

interface RateCardSelectorProps {
  invoiceId: string;
  accountId: string;
  onSelect: (rateCardId: string) => void;
  disabled?: boolean;
}

/**
 * RateCardSelector component that fetches approved rate cards for the vendor
 * associated with an invoice and renders a Select dropdown.
 *
 * Only shown when multiple approved rate cards exist for the vendor.
 */
export function RateCardSelector({
  invoiceId,
  accountId,
  onSelect,
  disabled = false,
}: RateCardSelectorProps) {
  const [rateCards, setRateCards] = useState<AvailableRateCard[]>([]);
  const [isLoading, startTransition] = useTransition();
  const [hasLoaded, setHasLoaded] = useState(false);

  useEffect(() => {
    if (hasLoaded) return;

    startTransition(async () => {
      try {
        const result = await getAvailableRateCardsAction({
          invoiceId,
          accountId,
        });

        if (result.success && result.data) {
          setRateCards(result.data);
        }
      } catch (error) {
        console.error('Failed to load rate cards:', error);
      } finally {
        setHasLoaded(true);
      }
    });
  }, [invoiceId, accountId, hasLoaded]);

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading rate cards...
      </div>
    );
  }

  if (rateCards.length <= 1) {
    return null;
  }

  const formatDate = (dateStr: string) => {
    try {
      return new Date(dateStr).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return 'N/A';
    }
  };

  return (
    <div className="space-y-2" data-test="rate-card-selector">
      <label className="text-sm font-medium text-muted-foreground">
        Select Rate Card
      </label>
      <Select
        onValueChange={(value) => onSelect(value)}
        disabled={disabled}
      >
        <SelectTrigger className="w-full" data-test="rate-card-selector-trigger">
          <SelectValue placeholder="Choose a rate card for validation" />
        </SelectTrigger>
        <SelectContent>
          {rateCards.map((rc) => (
            <SelectItem
              key={rc.id}
              value={rc.id}
              data-test={`rate-card-option-${rc.id}`}
            >
              <div className="flex items-center gap-2">
                <FileText className="h-3.5 w-3.5 text-muted-foreground flex-shrink-0" />
                <span className="truncate">
                  {rc.rate_card_name || 'Unnamed Rate Card'}
                </span>
                <span className="text-xs text-muted-foreground flex-shrink-0">
                  {formatDate(rc.effective_from)} - {formatDate(rc.effective_to)}
                </span>
                <Badge variant="outline" className="text-xs flex-shrink-0">
                  {rc.lane_pair_count} lanes
                </Badge>
              </div>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export type { AvailableRateCard };
