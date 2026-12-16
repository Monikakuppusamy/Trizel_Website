'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  TrendingDown,
  TrendingUp,
  MapPin,
  Building2,
  DollarSign,
  BarChart3,
  ArrowUpDown,
  Calculator,
  Package,
  Zap,
  GitCompare,
  Info,
  ExternalLink,
  Ship
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Separator } from '@kit/ui/separator';
import { Spinner } from '@kit/ui/spinner';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip as RechartsTooltip,
  XAxis,
  YAxis
} from 'recharts';
import { ChartContainer, ChartConfig } from '@kit/ui/chart';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';

import { getComparableRateCards, type LaneComparison } from '../_lib/server/rate-card-comparison';
import { getAllRateCardsWithLanes, type ExchangeRateInfo } from '../_lib/server/rate-card-comparison-all-lanes';
import {
  ComparisonCurrencyControls,
  ComparisonCurrencyProvider,
  useComparisonCurrency,
  type ComparisonCurrencyOption,
} from './comparison-currency-context';
import {
  formatAmount,
  storedBaseAmount,
} from '../_lib/comparison-currency-convert';

interface RateComparisonDashboardProps {
  accountId: string;
  accountSlug: string;
  selectedRateCardIds: string[];
  selectedLaneIds: string[];
}

