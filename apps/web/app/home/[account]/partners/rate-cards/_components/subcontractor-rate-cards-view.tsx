'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Download, TrendingUp } from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { If } from '@kit/ui/if';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import { formatCurrency, formatPercent } from '~/lib/utils/format';

import type { AggregatedRateCard } from '../_lib/server/get-aggregated-rate-cards';

interface SubcontractorRateCardsViewProps {
  rateCards: AggregatedRateCard[];
  accountId: string;
  accountSlug: string;
}

export function SubcontractorRateCardsView({ 
  rateCards, 
  accountId,
  accountSlug 
}: SubcontractorRateCardsViewProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [importingId, setImportingId] = useState<string | null>(null);

  const handleImportRateCard = async (rateCardId: string) => {
    setImportingId(rateCardId);
    
    startTransition(async () => {
      try {
        const response = await fetch(`/api/team-accounts/${accountId}/subcontractors/rate-cards/import`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            sourceRateCardId: rateCardId,
          }),
        });

        if (!response.ok) {
          const error = await response.json();
          throw new Error(error.message || 'Failed to import rate card');
        }

        const { rateCardId: newRateCardId } = await response.json();

        toast.success('Rate card imported!', {
          description: 'The rate card has been imported with markup applied',
        });

        // Redirect to the new rate card
        router.push(`/home/${accountSlug}/rate-cards/${newRateCardId}`);
      } catch (error) {
        console.error('Error importing rate card:', error);
        toast.error('Failed to import rate card', {
          description: error instanceof Error ? error.message : 'Please try again',
        });
      } finally {
        setImportingId(null);
      }
    });
  };

  // Calculate summary statistics
  const totalRateCards = rateCards.length;
  const totalSubcontractors = new Set(rateCards.map(rc => rc.subcontractor_account_id)).size;
  const avgMarkup = rateCards.length > 0
    ? rateCards.reduce((acc, rc) => acc + rc.markup_percentage, 0) / rateCards.length
    : 0;
  const totalPotentialRevenue = rateCards.reduce((acc, rc) => 
    acc + (rc.total_marked_up_amount - rc.total_original_amount), 0
  );

  return (
    <div className="space-y-6">
      {/* Metrics Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Available Rate Cards
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalRateCards}</div>
            <p className="text-xs text-muted-foreground">
              From {totalSubcontractors} subcontractors
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Average Markup
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatPercent(avgMarkup * 100)}
            </div>
            <p className="text-xs text-muted-foreground">
              Applied to subcontractor rates
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Potential Revenue
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatCurrency(totalPotentialRevenue)}
            </div>
            <p className="text-xs text-muted-foreground">
              From markup on all rates
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Active Lanes
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {rateCards.reduce((acc, rc) => acc + rc.lane_count, 0)}
            </div>
            <p className="text-xs text-muted-foreground">
              Total available routes
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Rate Cards List */}
      <Card>
        <CardHeader>
          <CardTitle>Available Subcontractor Rate Cards</CardTitle>
          <CardDescription>
            Import rate cards from your subcontractors with automatic markup applied
          </CardDescription>
        </CardHeader>
        <CardContent>
          <If condition={rateCards.length > 0} fallback={
            <div className="text-center py-8 text-muted-foreground">
              No rate cards available from subcontractors yet.
            </div>
          }>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Subcontractor</TableHead>
                  <TableHead>Rate Card</TableHead>
                  <TableHead>Lanes</TableHead>
                  <TableHead>Service Types</TableHead>
                  <TableHead>Markup</TableHead>
                  <TableHead>Total Value</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rateCards.map((rateCard) => (
                  <TableRow key={rateCard.source_rate_card_id}>
                    <TableCell>
                      <div>
                        <div className="font-medium">
                          {rateCard.subcontractor_name}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          Code: {rateCard.source_rate_card_code}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>
                        <div className="font-medium">
                          {rateCard.rate_card_name}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {new Date(rateCard.effective_from).toLocaleDateString()}
                          {rateCard.effective_to && ` - ${new Date(rateCard.effective_to).toLocaleDateString()}`}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">
                        {rateCard.lane_count} lanes
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {rateCard.service_scopes.slice(0, 2).map((scope) => (
                          <Badge key={scope} variant="outline" className="text-xs">
                            {scope.replace(/_/g, ' ')}
                          </Badge>
                        ))}
                        {rateCard.service_scopes.length > 2 && (
                          <Badge variant="outline" className="text-xs">
                            +{rateCard.service_scopes.length - 2}
                          </Badge>
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <span className="font-medium">
                          {formatPercent(rateCard.markup_percentage * 100)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {rateCard.markup_type}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div>
                        <div className="font-medium">
                          {formatCurrency(rateCard.total_marked_up_amount, rateCard.base_currency)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          +{formatCurrency(rateCard.total_marked_up_amount - rateCard.total_original_amount)}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          onClick={() => handleImportRateCard(rateCard.source_rate_card_id)}
                          disabled={isPending && importingId === rateCard.source_rate_card_id}
                        >
                          {isPending && importingId === rateCard.source_rate_card_id ? (
                            <Spinner className="h-4 w-4" />
                          ) : (
                            <Download className="h-4 w-4" />
                          )}
                          Import
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </If>
        </CardContent>
      </Card>
    </div>
  );
}