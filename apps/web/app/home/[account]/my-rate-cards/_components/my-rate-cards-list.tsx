'use client';

import Link from 'next/link';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { ChevronRight, Calendar, Globe, Package } from 'lucide-react';
import { format } from 'date-fns';
import { isEffectiveToExpired } from '~/lib/utils/date-format';

type RateCard = {
  id: string;
  rate_card_id: string;
  rate_card_name: string | null;
  effective_from: string | null;
  effective_to: string | null;
  is_active: boolean | null;
  base_currency: string | null;
  approval_status: string | null;
  lsp_account_id: string;
  lsp_name: string;
  lsp_slug: string | null;
  assigned_at: string | null;
  lane_pairs_count: number;
};

type GroupedRateCards = {
  lsp_id: string;
  lsp_name: string;
  lsp_slug: string | null;
  rate_cards: RateCard[];
};

type MyRateCardsListProps = {
  groupedRateCards: GroupedRateCards[];
  accountSlug: string;
};

export function MyRateCardsList({ groupedRateCards, accountSlug }: MyRateCardsListProps) {
  const getStatusBadge = (status: string | null) => {
    switch (status) {
      case 'approved':
        return <Badge variant="default">Approved</Badge>;
      case 'pending':
        return <Badge variant="outline">Pending</Badge>;
      case 'rejected':
        return <Badge variant="destructive">Rejected</Badge>;
      default:
        return <Badge variant="secondary">Draft</Badge>;
    }
  };

  const isExpired = (effectiveTo: string | null) => isEffectiveToExpired(effectiveTo);

  if (groupedRateCards.length === 0) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center justify-center py-12">
          <Package className="h-12 w-12 text-muted-foreground mb-4" />
          <p className="text-lg font-medium text-muted-foreground">No Rate Cards Found</p>
          <p className="text-sm text-muted-foreground mt-2">
            Try adjusting your filters or search criteria.
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-8">
      {groupedRateCards.map((group) => (
        <div key={group.lsp_id} className="space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-lg font-semibold">{group.lsp_name}</h3>
            <Badge variant="secondary" className="text-xs">
              {group.rate_cards.length} Rate Card{group.rate_cards.length !== 1 ? 's' : ''}
            </Badge>
          </div>

          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {group.rate_cards.map((rateCard) => (
              <Card 
                key={rateCard.id} 
                className={`transition-all hover:shadow-md ${isExpired(rateCard.effective_to) ? 'opacity-60' : ''}`}
              >
                <CardHeader className="pb-4">
                  <div className="flex items-start justify-between">
                    <div className="space-y-1">
                      <CardTitle className="text-base">
                        {rateCard.rate_card_name || `Rate Card ${rateCard.rate_card_id}`}
                      </CardTitle>
                      <CardDescription className="text-xs">
                        ID: {rateCard.rate_card_id}
                      </CardDescription>
                    </div>
                    {getStatusBadge(rateCard.approval_status)}
                  </div>
                </CardHeader>

                <CardContent className="space-y-3">
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Globe className="h-3 w-3" />
                    <span>{rateCard.base_currency || 'AUD'}</span>
                  </div>

                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Package className="h-3 w-3" />
                    <span>{rateCard.lane_pairs_count} Lane Pairs</span>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <Calendar className="h-3 w-3" />
                      <span>
                        {rateCard.effective_from 
                          ? format(new Date(rateCard.effective_from), 'MMM d, yyyy')
                          : 'Not specified'
                        }
                        {rateCard.effective_to && (
                          <>
                            {' - '}
                            {format(new Date(rateCard.effective_to), 'MMM d, yyyy')}
                          </>
                        )}
                      </span>
                    </div>
                    {isExpired(rateCard.effective_to) && (
                      <Badge variant="destructive" className="text-xs">Expired</Badge>
                    )}
                  </div>

                  <div className="pt-2">
                    <Link
                      href={`/home/${group.lsp_slug}/rate-cards/${rateCard.rate_card_id}`}
                    >
                      <Button variant="outline" size="sm" className="w-full">
                        View Details
                        <ChevronRight className="ml-2 h-4 w-4" />
                      </Button>
                    </Link>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}