export function RateComparisonDashboard({
  accountId,
  accountSlug,
  selectedRateCardIds,
  selectedLaneIds
}: RateComparisonDashboardProps) {
  const [loading, setLoading] = useState(true);
  const [comparisons, setComparisons] = useState<LaneComparison[]>([]);
  const [referenceOnlyLanes, setReferenceOnlyLanes] = useState<LaneComparison[]>([]);
  const [exchangeRates, setExchangeRates] = useState<ExchangeRateInfo[]>([]);
  const [baseCurrency, setBaseCurrency] = useState('AUD');
  const [showReferenceOnly, setShowReferenceOnly] = useState(false);
  // Comparison-currency selector data (currency master + USD-pivot rates).
  const [currencies, setCurrencies] = useState<ComparisonCurrencyOption[]>([]);
  const [usdRates, setUsdRates] = useState<Record<string, number>>({ USD: 1 });
  const [accountBaseCurrency, setAccountBaseCurrency] = useState('AUD');
  const [error, setError] = useState<string | null>(null);
  
  // Global simulation controls state
  const [simulationVolume, setSimulationVolume] = useState(1);
  const [simulationPeriod, setSimulationPeriod] = useState<'month' | 'quarter' | 'year'>('month');
  const [simulationMode, setSimulationMode] = useState<'per_period' | 'total'>('per_period');

  const involvedCurrencies = useInvolvedCurrencies(comparisons);

  useEffect(() => {
    async function fetchComparisons() {
      try {
        setLoading(true);
        setError(null);
        const result = await getAllRateCardsWithLanes(accountId, selectedRateCardIds, selectedLaneIds);

        setComparisons(result.comparableLanes);
        setReferenceOnlyLanes(result.referenceOnlyLanes);
        setExchangeRates(result.exchangeRates);
        setBaseCurrency(result.baseCurrency);
        setCurrencies(result.currencies);
        setUsdRates(result.usdRates);
        setAccountBaseCurrency(result.accountBaseCurrency);
        
        // If no comparable lanes but have reference lanes, show them
        if (result.comparableLanes.length === 0 && result.referenceOnlyLanes.length > 0) {
          setShowReferenceOnly(true);
        }
      } catch (error) {
        console.error('Error fetching comparisons:', error);
        setError('Failed to load comparison data. Please try again.');
      } finally {
        setLoading(false);
      }
    }

    fetchComparisons();
  }, [accountId, selectedRateCardIds, selectedLaneIds]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (error) {
    return (
      <Card className="border-destructive/50 bg-destructive/5">
        <CardContent className="py-8">
          <div className="text-center">
            <p className="text-sm text-destructive">{error}</p>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (comparisons.length === 0 && referenceOnlyLanes.length === 0) {
    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center">
            <GitCompare className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-semibold mb-2">No Lanes Found</h3>
            <p className="text-muted-foreground mb-4">
              The selected rate cards don&apos;t contain any lanes to display.
            </p>
            <div className="mt-4 text-xs text-muted-foreground">
              Selected Rate Cards: {selectedRateCardIds.length} | Selected Lanes: {selectedLaneIds.length}
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  // If only reference lanes exist, show them with appropriate messaging
  if (comparisons.length === 0 && referenceOnlyLanes.length > 0) {
    return (
      <div className="space-y-6">
        <Card className="border-yellow-200 bg-yellow-50/50">
          <CardContent className="py-6">
            <div className="flex items-start gap-4">
              <GitCompare className="h-8 w-8 text-yellow-600 mt-1" />
              <div className="flex-1">
                <h3 className="text-lg font-semibold mb-2">Reference Rates Only</h3>
                <p className="text-muted-foreground mb-4">
                  Found {referenceOnlyLanes.length} lane{referenceOnlyLanes.length > 1 ? 's' : ''} with single rate options. 
                  Comparison requires multiple rate cards for the same route.
                </p>
                <div className="bg-card rounded-lg p-4 border border-yellow-200 dark:border-yellow-800">
                  <h4 className="font-medium mb-2 text-sm">To enable comparison:</h4>
                  <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
                    <li>Request quotes from additional LSPs for these routes</li>
                    <li>Ensure rate cards have matching lane attributes</li>
                    <li>Check that multiple vendors cover the same origin-destination pairs</li>
                  </ul>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Show reference lanes in a table */}
        <Card>
          <CardHeader>
            <CardTitle>Available Rate Cards (Reference Only)</CardTitle>
            <CardDescription>
              These lanes have only one rate option and cannot be compared
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Route</TableHead>
                  <TableHead>LSP</TableHead>
                  <TableHead>Container</TableHead>
                  <TableHead>Service</TableHead>
                  <TableHead className="text-right">Total Charge</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {referenceOnlyLanes.map((lane, idx) => {
                  const rateCard = lane.rate_cards[0]!; // Only one rate card per lane
                  return (
                    <TableRow key={idx}>
                      <TableCell className="font-medium">
                        {lane.origin_location_code} → {lane.delivery_location_code}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          {rateCard.lsp_logo ? (
                            <img 
                              src={rateCard.lsp_logo} 
                              alt={rateCard.lsp_name}
                              className="h-6 w-6 rounded-full"
                            />
                          ) : (
                            <Building2 className="h-4 w-4 text-muted-foreground" />
                          )}
                          <span>{rateCard.lsp_name}</span>
                        </div>
                      </TableCell>
                      <TableCell>
                        {rateCard.container_type && rateCard.container_size && (
                          <Badge variant="outline">
                            {rateCard.container_type} - {rateCard.container_size}
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        {rateCard.service_type && (
                          <Badge variant="outline">{rateCard.service_type}</Badge>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-medium">
                        {rateCard.currency} {rateCard.total_charge.toLocaleString()}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <ComparisonCurrencyProvider
      defaultCurrency={accountBaseCurrency}
      usdRates={usdRates}
    >
      <div className="space-y-8">
        {/* Comparison currency + rate-mode controls */}
        <ComparisonCurrencyControls
          currencies={currencies}
          involvedCurrencies={involvedCurrencies}
          rateCards={comparisons.flatMap((lane) =>
            lane.rate_cards.map((rc) => ({
              charges: rc.charges_breakdown,
              rcBase: rc.currency,
            })),
          )}
        />

        {/* Hero Metrics Row - 4 Equal Cards */}
        <MetricsOverview comparisons={comparisons} />

        {/* Simulation Controls */}
        <SimulationControlPanel
          volume={simulationVolume}
          period={simulationPeriod}
          mode={simulationMode}
          onVolumeChange={setSimulationVolume}
          onPeriodChange={setSimulationPeriod}
          onModeChange={setSimulationMode}
          comparisons={comparisons}
        />

        {/* Exchange Rates Used (to the selected comparison currency) */}
        <ConversionRatesCard involvedCurrencies={involvedCurrencies} />

        {/* Full-Width Charge Analysis */}
        <div className="grid grid-cols-1 gap-6">
          <ChargeCodeBreakdown comparisons={comparisons} accountSlug={accountSlug} />
        </div>

        {/* Detailed Data Tables */}
        <div className="grid grid-cols-1 gap-6">
          <LanesComparisonTable comparisons={comparisons} accountSlug={accountSlug} />
        </div>

        {/* Partial-coverage lanes: covered by only one of the selected cards, so
            there's nothing to compare — surfaced (not hidden) for visibility. */}
        {referenceOnlyLanes.length > 0 && (
          <div className="grid grid-cols-1 gap-6">
            <ReferenceOnlyLanesTable lanes={referenceOnlyLanes} />
          </div>
        )}
      </div>
    </ComparisonCurrencyProvider>
  );
}

// Lanes covered by a single rate card (no second quote to compare against).
// Shown alongside the comparable lanes so partial coverage is visible instead of
// silently dropped.
function ReferenceOnlyLanesTable({ lanes }: { lanes: LaneComparison[] }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Single-Option Lanes (Reference Only)</CardTitle>
        <CardDescription>
          These lanes are quoted by only one of the selected rate cards, so there
          is nothing to compare against — shown here for reference.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Route</TableHead>
              <TableHead>LSP</TableHead>
              <TableHead>Container</TableHead>
              <TableHead>Service</TableHead>
              <TableHead className="text-right">Total Charge</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lanes.map((lane, idx) => {
              const rateCard = lane.rate_cards[0]!;
              return (
                <TableRow key={idx}>
                  <TableCell className="font-medium">
                    {lane.origin_location_code} → {lane.delivery_location_code}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {rateCard.lsp_logo ? (
                        <img
                          src={rateCard.lsp_logo}
                          alt={rateCard.lsp_name}
                          className="h-6 w-6 rounded-full"
                        />
                      ) : (
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                      )}
                      <span>{rateCard.lsp_name}</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    {rateCard.container_type && rateCard.container_size && (
                      <Badge variant="outline">
                        {rateCard.container_type} - {rateCard.container_size}
                      </Badge>
                    )}
                  </TableCell>
                  <TableCell>
                    {rateCard.service_type && (
                      <Badge variant="outline">{rateCard.service_type}</Badge>
                    )}
                  </TableCell>
                  <TableCell className="text-right font-medium">
                    {rateCard.currency} {rateCard.total_charge.toLocaleString()}
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}

// Collect every currency involved in the comparison (card bases + charge currencies).
function useInvolvedCurrencies(comparisons: LaneComparison[]): string[] {
  return useMemo(() => {
    const set = new Set<string>();
    comparisons.forEach((lane) =>
      lane.rate_cards.forEach((rc) => {
        if (rc.currency) set.add(rc.currency);
        rc.charges_breakdown.forEach((c) => {
          if (c.charge_currency) set.add(c.charge_currency);
        });
      }),
    );
    return Array.from(set);
  }, [comparisons]);
}

// Exchange-rate chips, expressed against the selected comparison currency.
function ConversionRatesCard({
  involvedCurrencies,
}: {
  involvedCurrencies: string[];
}) {
  const { comparisonCurrency, crossRate } = useComparisonCurrency();

  const rows = involvedCurrencies
    .filter((cur) => cur !== comparisonCurrency)
    .map((cur) => ({ cur, rate: crossRate(cur, comparisonCurrency) }))
    .filter((r): r is { cur: string; rate: number } => r.rate != null);

  if (rows.length === 0) return null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-sm">
          <DollarSign className="h-4 w-4" />
          Exchange Rates Used
        </CardTitle>
        <CardDescription className="text-xs">
          All charges are converted to {comparisonCurrency} for comparison
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="flex flex-wrap gap-3">
          {rows.map((r) => (
            <div
              key={r.cur}
              className="flex items-center gap-1.5 rounded-md border px-3 py-1.5 text-sm"
            >
              <span className="font-medium">{r.cur}</span>
              <span className="text-muted-foreground">&rarr;</span>
              <span className="font-medium">{comparisonCurrency}</span>
              <span className="text-muted-foreground ml-1">@</span>
              <span className="font-mono text-xs">{r.rate.toFixed(4)}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}

function MetricsOverview({ comparisons }: { comparisons: LaneComparison[] }) {
  const { totalFor, format } = useComparisonCurrency();
  const total = (rc: LaneComparison['rate_cards'][0]) =>
    totalFor(rc.charges_breakdown, rc.currency);

  // Calculate metrics (in the selected comparison currency)
  const totalLanes = comparisons.length;
  const totalSavings = comparisons.reduce((sum, lane) => {
    const prices = lane.rate_cards.map(total);
    const lowest = Math.min(...prices);
    const highest = Math.max(...prices);
    return sum + (highest - lowest);
  }, 0);

  const avgSavingsPercent = comparisons.length > 0 ? comparisons.reduce((sum, lane) => {
    const prices = lane.rate_cards.map(total);
    const lowest = Math.min(...prices);
    const highest = Math.max(...prices);
    const savingsPercent = lowest > 0 ? ((highest - lowest) / lowest) * 100 : 0;
    return sum + savingsPercent;
  }, 0) / comparisons.length : 0;

  // Find best LSP
  const lspWins = new Map<string, number>();
  comparisons.forEach(lane => {
    const lowestPrice = Math.min(...lane.rate_cards.map(total));
    lane.rate_cards.forEach(rc => {
      if (total(rc) === lowestPrice) {
        lspWins.set(rc.lsp_name, (lspWins.get(rc.lsp_name) || 0) + 1);
      }
    });
  });
  const bestLSP = Array.from(lspWins.entries()).sort((a, b) => b[1] - a[1])[0];

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <Card className="bg-gradient-to-br from-blue-50 to-blue-100/50 dark:from-blue-950/50 dark:to-blue-900/25 border-blue-200 dark:border-blue-800">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-blue-900 dark:text-blue-100">
            Comparable Lanes
          </CardTitle>
          <MapPin className="h-4 w-4 text-blue-600 dark:text-blue-400" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-blue-900 dark:text-blue-100">{totalLanes}</div>
          <p className="text-xs text-blue-700 dark:text-blue-300">
            Routes with multiple options
          </p>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-green-50 to-green-100/50 dark:from-green-950/50 dark:to-green-900/25 border-green-200 dark:border-green-800">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-green-900 dark:text-green-100">
            Total Savings Potential
          </CardTitle>
          <DollarSign className="h-4 w-4 text-green-600 dark:text-green-400" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-green-900 dark:text-green-100">
            {format(totalSavings)}
          </div>
          <p className="text-xs text-green-700 dark:text-green-300">
            By choosing lowest rates
          </p>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-purple-50 to-purple-100/50 dark:from-purple-950/50 dark:to-purple-900/25 border-purple-200 dark:border-purple-800">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-purple-900 dark:text-purple-100">
            Average Savings
          </CardTitle>
          <TrendingDown className="h-4 w-4 text-purple-600 dark:text-purple-400" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-purple-900 dark:text-purple-100">
            {avgSavingsPercent.toFixed(1)}%
          </div>
          <p className="text-xs text-purple-700 dark:text-purple-300">
            Cost reduction potential
          </p>
        </CardContent>
      </Card>

      <Card className="bg-gradient-to-br from-orange-50 to-orange-100/50 dark:from-orange-950/50 dark:to-orange-900/25 border-orange-200 dark:border-orange-800">
        <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
          <CardTitle className="text-sm font-medium text-orange-900 dark:text-orange-100">
            Best Performing LSP
          </CardTitle>
          <Building2 className="h-4 w-4 text-orange-600 dark:text-orange-400" />
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold text-orange-900 dark:text-orange-100">
            {bestLSP?.[0] || 'N/A'}
          </div>
          <p className="text-xs text-orange-700 dark:text-orange-300">
            {bestLSP ? `${Math.round((bestLSP[1] / totalLanes) * 100)}% win rate` : 'No data'}
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function PriceComparisonChart({ comparisons }: { comparisons: LaneComparison[] }) {
  // Helper to get display label with carrier name when same vendor has multiple options
  function getLabel(rc: LaneComparison['rate_cards'][0], allRcs: LaneComparison['rate_cards']): string {
    const sameLspCount = allRcs.filter(r => r.lsp_id === rc.lsp_id).length;
    if (sameLspCount > 1 && rc.carrier_name) {
      return `${rc.lsp_name} (${rc.carrier_name})`;
    }
    return rc.lsp_name;
  }

  // Prepare data for chart
  const chartData = comparisons.slice(0, 10).map(lane => {
    const size = lane.rate_cards[0]?.container_size;
    const cType = lane.rate_cards[0]?.container_type;
    const suffix = size ? ` (${cType ? cType + ' ' : ''}${size})` : '';
    const data: any = {
      lane: `${lane.origin_location_code} → ${lane.delivery_location_code}${suffix}`
    };
    lane.rate_cards.forEach(rc => {
      data[getLabel(rc, lane.rate_cards)] = rc.total_charge;
    });
    return data;
  });

  const lspNames = Array.from(new Set(comparisons.flatMap(lane =>
    lane.rate_cards.map(rc => getLabel(rc, lane.rate_cards))
  )));

  const colors = ['#8b5cf6', '#3b82f6', '#10b981', '#f59e0b', '#ef4444'];

  const chartConfig = {
    price: {
      label: 'Price',
      color: 'hsl(var(--chart-1))',
    },
  } satisfies ChartConfig;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <BarChart3 className="h-5 w-5" />
          Lane-wise Price Comparison
        </CardTitle>
        <CardDescription>
          Compare rates across different lanes and LSPs
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer className="h-80 w-full" config={chartConfig}>
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={chartData} margin={{ top: 20, right: 30, left: 20, bottom: 5 }}>
              <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
              <XAxis 
                dataKey="lane" 
                angle={-45}
                textAnchor="end"
                height={80}
                fontSize={10}
              />
              <YAxis tickFormatter={(value) => `$${value.toLocaleString()}`} />
              <RechartsTooltip
                formatter={(value: any) => [`$${value.toLocaleString()}`, 'Price']}
                contentStyle={{
                  backgroundColor: 'hsl(var(--background))',
                  border: '1px solid hsl(var(--border))',
                  borderRadius: '6px',
                }}
              />
              <Legend />
              {lspNames.map((lsp, index) => (
                <Bar 
                  key={lsp}
                  dataKey={lsp} 
                  fill={colors[index % colors.length]}
                  radius={[2, 2, 0, 0]}
                />
              ))}
            </BarChart>
          </ResponsiveContainer>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

function SavingsDistributionChart({ comparisons }: { comparisons: LaneComparison[] }) {
  const savingsData = [
    { range: '0-10%', count: 0, color: '#10b981' },
    { range: '10-25%', count: 0, color: '#3b82f6' },
    { range: '25-50%', count: 0, color: '#f59e0b' },
    { range: '50%+', count: 0, color: '#ef4444' },
  ];

  comparisons.forEach(lane => {
    const prices = lane.rate_cards.map(rc => rc.total_charge);
    const lowest = Math.min(...prices);
    const highest = Math.max(...prices);
    const savingsPercent = lowest > 0 ? ((highest - lowest) / lowest) * 100 : 0;

    if (savingsPercent <= 10) savingsData[0]!.count++;
    else if (savingsPercent <= 25) savingsData[1]!.count++;
    else if (savingsPercent <= 50) savingsData[2]!.count++;
    else savingsData[3]!.count++;
  });

  const chartConfig = {
    count: {
      label: 'Lanes',
      color: 'hsl(var(--chart-1))',
    },
  } satisfies ChartConfig;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <ArrowUpDown className="h-5 w-5" />
          Savings Distribution
        </CardTitle>
        <CardDescription>
          Distribution of potential savings across lanes
        </CardDescription>
      </CardHeader>
      <CardContent>
        <ChartContainer className="h-80 w-full" config={chartConfig}>
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={savingsData}
                cx="50%"
                cy="50%"
                outerRadius={100}
                dataKey="count"
              >
                {savingsData.map((entry, index) => (
                  <Cell key={`cell-${index}`} fill={entry.color} />
                ))}
              </Pie>
              <RechartsTooltip
                formatter={(value: any, name: any, props: any) => [
                  `${value} lanes`,
                  `${props.payload.range} savings`
                ]}
              />
              <Legend 
                formatter={(value: any, entry: any) => 
                  `${entry.payload.range}: ${entry.payload.count} lanes`
                }
                wrapperStyle={{ fontSize: '12px', paddingTop: '10px' }}
              />
            </PieChart>
          </ResponsiveContainer>
        </ChartContainer>
      </CardContent>
    </Card>
  );
}

function LanesComparisonTable({ comparisons, accountSlug }: { comparisons: LaneComparison[]; accountSlug: string }) {
  const { totalFor, format, comparisonCurrency } = useComparisonCurrency();
  const total = (rc: LaneComparison['rate_cards'][0]) =>
    totalFor(rc.charges_breakdown, rc.currency);
  // Sum of the charges in the rate card's own base currency (for verification).
  const baseTotal = (rc: LaneComparison['rate_cards'][0]) =>
    rc.charges_breakdown.reduce((sum, c) => sum + storedBaseAmount(c), 0);
  return (
    <Card>
      <CardHeader>
        <CardTitle>Detailed Lane Comparison</CardTitle>
        <CardDescription>
          Side-by-side comparison of rates for each comparable lane
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-6">
          {comparisons.map((lane, index) => {
            const lowestPrice = Math.min(...lane.rate_cards.map(total));
            const highestPrice = Math.max(...lane.rate_cards.map(total));
            const priceRange = highestPrice - lowestPrice;
            const priceRangePercent = lowestPrice > 0 ? (priceRange / lowestPrice) * 100 : 0;
            const lowestRc = lane.rate_cards.find(rc => total(rc) === lowestPrice);
            const highestRc = lane.rate_cards.find(rc => total(rc) === highestPrice);

            return (
              <div key={index} className="border rounded-lg p-4 space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <h3 className="font-semibold">
                      {lane.origin_location_code} → {lane.delivery_location_code}
                    </h3>
                    {(lane.rate_cards[0]?.container_type || lane.rate_cards[0]?.container_size) && (
                      <Badge variant="outline" className="text-xs font-normal">
                        {[lane.rate_cards[0]?.container_type, lane.rate_cards[0]?.container_size].filter(Boolean).join(' ')}
                      </Badge>
                    )}
                  </div>
                  <Badge variant={priceRangePercent > 25 ? "destructive" : "secondary"}>
                    {priceRangePercent.toFixed(0)}% variance
                  </Badge>
                </div>

                {/* Summary: Lowest vs Highest */}
                {lowestRc && highestRc && lowestRc !== highestRc && (
                  <div className="flex flex-wrap items-center gap-2 text-sm px-1">
                    <TrendingDown className="h-4 w-4 text-green-600 shrink-0" />
                    <span className="text-green-700 dark:text-green-400 font-medium">
                      {lowestRc.carrier_name || lowestRc.lsp_name}
                    </span>
                    <span className="text-muted-foreground">is lowest</span>
                    <span className="text-muted-foreground mx-1">|</span>
                    <TrendingUp className="h-4 w-4 text-red-500 shrink-0" />
                    <span className="text-red-600 dark:text-red-400 font-medium">
                      {highestRc.carrier_name || highestRc.lsp_name}
                    </span>
                    <span className="text-muted-foreground">
                      is +{format(priceRange)} higher
                    </span>
                  </div>
                )}

                <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {lane.rate_cards.map((rc, rcIndex) => {
                    const rcTotal = total(rc);
                    const isLowest = rcTotal === lowestPrice;
                    const isHighest = rcTotal === highestPrice && lowestPrice !== highestPrice;
                    const priceDiff = rcTotal - lowestPrice;
                    const priceDiffPercent = lowestPrice > 0 ? (priceDiff / lowestPrice) * 100 : 0;

                    return (
                      <div
                        key={rcIndex}
                        className={`p-3 rounded-lg border ${
                          isLowest
                            ? 'bg-green-50 border-green-200 dark:bg-green-950/20'
                            : isHighest
                              ? 'bg-red-50 border-red-200 dark:bg-red-950/20'
                              : 'bg-muted/30'
                        }`}
                      >
                        <div className="flex items-center justify-between mb-1">
                          <div>
                            <div className="font-medium">{rc.lsp_name}</div>
                            {rc.currency && (
                              <div className="text-xs text-muted-foreground">Base: {rc.currency}</div>
                            )}
                          </div>
                          {isLowest ? (
                            <Badge variant="default" className="bg-green-600">
                              Lowest
                            </Badge>
                          ) : isHighest ? (
                            <Badge variant="destructive">
                              Highest
                            </Badge>
                          ) : (
                            <div className="flex items-center gap-1 text-sm text-muted-foreground">
                              <TrendingUp className="h-3 w-3" />
                              +{priceDiffPercent.toFixed(0)}%
                            </div>
                          )}
                        </div>
                        {rc.carrier_name && (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground mb-2">
                            <Ship className="h-3 w-3" />
                            {rc.carrier_name}
                          </div>
                        )}
                        <div className={`text-lg font-bold ${isLowest ? 'text-green-600' : isHighest ? 'text-red-600' : ''}`}>
                          {format(rcTotal)}
                          {rc.currency && rc.currency !== comparisonCurrency && (
                            <span className="ml-1 text-xs font-normal text-muted-foreground">
                              ({formatAmount(rc.currency, baseTotal(rc))})
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between mt-1">
                          <div className="text-xs text-muted-foreground">
                            {rc.charges_breakdown.length} charges
                          </div>
                          <a
                            href={`/home/${accountSlug}/rate-cards/${rc.rate_card_id}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                          >
                            View rate card
                            <ExternalLink className="h-3 w-3" />
                          </a>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}

function LSPPerformanceChart({ comparisons }: { comparisons: LaneComparison[] }) {
  // Calculate LSP performance
  const lspStats = new Map<string, { wins: number; totalLanes: number; avgPrice: number; totalPrice: number }>();
  
  comparisons.forEach(lane => {
    const lowestPrice = Math.min(...lane.rate_cards.map(rc => rc.total_charge));
    lane.rate_cards.forEach(rc => {
      const existing = lspStats.get(rc.lsp_name) || { wins: 0, totalLanes: 0, avgPrice: 0, totalPrice: 0 };
      existing.totalLanes++;
      existing.totalPrice += rc.total_charge;
      if (rc.total_charge === lowestPrice) {
        existing.wins++;
      }
      lspStats.set(rc.lsp_name, existing);
    });
  });

  const performanceData = Array.from(lspStats.entries()).map(([lsp, stats]) => ({
    name: lsp,
    wins: stats.wins,
    totalLanes: stats.totalLanes,
    winRate: Math.round((stats.wins / stats.totalLanes) * 100),
    avgPrice: Math.round(stats.totalPrice / stats.totalLanes),
  })).sort((a, b) => b.winRate - a.winRate);

  const chartConfig = {
    winRate: {
      label: 'Win Rate %',
      color: 'hsl(var(--chart-1))',
    },
  } satisfies ChartConfig;

  if (performanceData.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>LSP Performance Ranking</CardTitle>
          <CardDescription>
            Performance ranking based on lowest rate frequency
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-center h-64 text-muted-foreground">
            No performance data available
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>LSP Performance Ranking</CardTitle>
        <CardDescription>
          Performance ranking based on lowest rate frequency
        </CardDescription>
      </CardHeader>
      <CardContent className="p-6">
        {/* Debug info */}
        <div className="mb-4 text-sm text-muted-foreground">
          Data points: {performanceData.length}
        </div>
        
        {/* Simple table fallback for now to ensure data is visible */}
        <div className="space-y-3">
          {performanceData.map((lsp, index) => (
            <div key={lsp.name} className="flex items-center justify-between p-3 bg-muted/30 rounded-lg">
              <div className="flex items-center gap-3">
                <div className={`w-3 h-3 rounded-full ${index === 0 ? 'bg-green-500' : 'bg-blue-500'}`} />
                <span className="font-medium">{lsp.name.trim()}</span>
              </div>
              <div className="text-right">
                <div className="font-semibold">{lsp.winRate}%</div>
                <div className="text-xs text-muted-foreground">
                  {lsp.wins}/{lsp.totalLanes} wins
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Try vertical bar chart instead */}
        <div className="mt-6 h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart 
              data={performanceData} 
              margin={{ top: 20, right: 30, left: 20, bottom: 60 }}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis 
                dataKey="name" 
                angle={-45}
                textAnchor="end"
                height={60}
                fontSize={11}
              />
              <YAxis 
                domain={[0, 100]}
                tickFormatter={(value) => `${value}%`}
              />
              <RechartsTooltip
                formatter={(value: number) => [`${value}%`, 'Win Rate']}
                labelFormatter={(label) => `LSP: ${label}`}
              />
              <Bar 
                dataKey="winRate" 
                fill="#3b82f6"
                radius={[4, 4, 0, 0]}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
} 

// NEW: Charge Code Breakdown Component
function ChargeCodeBreakdown({ comparisons, accountSlug }: { comparisons: LaneComparison[]; accountSlug: string }) {
  const { convert, totalFor, format, comparisonCurrency } = useComparisonCurrency();
  const total = (rc: LaneComparison['rate_cards'][0]) =>
    totalFor(rc.charges_breakdown, rc.currency);
  if (comparisons.length === 0) return null;

  // Get all unique charge codes across all rate cards
  const allChargeCodes = new Set<string>();
  const chargeCodeNames = new Map<string, string>();
  const chargeCodeSegments = new Map<string, string>();

  comparisons.forEach(lane => {
    lane.rate_cards.forEach(rc => {
      rc.charges_breakdown.forEach(charge => {
        allChargeCodes.add(charge.charge_code_id);
        if (charge.charge_code_name) {
          chargeCodeNames.set(charge.charge_code_id, charge.charge_code_name);
        }
        if (charge.charge_segment) {
          chargeCodeSegments.set(charge.charge_code_id, charge.charge_segment);
        }
      });
    });
  });

  // Sort charge codes by segment then name for logical grouping
  const segmentOrder: Record<string, number> = { 'ORG': 0, 'PTP': 1, 'DEST': 2, 'MGMT': 3 };
  const sortedChargeCodes = Array.from(allChargeCodes).sort((a, b) => {
    const segA = segmentOrder[chargeCodeSegments.get(a) || 'MGMT'] ?? 4;
    const segB = segmentOrder[chargeCodeSegments.get(b) || 'MGMT'] ?? 4;
    if (segA !== segB) return segA - segB;
    return (chargeCodeNames.get(a) || a).localeCompare(chargeCodeNames.get(b) || b);
  });

  // Helper to get a unique display label for each rate card entry
  // When same vendor has multiple carrier options, append carrier name
  function getRcDisplayLabel(rc: LaneComparison['rate_cards'][0], allRcs: LaneComparison['rate_cards']): string {
    const sameLspCount = allRcs.filter(r => r.lsp_id === rc.lsp_id).length;
    if (sameLspCount > 1 && rc.carrier_name) {
      return `${rc.lsp_name} (${rc.carrier_name})`;
    }
    return rc.lsp_name;
  }

  // Prepare chart data for charge code comparison
  const chartData = comparisons.map(lane => {
    const origin = lane.origin_location_code || 'N/A';
    const destination = lane.delivery_location_code || 'N/A';
    const laneKey = `${origin} → ${destination}`;

    const lspData: any = { lane: laneKey };

    lane.rate_cards.forEach(rc => {
      const label = getRcDisplayLabel(rc, lane.rate_cards);
      sortedChargeCodes.forEach(chargeCodeId => {
        const charge = rc.charges_breakdown.find(c => c.charge_code_id === chargeCodeId);
        const chargeName = chargeCodeNames.get(chargeCodeId) || chargeCodeId;
        const key = `${label}_${chargeName}`;
        lspData[key] = Number(charge?.base_currency_amount ?? charge?.charge_amount ?? 0);
      });
      lspData[`${label}_Total`] = rc.total_charge;
    });

    return lspData;
  });

  // Colors for different LSPs
  const lspColors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Package className="h-5 w-5" />
          Charge Code Breakdown
        </CardTitle>
        <CardDescription>
          Compare individual charges across LSPs for each lane
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-8">
          {/* Detailed Table */}
          <div className="space-y-6">
            <h4 className="text-lg font-semibold">Detailed Breakdown</h4>
            {comparisons.map((lane, laneIndex) => {
              const origin = lane.origin_location_code || 'N/A';
              const destination = lane.delivery_location_code || 'N/A';
              
              return (
                <div key={laneIndex} className="border rounded-lg p-4">
                  <div className="flex items-center gap-2 mb-4">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <h4 className="font-medium">{origin} → {destination}</h4>
                  </div>
                  
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Charge Code</TableHead>
                          <TableHead>Segment</TableHead>
                          {lane.rate_cards.map((rc, rcIdx) => (
                            <TableHead key={`${rc.rate_card_id}-${rcIdx}`} className="text-center">
                              <div className="flex flex-col items-center gap-0.5">
                                <span>{rc.lsp_name}</span>
                                {rc.carrier_name && (
                                  <span className="text-xs font-normal text-muted-foreground">
                                    {rc.carrier_name}
                                  </span>
                                )}
                                {rc.currency && (
                                  <span className="text-xs font-normal text-muted-foreground">
                                    Base: {rc.currency}
                                  </span>
                                )}
                                <a
                                  href={`/home/${accountSlug}/rate-cards/${rc.rate_card_id}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-0.5 text-xs font-normal text-primary hover:underline"
                                >
                                  Rate card <ExternalLink className="h-2.5 w-2.5" />
                                </a>
                              </div>
                            </TableHead>
                          ))}
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {sortedChargeCodes.map(chargeCodeId => {
                          // Check if any rate card has this charge code for this lane
                          const hasCharge = lane.rate_cards.some(rc =>
                            rc.charges_breakdown.some(charge => charge.charge_code_id === chargeCodeId)
                          );

                          if (!hasCharge) return null;

                          const segment = chargeCodeSegments.get(chargeCodeId);

                          return (
                            <TableRow key={chargeCodeId}>
                              <TableCell className="font-medium">
                                {chargeCodeNames.get(chargeCodeId) || chargeCodeId}
                              </TableCell>
                              <TableCell>
                                {segment && (
                                  <Badge variant="outline" className="text-xs">
                                    {segment}
                                  </Badge>
                                )}
                              </TableCell>
                              {lane.rate_cards.map((rc, rcIdx) => {
                                const charge = rc.charges_breakdown.find(c => c.charge_code_id === chargeCodeId);
                                const hasCharge = !!charge;
                                const amount = charge ? convert(charge, rc.currency).amount : 0;

                                // Find the lowest amount for this charge code across all LSPs
                                // Include 0 for LSPs that don't have this charge (they effectively charge 0)
                                const allAmounts = lane.rate_cards
                                  .map(r => {
                                    const c = r.charges_breakdown.find(c => c.charge_code_id === chargeCodeId);
                                    return c ? convert(c, r.currency).amount : 0;
                                  });
                                const lowestAmount = Math.min(...allAmounts);
                                const highestAmount = Math.max(...allAmounts);
                                const hasVariance = new Set(allAmounts).size > 1;
                                const isLowest = amount === lowestAmount && hasVariance;
                                const isHighest = amount === highestAmount && hasVariance && amount !== lowestAmount;

                                return (
                                  <TableCell key={`${rc.rate_card_id}-${rcIdx}`} className="text-center">
                                    {hasCharge ? (
                                      <div className={`${isLowest ? 'text-green-600 font-semibold' : isHighest ? 'text-red-600 font-semibold' : ''}`}>
                                        <span>{format(amount)}</span>
                                        {isLowest && <span className="ml-1">✓</span>}
                                        {isHighest && <span className="ml-1">✗</span>}
                                        {rc.currency && rc.currency !== comparisonCurrency && (
                                          <div className="text-xs font-normal text-muted-foreground">
                                            ({formatAmount(rc.currency, storedBaseAmount(charge!))})
                                          </div>
                                        )}
                                      </div>
                                    ) : (
                                      <div className={`inline-flex items-center gap-1 ${isLowest ? 'text-green-600 font-semibold' : 'text-muted-foreground'}`}>
                                        <span>{format(0)}</span>
                                        {isLowest && <span>✓</span>}
                                        <TooltipProvider>
                                          <Tooltip>
                                            <TooltipTrigger asChild>
                                              <Info className="h-3.5 w-3.5 text-amber-500 cursor-help" />
                                            </TooltipTrigger>
                                            <TooltipContent side="top">
                                              <p className="text-xs">Not listed in this rate card</p>
                                            </TooltipContent>
                                          </Tooltip>
                                        </TooltipProvider>
                                      </div>
                                    )}
                                  </TableCell>
                                );
                              })}
                            </TableRow>
                          );
                        })}
                        {/* Total Row */}
                        <TableRow className="border-t-2 font-semibold bg-muted/30">
                          <TableCell>Total</TableCell>
                          <TableCell />
                          {lane.rate_cards.map((rc, rcIdx) => {
                            const lowestTotal = Math.min(...lane.rate_cards.map(total));
                            const highestTotal = Math.max(...lane.rate_cards.map(total));
                            const rcTotal = total(rc);
                            const isLowest = rcTotal === lowestTotal;
                            const isHighest = rcTotal === highestTotal && lowestTotal !== highestTotal;

                            return (
                              <TableCell key={`${rc.rate_card_id}-${rcIdx}`} className="text-center">
                                <div className={`${isLowest ? 'text-green-600 font-bold' : isHighest ? 'text-red-600 font-bold' : ''}`}>
                                  {format(rcTotal)}
                                  {isLowest && <span className="ml-1">✓</span>}
                                  {isHighest && <span className="ml-1">✗</span>}
                                  {rc.currency && rc.currency !== comparisonCurrency && (
                                    <div className="text-xs font-normal text-muted-foreground">
                                      ({formatAmount(rc.currency, rc.charges_breakdown.reduce((sum, c) => sum + storedBaseAmount(c), 0))})
                                    </div>
                                  )}
                                </div>
                              </TableCell>
                            );
                          })}
                        </TableRow>
                      </TableBody>
                    </Table>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

// NEW: Simulation Control Panel Component
function SimulationControlPanel({
  volume,
  period,
  mode,
  onVolumeChange,
  onPeriodChange,
  onModeChange,
  comparisons
}: {
  volume: number;
  period: 'month' | 'quarter' | 'year';
  mode: 'per_period' | 'total';
  onVolumeChange: (volume: number) => void;
  onPeriodChange: (period: 'month' | 'quarter' | 'year') => void;
  onModeChange: (mode: 'per_period' | 'total') => void;
  comparisons: LaneComparison[];
}) {
  const [compareFrom, setCompareFrom] = useState<string>('');
  const [compareTo, setCompareTo] = useState<string>('');

  const { totalFor, format } = useComparisonCurrency();
  const total = (rc: LaneComparison['rate_cards'][0]) =>
    totalFor(rc.charges_breakdown, rc.currency);

  const periodMultiplier = {
    month: 1,
    quarter: 3,
    year: 12
  };

  const multiplier = mode === 'per_period'
    ? volume * periodMultiplier[period]
    : volume;

  // Get unique LSPs
  const allLsps = Array.from(new Map(
    comparisons.flatMap(lane => lane.rate_cards.map(rc => [rc.lsp_id, { id: rc.lsp_id, name: rc.lsp_name }]))
  ).values());

  // Per-LSP cost breakdown across all lanes
  const lspCosts = allLsps.map(lsp => {
    let totalCost = 0;
    let laneCount = 0;
    comparisons.forEach(lane => {
      const rc = lane.rate_cards.find(r => r.lsp_id === lsp.id);
      if (rc) {
        totalCost += total(rc) * multiplier;
        laneCount++;
      }
    });
    return { ...lsp, totalCost, laneCount };
  }).sort((a, b) => a.totalCost - b.totalCost);

  const lowestLsp = lspCosts[0];
  const highestLsp = lspCosts[lspCosts.length - 1];
  const totalSavings = lowestLsp && highestLsp ? highestLsp.totalCost - lowestLsp.totalCost : 0;

  // LSP vs LSP comparison
  const fromLsp = compareFrom ? lspCosts.find(l => l.id === compareFrom) : null;
  const toLsp = compareTo ? lspCosts.find(l => l.id === compareTo) : null;
  const comparisonDiff = fromLsp && toLsp ? fromLsp.totalCost - toLsp.totalCost : null;

  const getInputLabel = () => {
    if (mode === 'per_period') {
      return `Containers per ${period.charAt(0).toUpperCase() + period.slice(1)}`;
    }
    return `Total Containers for the ${period.charAt(0).toUpperCase() + period.slice(1)}`;
  };

  const getVolumeDescription = () => {
    if (mode === 'per_period') {
      return `${volume} containers every ${period}, totaling ${multiplier} over the ${period === 'month' ? 'month' : period}`;
    }
    return `${volume} containers spread over the entire ${period}`;
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calculator className="h-5 w-5" />
          Simulation Controls
        </CardTitle>
        <CardDescription>
          Adjust parameters to see cost projections and LSP comparisons
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {/* Input Mode Toggle */}
          <div className="flex items-center justify-center gap-2 p-3 bg-muted/20 rounded-lg">
            <Button
              variant={mode === 'per_period' ? 'default' : 'outline'}
              size="sm"
              onClick={() => onModeChange('per_period')}
            >
              Per Period
            </Button>
            <Button
              variant={mode === 'total' ? 'default' : 'outline'}
              size="sm"
              onClick={() => onModeChange('total')}
            >
              Total Volume
            </Button>
          </div>

          {/* Controls */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="volume">{getInputLabel()}</Label>
              <Input
                id="volume"
                type="number"
                min="1"
                max={mode === 'per_period' ? 100 : 1000}
                value={volume}
                onChange={(e) => onVolumeChange(Math.max(1, parseInt(e.target.value) || 1))}
                className="w-full"
                placeholder={mode === 'per_period' ? "e.g., 5" : "e.g., 60"}
              />
              <p className="text-xs text-muted-foreground">
                {getVolumeDescription()}
              </p>
            </div>
            <div className="space-y-2">
              <Label htmlFor="period">Time Period</Label>
              <Select value={period} onValueChange={onPeriodChange}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="month">Monthly</SelectItem>
                  <SelectItem value="quarter">Quarterly (3 months)</SelectItem>
                  <SelectItem value="year">Annual (12 months)</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Summary Stats */}
          <div className="grid grid-cols-3 gap-4 p-4 bg-muted/30 rounded-lg">
            <div className="text-center">
              <div className="text-2xl font-bold">{multiplier}</div>
              <div className="text-xs text-muted-foreground">Total Containers</div>
            </div>
            <div className="text-center">
              <div className="text-2xl font-bold text-green-600">{format(totalSavings)}</div>
              <div className="text-xs text-muted-foreground">Potential Savings</div>
            </div>
            <div className="text-center">
              <div className="text-lg font-semibold text-blue-600">
                {format(multiplier > 0 ? totalSavings / multiplier : 0)}
              </div>
              <div className="text-xs text-muted-foreground">Savings per Container</div>
            </div>
          </div>

          {/* LSP Ranking */}
          <Separator />
          <div className="space-y-2">
            <h4 className="text-sm font-medium">LSP Projected Cost Ranking</h4>
            <div className="space-y-2">
              {lspCosts.map((lsp, index) => {
                const isLowest = index === 0;
                const diff = lsp.totalCost - (lowestLsp?.totalCost || 0);
                const diffPercent = lowestLsp && lowestLsp.totalCost > 0
                  ? (diff / lowestLsp.totalCost) * 100
                  : 0;
                return (
                  <div
                    key={lsp.id}
                    className={`flex items-center justify-between p-2 rounded-md text-sm ${
                      isLowest ? 'bg-green-50 dark:bg-green-950/20 border border-green-200' : 'bg-muted/20'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs text-muted-foreground w-5">#{index + 1}</span>
                      <span className="font-medium">{lsp.name}</span>
                      {isLowest && (
                        <Badge variant="secondary" className="text-xs bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200">
                          Best
                        </Badge>
                      )}
                    </div>
                    <div className="flex items-center gap-3">
                      {!isLowest && (
                        <span className="text-xs text-red-500">+{format(diff)} (+{diffPercent.toFixed(1)}%)</span>
                      )}
                      <span className={`font-semibold ${isLowest ? 'text-green-600' : ''}`}>
                        {format(lsp.totalCost)}
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* LSP vs LSP Comparison */}
          {allLsps.length >= 2 && (
            <>
              <Separator />
              <div className="space-y-3">
                <h4 className="text-sm font-medium">Compare Two LSPs</h4>
                <div className="grid grid-cols-[1fr_auto_1fr] gap-2 items-end">
                  <div className="space-y-1">
                    <Label className="text-xs">From</Label>
                    <Select value={compareFrom} onValueChange={setCompareFrom}>
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Select LSP" />
                      </SelectTrigger>
                      <SelectContent>
                        {allLsps.map(lsp => (
                          <SelectItem key={lsp.id} value={lsp.id}>{lsp.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="flex items-center pb-1">
                    <ArrowUpDown className="h-4 w-4 text-muted-foreground" />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs">To</Label>
                    <Select value={compareTo} onValueChange={setCompareTo}>
                      <SelectTrigger className="h-9">
                        <SelectValue placeholder="Select LSP" />
                      </SelectTrigger>
                      <SelectContent>
                        {allLsps.map(lsp => (
                          <SelectItem key={lsp.id} value={lsp.id}>{lsp.name}</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>
                {fromLsp && toLsp && comparisonDiff !== null && (
                  <div className={`p-3 rounded-lg border text-sm ${
                    comparisonDiff > 0
                      ? 'bg-red-50 border-red-200 dark:bg-red-950/20'
                      : comparisonDiff < 0
                      ? 'bg-green-50 border-green-200 dark:bg-green-950/20'
                      : 'bg-muted/30'
                  }`}>
                    <div className="flex items-center justify-between">
                      <span>{fromLsp.name} vs {toLsp.name}</span>
                      <span className={`font-semibold ${
                        comparisonDiff > 0 ? 'text-red-600' : comparisonDiff < 0 ? 'text-green-600' : ''
                      }`}>
                        {comparisonDiff > 0 ? '+' : ''}{format(comparisonDiff)}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-1">
                      {comparisonDiff > 0
                        ? `${fromLsp.name} costs ${format(Math.abs(comparisonDiff))} more than ${toLsp.name}`
                        : comparisonDiff < 0
                        ? `${fromLsp.name} saves ${format(Math.abs(comparisonDiff))} vs ${toLsp.name}`
                        : 'Both LSPs have equal projected costs'}
                    </p>
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

// NEW: Cost Scaling Chart Component
function CostScalingChart({ 
  comparisons, 
  volume, 
  period 
}: { 
  comparisons: LaneComparison[];
  volume: number;
  period: 'month' | 'quarter' | 'year';
}) {
  const periodMultiplier = {
    month: 1,
    quarter: 3,
    year: 12
  };

  // Generate data points for volume scaling
  const volumeRange = Array.from({ length: 10 }, (_, i) => (i + 1) * 5);
  
  const costProjectionData = volumeRange.map(vol => {
    const projectionMultiplier = vol * periodMultiplier[period];
    const dataPoint: any = { volume: vol };
    
    comparisons.forEach(lane => {
      lane.rate_cards.forEach(rc => {
        const laneKey = `${lane.origin_location_code || 'N/A'} → ${lane.delivery_location_code || 'N/A'}`;
        const key = `${rc.lsp_name}`;
        dataPoint[key] = rc.total_charge * projectionMultiplier;
      });
    });
    
    return dataPoint;
  });

  const lspColors = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#06b6d4'];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Cost Scaling Analysis</CardTitle>
        <CardDescription>
          How costs change with volume ({period}ly projection)
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart
              data={costProjectionData}
              margin={{ top: 20, right: 30, left: 20, bottom: 40 }}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis 
                dataKey="volume" 
                label={{ value: 'Containers/Month', position: 'insideBottom', offset: -20 }}
              />
              <YAxis 
                tickFormatter={(value) => `$${(value / 1000).toFixed(0)}K`}
              />
              <RechartsTooltip
                formatter={(value: number, name: string) => [
                  `$${value.toLocaleString()}`,
                  name
                ]}
                labelFormatter={(label) => `${label} containers/month`}
              />
              <Legend />
              {Array.from(new Set(comparisons.flatMap(lane => 
                lane.rate_cards.map(rc => rc.lsp_name)
              ))).map((lspName, index) => (
                <Line
                  key={lspName}
                  type="monotone"
                  dataKey={lspName}
                  stroke={lspColors[index % lspColors.length]}
                  strokeWidth={3}
                  dot={{ fill: lspColors[index % lspColors.length], strokeWidth: 2, r: 4 }}
                />
              ))}
            </LineChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

// NEW: Savings Potential Chart Component  
function SavingsPotentialChart({ 
  comparisons, 
  volume, 
  period 
}: { 
  comparisons: LaneComparison[];
  volume: number;
  period: 'month' | 'quarter' | 'year';
}) {
  const periodMultiplier = {
    month: 1,
    quarter: 3,
    year: 12
  };

  const multiplier = volume * periodMultiplier[period];

  const savingsData = comparisons.map(lane => {
    const origin = lane.origin_location_code || 'N/A';
    const destination = lane.delivery_location_code || 'N/A';
    const containerInfo = [lane.rate_cards[0]?.container_type, lane.rate_cards[0]?.container_size].filter(Boolean).join(' ');
    const laneKey = `${origin} → ${destination}${containerInfo ? ` (${containerInfo})` : ''}`;
    
    const projections = lane.rate_cards.map(rc => ({
      ...rc,
      projected_cost: rc.total_charge * multiplier
    })).sort((a, b) => a.projected_cost - b.projected_cost);

    const lowestCost = projections[0]?.projected_cost || 0;
    const highestCost = projections[projections.length - 1]?.projected_cost || 0;
    const savings = highestCost - lowestCost;

    return {
      lane: laneKey,
      potential_savings: savings,
      best_option: projections[0]?.lsp_name || '',
      savings_percent: lowestCost > 0 ? ((savings / lowestCost) * 100) : 0
    };
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Savings Potential</CardTitle>
        <CardDescription>
          Potential savings by choosing best LSP ({period}ly)
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="h-80 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={savingsData}
              margin={{ top: 20, right: 30, left: 20, bottom: 60 }}
            >
              <CartesianGrid strokeDasharray="3 3" />
              <XAxis 
                dataKey="lane" 
                angle={-45}
                textAnchor="end"
                height={80}
                fontSize={11}
              />
              <YAxis 
                tickFormatter={(value) => `$${value.toLocaleString()}`}
              />
              <RechartsTooltip
                formatter={(value: number) => [`$${value.toLocaleString()}`, 'Potential Savings']}
                labelFormatter={(label) => `Lane: ${label}`}
              />
              <Area
                type="monotone"
                dataKey="potential_savings"
                stroke="#10b981"
                fill="#10b981"
                fillOpacity={0.3}
                strokeWidth={2}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  );
}

// NEW: Detailed Cost Projections Component
function DetailedCostProjections({ 
  comparisons, 
  volume, 
  period 
}: { 
  comparisons: LaneComparison[];
  volume: number;
  period: 'month' | 'quarter' | 'year';
}) {
  const periodMultiplier = {
    month: 1,
    quarter: 3,
    year: 12
  };

  const multiplier = volume * periodMultiplier[period];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Detailed Cost Projections</CardTitle>
        <CardDescription>
          Projected costs for {volume} containers per month ({period}ly view)
        </CardDescription>
      </CardHeader>
      <CardContent>
        <div className="space-y-6">
          {comparisons.map((lane, laneIndex) => {
            const origin = lane.origin_location_code || 'N/A';
            const destination = lane.delivery_location_code || 'N/A';
            const containerInfo = [lane.rate_cards[0]?.container_type, lane.rate_cards[0]?.container_size].filter(Boolean).join(' ');

            const projections = lane.rate_cards.map(rc => ({
              ...rc,
              projected_cost: rc.total_charge * multiplier,
              cost_per_container: rc.total_charge
            })).sort((a, b) => a.projected_cost - b.projected_cost);

            const lowestCost = projections[0]?.projected_cost || 0;
            const highestCost = projections[projections.length - 1]?.projected_cost || 0;
            const totalSavings = highestCost - lowestCost;
            const savingsPercent = lowestCost > 0 ? ((totalSavings / lowestCost) * 100) : 0;

            return (
              <div key={laneIndex} className="border rounded-lg p-4">
                <div className="flex items-center justify-between mb-4">
                  <div className="flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-muted-foreground" />
                    <h4 className="font-medium">{origin} → {destination}</h4>
                    {containerInfo && (
                      <Badge variant="outline" className="text-xs font-normal">{containerInfo}</Badge>
                    )}
                  </div>
                  {totalSavings > 0 && (
                    <div className="text-right">
                      <div className="text-sm text-green-600 font-semibold">
                        Save ${totalSavings.toLocaleString()} ({savingsPercent.toFixed(1)}%)
                      </div>
                      <div className="text-xs text-muted-foreground">
                        per {period}
                      </div>
                    </div>
                  )}
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {projections.map((projection, index) => (
                    <div
                      key={projection.rate_card_id}
                      className={`border rounded-lg p-4 ${
                        index === 0 ? 'border-green-500 bg-green-50 dark:bg-green-950/20' : ''
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <div className="font-medium text-sm">{projection.lsp_name}</div>
                        {index === 0 && (
                          <Badge variant="secondary" className="text-xs bg-green-100 text-green-800">
                            <Zap className="h-3 w-3 mr-1" />
                            Best
                          </Badge>
                        )}
                      </div>
                      
                      <div className="space-y-1">
                        <div className="text-xl font-bold">
                          ${projection.projected_cost.toLocaleString()}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          ${projection.cost_per_container.toLocaleString()} per container
                        </div>
                        <div className="text-xs text-muted-foreground">
                          for {multiplier} containers
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
} 