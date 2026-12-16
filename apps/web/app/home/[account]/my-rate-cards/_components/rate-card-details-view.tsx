'use client';

import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { format } from 'date-fns';
import { Calendar, Globe, Package, Hash } from 'lucide-react';

type LanePair = {
  id: string;
  origin_hub: string | null;
  origin_country: string | null;
  destination_hub: string | null;
  destination_country: string | null;
  free_days: number | null;
  charge_code_id: string | null;
  container_size: string | null;
  container_type: string | null;
  rate_validity_start: string | null;
  rate_validity_end: string | null;
  buy_rate: number | null;
  sell_rate: number | null;
  margin: number | null;
  currency: string | null;
  is_active: boolean | null;
  charge_codes?: {
    id: string;
    code: string;
    name: string | null;
  } | null;
};

type RateCard = {
  id: string;
  rate_card_id: string;
  rate_card_name: string | null;
  effective_from: string | null;
  effective_to: string | null;
  is_active: boolean | null;
  base_currency: string | null;
  approval_status: string | null;
  accounts: {
    id: string;
    name: string;
    slug: string | null;
  };
  rate_card_lane_pairs?: LanePair[];
};

type RateCardDetailsViewProps = {
  rateCard: RateCard;
  lanePairs: LanePair[];
  isReadOnly?: boolean;
};

export function RateCardDetailsView({ rateCard, lanePairs, isReadOnly = true }: RateCardDetailsViewProps) {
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

  const isExpired = (effectiveTo: string | null) => {
    if (!effectiveTo) return false;
    return new Date(effectiveTo) < new Date();
  };

  const activeLanePairs = lanePairs.filter(lp => lp.is_active);

  return (
    <div className="space-y-6">
      {/* Rate Card Header Information */}
      <Card>
        <CardHeader>
          <div className="flex items-start justify-between">
            <CardTitle>Rate Card Information</CardTitle>
            {getStatusBadge(rateCard.approval_status)}
          </div>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm">
                <Hash className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">Rate Card ID:</span>
                <span className="text-muted-foreground">{rateCard.rate_card_id}</span>
              </div>
              
              <div className="flex items-center gap-2 text-sm">
                <Globe className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">Base Currency:</span>
                <span className="text-muted-foreground">{rateCard.base_currency || 'AUD'}</span>
              </div>

              <div className="flex items-center gap-2 text-sm">
                <Package className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">Total Lane Pairs:</span>
                <span className="text-muted-foreground">
                  {activeLanePairs.length} active / {lanePairs.length} total
                </span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center gap-2 text-sm">
                <Calendar className="h-4 w-4 text-muted-foreground" />
                <span className="font-medium">Validity Period:</span>
                <span className="text-muted-foreground">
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
          </div>
        </CardContent>
      </Card>

      {/* Lane Pairs Table */}
      <Card>
        <CardHeader>
          <CardTitle>Lane Pairs</CardTitle>
        </CardHeader>
        <CardContent>
          {activeLanePairs.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">
              No active lane pairs found for this rate card.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Origin</TableHead>
                    <TableHead>Destination</TableHead>
                    <TableHead>Container</TableHead>
                    <TableHead>Charge Code</TableHead>
                    <TableHead className="text-right">Sell Rate</TableHead>
                    <TableHead>Currency</TableHead>
                    <TableHead>Free Days</TableHead>
                    <TableHead>Validity</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {activeLanePairs.map((lanePair) => (
                    <TableRow key={lanePair.id}>
                      <TableCell>
                        {lanePair.origin_hub}, {lanePair.origin_country}
                      </TableCell>
                      <TableCell>
                        {lanePair.destination_hub}, {lanePair.destination_country}
                      </TableCell>
                      <TableCell>
                        {lanePair.container_size} {lanePair.container_type}
                      </TableCell>
                      <TableCell>
                        {lanePair.charge_codes?.code || 'N/A'}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {lanePair.sell_rate?.toFixed(2) || '-'}
                      </TableCell>
                      <TableCell>
                        {lanePair.currency || rateCard.base_currency || 'AUD'}
                      </TableCell>
                      <TableCell>
                        {lanePair.free_days || 0}
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {lanePair.rate_validity_start && lanePair.rate_validity_end ? (
                          <>
                            {format(new Date(lanePair.rate_validity_start), 'MMM d')} - 
                            {format(new Date(lanePair.rate_validity_end), 'MMM d, yyyy')}
                          </>
                        ) : (
                          'As per rate card'
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}