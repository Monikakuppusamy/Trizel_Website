'use client';

import React, { useState, useTransition } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Spinner } from '@kit/ui/spinner';
import { MapPin, ArrowRightLeft, RefreshCw } from 'lucide-react';
import { toast } from '@kit/ui/sonner';
import type { RateCard, RateCardLanePair, RateCardChargeMapping } from '../_lib/types';
import {
  formatCurrencyWithCode,
  formatExchangeRate,
  calculateCurrencySubtotal,
  getUniqueCurrencies,
  isMultiCurrency,
  getUniqueExchangeRates,
} from '../_lib/utils/currency-helpers';
import { recalculateRateCardExchangeRates } from '../_lib/server/rate-card-actions';
import { Trans } from '@kit/ui/trans';
import { summariseLaneInBase } from '../_lib/charge-currency-conversion';
import { useDisplayCurrency } from './display-currency-context';
import { parseDateFromDatabase } from '~/lib/utils/date-format';

interface RateCardSummarySectionProps {
  rateCard: RateCard;
  lanePairs: RateCardLanePair[];
  chargeMappings: RateCardChargeMapping[];
  baseCurrency?: string;
  rateCardId?: string;
}

/*
 * Rate Card Structure:
 * - Each rate card is specific to a service type (e.g., Sea Freight, Air Freight)
 * - Each rate card is specific to a mode (e.g., FCL, LCL, Breakbulk)
 * - Each lane pair within a rate card has its own container type/size
 * - Example: Sea Freight FCL rate card might have:
 *   - Lane Pair 1: CNSHA -> AUMEL with 40GP
 *   - Lane Pair 2: CNSHA -> AUSYD with 40HC
 *   - Lane Pair 3: CNSHA -> AUBNE with 20GP
 */

