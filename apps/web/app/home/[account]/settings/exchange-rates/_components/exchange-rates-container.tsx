'use client';

import { useState } from 'react';

import { format } from 'date-fns';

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

import { CreateExchangeRateDialog } from './create-exchange-rate-dialog';
import { EditExchangeRateDialog } from './edit-exchange-rate-dialog';
import { DeleteExchangeRateButton } from './delete-exchange-rate-button';

interface AccountExchangeRate {
  id: string;
  account_id: string;
  from_currency: string;
  to_currency: string;
  rate: number;
  effective_from: string;
  effective_to: string | null;
  is_active: boolean;
  created_at: string;
  updated_at: string;
  created_by: string | null;
  updated_by: string | null;
}

interface ExchangeRatesContainerProps {
  accountId: string;
  accountSlug: string;
  exchangeRates: AccountExchangeRate[];
  marketRates: Record<string, number>;
}

export function ExchangeRatesContainer({
  accountId,
  accountSlug,
  exchangeRates,
  marketRates,
}: ExchangeRatesContainerProps) {
  const [editingRate, setEditingRate] = useState<AccountExchangeRate | null>(null);

  // Separate active and expired rates
  const now = new Date();
  const activeRates = exchangeRates.filter(
    (rate) => rate.is_active && (!rate.effective_to || new Date(rate.effective_to) >= now)
  );
  const historicalRates = exchangeRates.filter(
    (rate) => !rate.is_active || (rate.effective_to && new Date(rate.effective_to) < now)
  );

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>Exchange Rates</CardTitle>
            <CardDescription>
              Configure custom exchange rates for your organization. These rates
              will take precedence over market rates during rate card upload and
              comparison.
            </CardDescription>
          </div>
          <CreateExchangeRateDialog marketRates={marketRates} />
        </CardHeader>
        <CardContent>
          {activeRates.length === 0 ? (
            <div className="text-muted-foreground py-8 text-center">
              <p>No exchange rates configured.</p>
              <p className="text-sm">
                Add custom exchange rates to override market rates for your
                rate card calculations.
              </p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead>Effective From</TableHead>
                  <TableHead>Effective To</TableHead>
                  <TableHead className="text-right">Market Rate</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {activeRates.map((rate) => {
                  const market = getMarketRate(rate.from_currency, rate.to_currency, marketRates);
                  const deviation = market && market > 0
                    ? ((rate.rate - market) / market) * 100
                    : null;

                  return (
                    <TableRow key={rate.id}>
                      <TableCell>
                        <Badge variant="outline">{rate.from_currency}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{rate.to_currency}</Badge>
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {rate.rate}
                      </TableCell>
                      <TableCell>
                        {format(new Date(rate.effective_from), 'MMM d, yyyy')}
                      </TableCell>
                      <TableCell>
                        {rate.effective_to ? (
                          format(new Date(rate.effective_to), 'MMM d, yyyy')
                        ) : (
                          <Badge variant="secondary">Ongoing</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-mono">
                        {market ? (
                          <span>
                            {market.toFixed(6)}
                            {deviation !== null && (
                              <span
                                className={`ml-1 text-xs ${
                                  deviation >= 0 ? 'text-green-600' : 'text-red-600'
                                }`}
                              >
                                ({deviation >= 0 ? '+' : ''}
                                {deviation.toFixed(1)}%)
                              </span>
                            )}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">N/A</span>
                        )}
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="flex justify-end gap-2">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => setEditingRate(rate)}
                          >
                            Edit
                          </Button>
                          <DeleteExchangeRateButton
                            id={rate.id}
                            currencyPair={`${rate.from_currency} → ${rate.to_currency}`}
                          />
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {historicalRates.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Historical Exchange Rates</CardTitle>
            <CardDescription>
              Exchange rates that are no longer in effect.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>From</TableHead>
                  <TableHead>To</TableHead>
                  <TableHead className="text-right">Rate</TableHead>
                  <TableHead>Period</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {historicalRates.map((rate) => (
                  <TableRow key={rate.id} className="opacity-60">
                    <TableCell>
                      <Badge variant="outline">{rate.from_currency}</Badge>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">{rate.to_currency}</Badge>
                    </TableCell>
                    <TableCell className="text-right font-mono">
                      {rate.rate}
                    </TableCell>
                    <TableCell>
                      {format(new Date(rate.effective_from), 'MMM d, yyyy')}
                      {' - '}
                      {rate.effective_to
                        ? format(new Date(rate.effective_to), 'MMM d, yyyy')
                        : 'N/A'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      {editingRate && (
        <EditExchangeRateDialog
          exchangeRate={editingRate}
          marketRate={getMarketRate(editingRate.from_currency, editingRate.to_currency, marketRates)}
          open={!!editingRate}
          onOpenChange={(open) => !open && setEditingRate(null)}
        />
      )}
    </div>
  );
}

function getMarketRate(
  from: string,
  to: string,
  usdRates: Record<string, number>,
): number | null {
  if (!from || !to || from === to) return null;

  if (from === 'USD') {
    return usdRates[to] ?? null;
  }

  if (to === 'USD') {
    const fromRate = usdRates[from];
    return fromRate ? 1 / fromRate : null;
  }

  const fromRate = usdRates[from];
  const toRate = usdRates[to];

  if (!fromRate || !toRate) return null;

  return toRate / fromRate;
}