export function RateCardSummarySection({
  rateCard,
  lanePairs,
  chargeMappings,
  baseCurrency: baseCurrencyProp,
  rateCardId,
}: RateCardSummarySectionProps) {
  const currency = baseCurrencyProp || rateCard.base_currency || 'AUD';

  // Display currency: convert base-currency totals to the user-selected currency.
  // When the selected currency has no rate, `rate` is 1 and we show the base code.
  const { displayCurrency, rate: displayRate, hasRate, convertedBaseAmount } =
    useDisplayCurrency(currency);
  const displayCode = hasRate ? displayCurrency : currency;
  const toDisplay = (baseAmount: number) =>
    formatCurrencyWithCode(baseAmount * displayRate, displayCode);


  // Group lane pairs by route
  const routeGroups = React.useMemo(() => {
    const groups = new Map<string, RateCardLanePair[]>();

    lanePairs.forEach(lp => {
      const routeKey = `${lp.origin_location_code || ''}_${lp.port_of_loading_code || ''}_${lp.port_of_discharge_code || ''}_${lp.delivery_location_code || ''}`;
      const existing = groups.get(routeKey) || [];
      groups.set(routeKey, [...existing, lp]);
    });

    return Array.from(groups.entries()).map(([key, pairs]) => ({
      routeKey: key,
      route: {
        origin: pairs[0]!.origin_location_code,
        pol: pairs[0]!.port_of_loading_code,
        pod: pairs[0]!.port_of_discharge_code,
        delivery: pairs[0]!.delivery_location_code,
      },
      lanePairs: pairs,
    }));
  }, [lanePairs]);

  // State: Route → Container → Carrier hierarchy
  const [selectedRouteIndex, setSelectedRouteIndex] = useState<number>(0);
  const [selectedContainerKey, setSelectedContainerKey] = useState<string>('');
  const [selectedCarrierCode, setSelectedCarrierCode] = useState<string>('');

  const selectedRouteGroup = routeGroups[selectedRouteIndex];

  // Unique containers for the selected route
  const uniqueContainers = React.useMemo(() => {
    if (!selectedRouteGroup) return [];
    const seen = new Map<string, { type: string; size: string }>();
    selectedRouteGroup.lanePairs.forEach(lp => {
      const key = `${lp.container_type?.container_type || 'Any'}_${lp.container_size?.container_size || 'Any'}`;
      if (!seen.has(key)) {
        seen.set(key, {
          type: lp.container_type?.container_type || 'Any',
          size: lp.container_size?.container_size || 'Any',
        });
      }
    });
    return Array.from(seen.entries()).map(([key, val]) => ({ key, ...val }));
  }, [selectedRouteGroup]);

  // Lane pairs filtered by selected container
  const lanePairsForContainer = React.useMemo(() => {
    if (!selectedRouteGroup) return [];
    if (!selectedContainerKey) return selectedRouteGroup.lanePairs;
    return selectedRouteGroup.lanePairs.filter(lp => {
      const key = `${lp.container_type?.container_type || 'Any'}_${lp.container_size?.container_size || 'Any'}`;
      return key === selectedContainerKey;
    });
  }, [selectedRouteGroup, selectedContainerKey]);

  // Unique carriers for the selected route + container
  const uniqueCarriers = React.useMemo(() => {
    const codes = new Set(lanePairsForContainer.map(lp => lp.carrier?.carrier_code || 'No Carrier'));
    return Array.from(codes);
  }, [lanePairsForContainer]);

  // Final selected lane pair based on carrier selection
  const selectedLanePair = React.useMemo(() => {
    if (selectedCarrierCode) {
      const match = lanePairsForContainer.find(
        lp => (lp.carrier?.carrier_code || 'No Carrier') === selectedCarrierCode
      );
      if (match) return match;
    }
    return lanePairsForContainer[0] || lanePairs[0];
  }, [lanePairsForContainer, selectedCarrierCode, lanePairs]);

  // Reset container and carrier when route changes
  React.useEffect(() => {
    if (uniqueContainers.length > 0) {
      setSelectedContainerKey(uniqueContainers[0]!.key);
    }
    setSelectedCarrierCode('');
  }, [selectedRouteIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reset carrier when container changes
  React.useEffect(() => {
    setSelectedCarrierCode('');
  }, [selectedContainerKey]);

  const showRouteDropdown = routeGroups.length > 1;
  const showContainerDropdown = uniqueContainers.length > 1;
  const showCarrierDropdown = uniqueCarriers.length > 1;

  // The selected lane's totals in the base currency, under the active rate
  // mode. A priced charge that cannot be put into the base currency is left
  // out and counted, never added at 1:1, the same rule as
  // rate_card_summaries.unconverted_charges_count (20261126200102).
  const laneSummary = React.useMemo(
    () =>
      summariseLaneInBase(
        chargeMappings
          .filter((c) => c.lane_pair?.id === selectedLanePair?.id)
          .map((c) => ({
            charge_segment: c.charge_segment,
            charge_amount: c.charge_amount,
            charge_currency: c.charge_currency,
            base_currency_amount: convertedBaseAmount(c),
          })),
        currency,
      ),
    [chargeMappings, selectedLanePair?.id, convertedBaseAmount, currency],
  );
  const selectedLanePairTotals = laneSummary.bySegment;
  const selectedLanePairTotal = laneSummary.total;


  // Detect multi-currency charges
  const hasMultipleCurrencies = isMultiCurrency(chargeMappings, currency);

  // Recalculate exchange rates state
  const [isPending, startTransition] = useTransition();
  const [recalculated, setRecalculated] = useState(false);

  // Detect if any cross-currency charges are missing base_currency_amount on the
  // card. A base amount the page filled in at today's rate is still missing on
  // the card, so it still offers Recalculate.
  const hasMissingConversions = chargeMappings.some(
    (c) =>
      (c.charge_currency || 'USD') !== currency &&
      (c.base_currency_amount == null || c.base_currency_amount_is_today_rate),
  );

  const handleRecalculate = () => {
    if (!rateCardId) return;
    startTransition(async () => {
      const result = await recalculateRateCardExchangeRates(rateCardId);
      if (result.error) {
        toast.error(`Failed to recalculate: ${result.error}`);
      } else {
        toast.success(
          `Updated ${result.updated} charges${result.skipped > 0 ? ` (${result.skipped} skipped)` : ''}. Refresh the page to see changes.`,
        );
        setRecalculated(true);
      }
    });
  };

  // Get unique currencies for per-currency subtotals
  const uniqueCurrencies = React.useMemo(
    () => getUniqueCurrencies(chargeMappings),
    [chargeMappings],
  );

  // Get unique exchange rate pairs for the "Exchange Rates Used" section
   
  const exchangeRates = React.useMemo(
    () => getUniqueExchangeRates(chargeMappings, currency),
    [chargeMappings, currency],
  );

   

  const getPercentage = (amount: number, total: number) =>
    total > 0 ? Math.round((amount / total) * 100) : 0;

  function formatDate(dateString: string | Date | null | undefined): string {
    if (!dateString) return 'N/A';
    // Use parseDateFromDatabase (NOT `new Date(str)`): a date-only "YYYY-MM-DD"
    // parsed by `new Date` is UTC midnight, which the browser then reads back in
    // its LOCAL timezone — shifting the day for users behind UTC (Europe/US show
    // the previous day). Since the server renders in its own timezone, that
    // mismatch trips a hydration error → the whole detail page falls into the
    // error boundary for overseas users. parseDateFromDatabase builds the date
    // from its parts in local time, so the day is stable in every timezone.
    const date = parseDateFromDatabase(dateString);
    if (!date || isNaN(date.getTime())) return 'N/A';
    const day = date.getDate().toString().padStart(2, '0');
    const month = (date.getMonth() + 1).toString().padStart(2, '0');
    const year = date.getFullYear();
    return `${day}/${month}/${year}`;
  }

  return (
    <div className="grid gap-6 md:grid-cols-2">
      {/* Left Column - Route Information */}
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <MapPin className="h-5 w-5" />
              Overall Summary
            </CardTitle>
            {selectedLanePair && (
              <p className="text-sm text-muted-foreground mt-1">
                {selectedLanePair.transport_mode?.transport_mode || 'Freight'}
              </p>
            )}
          </CardHeader>
          <CardContent className="space-y-4">
            {lanePairs.length > 0 ? (
              <>
                {selectedLanePair && (
                  <div className="space-y-3">
                    {/* Route dropdown */}
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-muted-foreground">Route</span>
                      {showRouteDropdown ? (
                        <select
                          value={selectedRouteIndex}
                          onChange={(e) => setSelectedRouteIndex(Number(e.target.value))}
                          className="p-1 border rounded-md bg-background text-sm font-medium min-w-[200px] text-right"
                        >
                          {routeGroups.map((group, index) => (
                            <option key={index} value={index}>
                              {[group.route.origin, group.route.pol, group.route.pod, group.route.delivery].filter(Boolean).join(' \u2192 ')}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-medium">
                          {[selectedLanePair.origin_location_code, selectedLanePair.port_of_loading_code, selectedLanePair.port_of_discharge_code, selectedLanePair.delivery_location_code].filter(Boolean).join(' \u2192 ')}
                        </span>
                      )}
                    </div>
                    {/* Container dropdown (unique) */}
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-muted-foreground">Container</span>
                      {showContainerDropdown ? (
                        <select
                          value={selectedContainerKey}
                          onChange={(e) => setSelectedContainerKey(e.target.value)}
                          className="p-1 border rounded-md bg-background text-sm font-medium min-w-[150px] text-right"
                        >
                          {uniqueContainers.map((c) => (
                            <option key={c.key} value={c.key}>
                              {`${c.type} / ${c.size}`}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-medium">
                          {selectedLanePair.container_type?.container_type || 'Any'} / {selectedLanePair.container_size?.container_size || 'Any'}
                        </span>
                      )}
                    </div>
                    {/* Carrier dropdown */}
                    <div className="flex justify-between items-center">
                      <span className="text-sm text-muted-foreground">Carrier</span>
                      {showCarrierDropdown ? (
                        <select
                          value={selectedCarrierCode}
                          onChange={(e) => setSelectedCarrierCode(e.target.value)}
                          className="p-1 border rounded-md bg-background text-sm font-medium min-w-[150px] text-right"
                        >
                          {uniqueCarriers.map((code) => (
                            <option key={code} value={code}>
                              {code}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="font-medium">
                          {selectedLanePair?.carrier?.carrier_code || 'N/A'}
                        </span>
                      )}
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">Transit Time</span>
                      <span className="font-medium">
                        {selectedLanePair?.transit_time_days ? `${selectedLanePair.transit_time_days} days` : 'Not specified'}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">Currency</span>
                      <span className="font-medium">{currency}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">Lane Validity</span>
                      <span className="font-medium">{(selectedLanePair as any).lane_valid_from ? formatDate((selectedLanePair as any).lane_valid_from) : ''} - {(selectedLanePair as any).lane_valid_to ? formatDate((selectedLanePair as any).lane_valid_to) : ''}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-sm text-muted-foreground">Lane Total</span>
                      <span className="font-medium text-green-600" data-test="lane-total">
                        <LaneTotalAmount
                          amount={toDisplay(selectedLanePairTotal)}
                          unconvertedCount={laneSummary.unconvertedCount}
                        />
                      </span>
                    </div>
                    <UnconvertedChargesNote
                      count={laneSummary.unconvertedCount}
                      currency={currency}
                    />
                  </div>
                )}
              </>
            ) : (
              <div className="text-center py-4 text-muted-foreground">
                No lane pairs configured
              </div>
            )}
          </CardContent>
        </Card>

        {/* Cost Breakdown Chart for Selected Lane Pair */}
        <Card>
          <CardHeader>
            <CardTitle>Cost Breakdown</CardTitle>
            <CardDescription>
              {selectedLanePair ?
                `For ${[selectedLanePair.origin_location_code, selectedLanePair.port_of_loading_code, selectedLanePair.port_of_discharge_code, selectedLanePair.delivery_location_code].filter(Boolean).join(' \u2192 ')} (${selectedLanePair.container_type?.container_type || 'Any'}/${selectedLanePair.container_size?.container_size || 'Any'})` :
                'Visual representation of cost components'
              }
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4 text-sm">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded bg-blue-500"></div>
                  <span>Origin Fees ({getPercentage(selectedLanePairTotals.ORG ?? 0, selectedLanePairTotal)}%)</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded bg-green-500"></div>
                  <span>PTP ({getPercentage(selectedLanePairTotals.PTP ?? 0, selectedLanePairTotal)}%)</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded bg-purple-500"></div>
                  <span>Destination ({getPercentage(selectedLanePairTotals.DEST ?? 0, selectedLanePairTotal)}%)</span>
                </div>
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded bg-orange-500"></div>
                  <span>Management ({getPercentage(selectedLanePairTotals.MGMT ?? 0, selectedLanePairTotal)}%)</span>
                </div>
              </div>

              <div className="w-full h-8 bg-muted rounded-lg overflow-hidden flex">
                {(selectedLanePairTotals.ORG ?? 0) > 0 && (
                  <div
                    className="bg-blue-500 h-full"
                    style={{ width: `${getPercentage(selectedLanePairTotals.ORG ?? 0, selectedLanePairTotal)}%` }}
                  ></div>
                )}
                {(selectedLanePairTotals.PTP ?? 0) > 0 && (
                  <div
                    className="bg-green-500 h-full"
                    style={{ width: `${getPercentage(selectedLanePairTotals.PTP ?? 0, selectedLanePairTotal)}%` }}
                  ></div>
                )}
                {(selectedLanePairTotals.DEST ?? 0) > 0 && (
                  <div
                    className="bg-purple-500 h-full"
                    style={{ width: `${getPercentage(selectedLanePairTotals.DEST ?? 0, selectedLanePairTotal)}%` }}
                  ></div>
                )}
                {(selectedLanePairTotals.MGMT ?? 0) > 0 && (
                  <div
                    className="bg-orange-500 h-full"
                    style={{ width: `${getPercentage(selectedLanePairTotals.MGMT ?? 0, selectedLanePairTotal)}%` }}
                  ></div>
                )}
              </div>

              {selectedLanePairTotal === 0 && (
                <p className="text-center text-muted-foreground py-4">
                  No charges configured for this lane pair
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        {/* Exchange Rates Used -- below cost breakdown, shown for multi-currency rate cards */}
        {hasMultipleCurrencies && (exchangeRates.size > 0 || hasMissingConversions) && (
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ArrowRightLeft className="h-5 w-5 text-blue-600" />
                  <CardTitle>Exchange Rates Used</CardTitle>
                </div>
                {rateCardId && hasMissingConversions && !recalculated && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleRecalculate}
                    disabled={isPending}
                  >
                    {isPending ? (
                      <>
                        <Spinner className="mr-2 h-4 w-4" />
                        Recalculating...
                      </>
                    ) : (
                      <>
                        <RefreshCw className="mr-2 h-4 w-4" />
                        Recalculate Rates
                      </>
                    )}
                  </Button>
                )}
              </div>
              <CardDescription>
                Conversion rates applied to this rate card
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {hasMissingConversions && exchangeRates.size === 0 && !recalculated && (
                  <div className="p-3 bg-amber-50 dark:bg-amber-950/20 rounded-lg border border-amber-200 dark:border-amber-900">
                    <p className="text-sm text-amber-800 dark:text-amber-200">
                      Exchange rate conversions are missing. Click &quot;Recalculate Rates&quot; to populate converted amounts.
                    </p>
                  </div>
                )}

                {recalculated && (
                  <div className="p-3 bg-green-50 dark:bg-green-950/20 rounded-lg border border-green-200 dark:border-green-900">
                    <p className="text-sm text-green-800 dark:text-green-200">
                      Exchange rates recalculated. Refresh the page to see updated amounts.
                    </p>
                  </div>
                )}

                {Array.from(exchangeRates.entries()).map(([key, rateInfo]) => {
                  // Find an example charge for this currency pair
                  const exampleCharge = chargeMappings.find(
                    (c) =>
                      (c.charge_currency || 'USD') === rateInfo.fromCurrency &&
                      c.base_currency_amount != null &&
                      c.exchange_rate_to_base != null,
                  );

                  const formula = exampleCharge
                    ? formatExchangeRate(
                        exampleCharge.charge_amount,
                        exampleCharge.exchange_rate_to_base!,
                        exampleCharge.base_currency_amount!,
                        rateInfo.fromCurrency,
                        rateInfo.toCurrency,
                      )
                    : null;

                  return (
                  <div
                    key={key}
                    className="flex flex-col gap-2 p-3 bg-muted/50 rounded-lg"
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Badge variant="secondary">
                          {rateInfo.fromCurrency}
                        </Badge>
                        <ArrowRightLeft className="h-3 w-3 text-muted-foreground" />
                        <Badge variant="default">
                          {rateInfo.toCurrency}
                        </Badge>
                      </div>
                      <span className="font-mono text-sm font-medium">
                        {rateInfo.rate.toFixed(8)}
                      </span>
                    </div>
                    {formula && (
                      <p className="text-xs text-muted-foreground font-mono pl-1">
                        e.g. {formula}
                      </p>
                    )}
                  </div>
                  );
                })}
                {exchangeRates.size > 0 && (
                  <p className="text-xs text-muted-foreground mt-2">
                    Rates captured at time of rate card upload.
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        )}
      </div>

      {/* Right Column - Cost Summary */}
      <div className="space-y-6">
        <Card>
          <CardHeader>
            <CardTitle>Cost Summary</CardTitle>
            <CardDescription>
              {selectedLanePair ?
                [selectedLanePair.origin_location_code, selectedLanePair.port_of_loading_code, selectedLanePair.port_of_discharge_code, selectedLanePair.delivery_location_code].filter(Boolean).join(' \u2192 ') :
                'Cost breakdown by segment'
              }
              {hasMultipleCurrencies && (
                <span className="ml-2 text-xs text-muted-foreground">(amounts in {currency})</span>
              )}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex justify-between">
              <span className="text-muted-foreground">Origin Fees</span>
              <span className="font-medium">
                {toDisplay(selectedLanePairTotals.ORG ?? 0)}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-muted-foreground">Port-to-Port (PTP) Total</span>
              <span className="font-medium text-blue-600">
                {toDisplay(selectedLanePairTotals.PTP ?? 0)}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-muted-foreground">Destination Total</span>
              <span className="font-medium text-blue-600">
                {toDisplay(selectedLanePairTotals.DEST ?? 0)}
              </span>
            </div>

            <div className="flex justify-between">
              <span className="text-muted-foreground">Management Fees</span>
              <span className="font-medium">
                {toDisplay(selectedLanePairTotals.MGMT ?? 0)}
              </span>
            </div>

            <div className="border-t pt-4">
              <div className="flex justify-between items-center">
                <span className="text-lg font-semibold">Lane Pair Total</span>
                <span className="text-2xl font-bold" data-test="lane-pair-total">
                  <LaneTotalAmount
                    amount={toDisplay(selectedLanePairTotal)}
                    unconvertedCount={laneSummary.unconvertedCount}
                  />
                </span>
              </div>
              <UnconvertedChargesNote
                count={laneSummary.unconvertedCount}
                currency={currency}
              />
            </div>

            {/* Per-Currency Subtotals -- shown only for multi-currency rate cards */}
            {hasMultipleCurrencies && uniqueCurrencies.length > 1 && (
              <div className="border-t pt-4 space-y-2">
                <h4 className="text-sm font-semibold text-muted-foreground">
                  Per-Currency Subtotals (native amounts)
                </h4>
                {uniqueCurrencies.map((currencyCode) => {
                  const chargesForLane = selectedLanePair
                    ? chargeMappings.filter((c) => c.lane_pair?.id === selectedLanePair.id)
                    : chargeMappings;
                  const subtotal = calculateCurrencySubtotal(chargesForLane, currencyCode);
                  if (subtotal === 0) return null;
                  return (
                    <div key={currencyCode} className="flex justify-between items-center">
                      <span className="text-sm text-muted-foreground">
                        Subtotal ({currencyCode}):
                      </span>
                      <span className="text-sm font-medium">
                        {formatCurrencyWithCode(subtotal, currencyCode)}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        {/* Service Information card removed — carrier, container, transit time,
            and currency are now in the Overall Summary card */}
      </div>
    </div>
  );
}

/**
 * A total that leaves out charges it could not convert is a floor, not a
 * price: say "at least" rather than print it as if it were complete.
 */
function LaneTotalAmount({
  amount,
  unconvertedCount,
}: {
  amount: string;
  unconvertedCount: number;
}) {
  if (unconvertedCount === 0) {
    return <>{amount}</>;
  }

  return (
    <Trans i18nKey="common:rateCards.laneTotalAtLeast" values={{ amount }} />
  );
}

function UnconvertedChargesNote({
  count,
  currency,
}: {
  count: number;
  currency: string;
}) {
  if (count === 0) {
    return null;
  }

  return (
    <p
      className="text-muted-foreground text-xs"
      data-test="lane-total-unconverted-note"
    >
      <Trans
        i18nKey="common:rateCards.laneTotalUnconverted"
        values={{ count, currency }}
      />
    </p>
  );
}
