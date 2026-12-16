'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  MapPin,
  Package,
  Truck,
  DollarSign,
  TrendingDown,
  TrendingUp,
  Minus,
  Check,
  X,
  Building2,
  ArrowDown,
  ArrowUp,
  ArrowRightLeft,
  Info,
} from 'lucide-react';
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
  Tooltip,
  XAxis,
  YAxis
} from 'recharts';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@kit/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { ScrollArea, ScrollBar } from '@kit/ui/scroll-area';
import { Spinner } from '@kit/ui/spinner';
import { cn } from '@kit/ui/cn';
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@kit/ui/chart';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { getComparableRateCards, type LaneComparison } from '../_lib/server/rate-card-comparison';

interface RateComparisonViewProps {
  selectedRateCardIds: string[];
  accountId: string;
}

export function RateComparisonView({
  selectedRateCardIds,
  accountId
}: RateComparisonViewProps) {
  const [loading, setLoading] = useState(true);
  const [comparisons, setComparisons] = useState<LaneComparison[]>([]);
  const [error, setError] = useState<string | null>(null);

  // Determine common base currency from comparisons
  const baseCurrency = useMemo(() => {
    if (comparisons.length === 0) return 'USD';
    return comparisons[0]?.base_currency || comparisons[0]?.rate_cards[0]?.currency || 'USD';
  }, [comparisons]);

  useEffect(() => {
    loadComparisons();
  }, [selectedRateCardIds]);

  const loadComparisons = async () => {
    try {
      setLoading(true);
      setError(null);

      const result = await getComparableRateCards(accountId, selectedRateCardIds);
      setComparisons(result.lanes);

      if (result.lanes.length === 0) {
        setError('No comparable lanes found between the selected rate cards');
      }
    } catch (err) {
      console.error('Error loading comparisons:', err);
      setError('Failed to load rate comparisons');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-muted-foreground">{error}</p>
      </div>
    );
  }

  if (comparisons.length === 0) {
    return (
      <div className="text-center py-8">
        <p className="text-sm text-muted-foreground">
          No comparable lanes found between the selected rate cards
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Base currency conversion note */}
      <Alert className="border-blue-200 bg-blue-50/50 dark:border-blue-800 dark:bg-blue-950/20">
        <ArrowRightLeft className="h-4 w-4 text-blue-600" />
        <AlertDescription className="text-sm text-blue-700 dark:text-blue-300">
          All amounts converted to {baseCurrency} for comparison. Totals use
          base currency amounts where available, with charge amounts as fallback
          for older rate cards.
        </AlertDescription>
      </Alert>

      <Tabs defaultValue="by-lane" className="space-y-4">
        <TabsList>
          <TabsTrigger value="by-lane">Compare by Lane</TabsTrigger>
          <TabsTrigger value="visualizations">Visual Analysis</TabsTrigger>
          <TabsTrigger value="summary">Summary</TabsTrigger>
        </TabsList>

        <TabsContent value="by-lane" className="space-y-4">
          <ScrollArea className="w-full">
            {comparisons.map((lane, index) => (
              <LaneComparisonCard
                key={index}
                lane={lane}
                baseCurrency={baseCurrency}
              />
            ))}
          </ScrollArea>
        </TabsContent>

        <TabsContent value="visualizations" className="space-y-4">
          <ComparisonVisualizations
            comparisons={comparisons}
            baseCurrency={baseCurrency}
          />
        </TabsContent>

        <TabsContent value="summary">
          <ComparisonSummary
            comparisons={comparisons}
            baseCurrency={baseCurrency}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function LaneComparisonCard({
  lane,
  baseCurrency,
}: {
  lane: LaneComparison;
  baseCurrency: string;
}) {
  const lowestPrice = Math.min(...lane.rate_cards.map(rc => rc.total_charge));
  const highestPrice = Math.max(...lane.rate_cards.map(rc => rc.total_charge));
  const priceRange = highestPrice - lowestPrice;
  const priceRangePercent = lowestPrice > 0 ? (priceRange / lowestPrice) * 100 : 0;

  // Format amount using the base currency
  const formatAmount = (amount: number) => {
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: baseCurrency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(amount);
    } catch {
      return `${baseCurrency} ${amount.toLocaleString()}`;
    }
  };

  // Prepare data for mini chart
  const chartData = lane.rate_cards.map(rc => ({
    name: rc.lsp_name,
    price: rc.total_charge,
    isLowest: rc.total_charge === lowestPrice,
  }));

  const chartConfig = {
    price: {
      label: 'Price',
      color: 'hsl(var(--chart-1))',
    },
  } satisfies ChartConfig;

  return (
    <Card className="mb-4">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MapPin className="h-4 w-4" />
            <CardTitle className="text-lg">
              {lane.origin_location_code} → {lane.delivery_location_code}
              {lane.rate_cards[0]?.container_size && (
                <Badge variant="outline" className="ml-2 text-xs font-normal">
                  {lane.rate_cards[0].container_type && `${lane.rate_cards[0].container_type} `}
                  {lane.rate_cards[0].container_size}
                </Badge>
              )}
            </CardTitle>
          </div>
          <Badge variant={priceRangePercent > 20 ? "destructive" : "secondary"}>
            {priceRangePercent.toFixed(0)}% price variance
          </Badge>
        </div>
        <CardDescription className="flex items-center gap-4 mt-2 flex-wrap">
          {(lane.rate_cards[0]?.container_type || lane.container_type_id) && (
            <span className="flex items-center gap-1">
              <Package className="h-3 w-3" />
              {lane.rate_cards[0]?.container_type || 'Container'}
              {lane.rate_cards[0]?.container_size && (
                <span className="font-medium"> / {lane.rate_cards[0].container_size}</span>
              )}
            </span>
          )}
          {(lane.rate_cards[0]?.transport_mode || lane.transport_mode_id) && (
            <span className="flex items-center gap-1">
              <Truck className="h-3 w-3" />
              {lane.rate_cards[0]?.transport_mode || 'Transport'}
            </span>
          )}
          {lane.rate_cards[0]?.service_type && (
            <span className="flex items-center gap-1">
              <ArrowRightLeft className="h-3 w-3" />
              {lane.rate_cards[0].service_type}
            </span>
          )}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {/* Mini Bar Chart */}
        <div className="mb-4">
          <ChartContainer className="h-32 w-full" config={chartConfig}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: 10, bottom: 10 }}>
                <Bar dataKey="price" radius={[4, 4, 0, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={entry.isLowest ? '#10b981' : '#94a3b8'}
                    />
                  ))}
                </Bar>
                <Tooltip
                  formatter={(value: any) => formatAmount(value)}
                  contentStyle={{
                    backgroundColor: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px',
                    fontSize: '12px',
                  }}
                />
              </BarChart>
            </ResponsiveContainer>
          </ChartContainer>
        </div>

        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>LSP</TableHead>
              <TableHead>Total Price ({baseCurrency})</TableHead>
              <TableHead>Comparison</TableHead>
              <TableHead>Charges</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {lane.rate_cards.map((rc, index) => {
              const isLowest = rc.total_charge === lowestPrice;
              const priceDiff = rc.total_charge - lowestPrice;
              const priceDiffPercent = lowestPrice > 0 ? (priceDiff / lowestPrice) * 100 : 0;

              return (
                <TableRow key={rc.rate_card_id}>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      {rc.lsp_logo ? (
                        <img
                          src={rc.lsp_logo}
                          alt={rc.lsp_name}
                          className="h-6 w-6 rounded-full object-cover"
                        />
                      ) : (
                        <Building2 className="h-4 w-4 text-muted-foreground" />
                      )}
                      <div>
                        <div className="font-medium">{rc.lsp_name}</div>
                        <div className="text-xs text-muted-foreground">
                          {rc.rate_card_name}
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <div className={cn(
                      "font-medium",
                      isLowest && "text-green-600"
                    )}>
                      {formatAmount(rc.total_charge)}
                    </div>
                  </TableCell>
                  <TableCell>
                    {isLowest ? (
                      <Badge variant="default" className="bg-green-600">
                        <Check className="mr-1 h-3 w-3" />
                        Lowest
                      </Badge>
                    ) : (
                      <div className="flex items-center gap-2">
                        <TrendingUp className="h-4 w-4 text-red-500" />
                        <span className="text-sm">
                          +{priceDiffPercent.toFixed(0)}%
                        </span>
                      </div>
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="text-sm">
                      {rc.charges_breakdown.length} charges
                    </div>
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

function ComparisonVisualizations({
  comparisons,
  baseCurrency,
}: {
  comparisons: LaneComparison[];
  baseCurrency: string;
}) {
  // Format amount using the base currency
  const formatAmount = (value: any) => {
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: baseCurrency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(value);
    } catch {
      return `${baseCurrency} ${Number(value).toLocaleString()}`;
    }
  };

  // Prepare data for charts
  const priceComparisonData = useMemo(() => {
    // Get all unique LSPs
    const lspSet = new Set<string>();
    comparisons.forEach(lane => {
      lane.rate_cards.forEach(rc => lspSet.add(rc.lsp_name));
    });
    const lsps = Array.from(lspSet);

    // Calculate average price per LSP across all lanes (using base_currency_amount totals)
    return lsps.map(lsp => {
      const prices = comparisons.flatMap(lane =>
        lane.rate_cards
          .filter(rc => rc.lsp_name === lsp)
          .map(rc => rc.total_charge)
      );
      const avgPrice = prices.reduce((a, b) => a + b, 0) / prices.length;

      return {
        name: lsp,
        avgPrice: Math.round(avgPrice),
        laneCount: prices.length,
      };
    }).sort((a, b) => a.avgPrice - b.avgPrice);
  }, [comparisons]);

  // Prepare lane-wise comparison data
  const laneWiseData = useMemo(() => {
    return comparisons.slice(0, 10).map(lane => {
      const origin = lane.origin_location_code;
      const dest = lane.delivery_location_code;
      const size = lane.rate_cards[0]?.container_size;
      const laneLabel = size ? `${origin} → ${dest} (${size})` : `${origin} → ${dest}`;

      const data: any = { lane: laneLabel };
      lane.rate_cards.forEach(rc => {
        data[rc.lsp_name] = rc.total_charge;
      });

      return data;
    });
  }, [comparisons]);

  // Prepare savings distribution data
  const savingsData = useMemo(() => {
    const savingsRanges = [
      { range: '0-5%', count: 0, color: '#10b981' },
      { range: '5-10%', count: 0, color: '#3b82f6' },
      { range: '10-20%', count: 0, color: '#f59e0b' },
      { range: '20%+', count: 0, color: '#ef4444' },
    ];

    comparisons.forEach(lane => {
      const prices = lane.rate_cards.map(rc => rc.total_charge);
      const lowest = Math.min(...prices);
      const highest = Math.max(...prices);
      const savingsPercent = lowest > 0 ? ((highest - lowest) / lowest) * 100 : 0;

      if (savingsPercent <= 5) savingsRanges[0]!.count++;
      else if (savingsPercent <= 10) savingsRanges[1]!.count++;
      else if (savingsPercent <= 20) savingsRanges[2]!.count++;
      else savingsRanges[3]!.count++;
    });

    return savingsRanges;
  }, [comparisons]);

  // Chart configurations
  const chartConfig = {
    avgPrice: {
      label: 'Average Price',
      color: 'hsl(var(--chart-1))',
    },
  } satisfies ChartConfig;

  // Custom colors for each LSP
  const lspColors = [
    '#8b5cf6', // violet
    '#3b82f6', // blue
    '#10b981', // emerald
    '#f59e0b', // amber
    '#ef4444', // red
  ];

  return (
    <div className="space-y-6">
      {/* Average Price by LSP */}
      <Card>
        <CardHeader>
          <CardTitle>Average Price by LSP ({baseCurrency})</CardTitle>
          <CardDescription>
            Comparing average rates across all lanes (base currency amounts)
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer className="h-80 w-full" config={chartConfig}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={priceComparisonData} margin={{ top: 20, right: 30, left: 40, bottom: 5 }}>
                <defs>
                  <linearGradient id="colorGradient" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.8}/>
                    <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.8}/>
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis
                  dataKey="name"
                  tick={{ fontSize: 12 }}
                  angle={-45}
                  textAnchor="end"
                  height={80}
                />
                <YAxis
                  tick={{ fontSize: 12 }}
                  tickFormatter={(value) => formatAmount(value)}
                />
                <Tooltip
                  formatter={(value: any) => formatAmount(value)}
                  contentStyle={{
                    backgroundColor: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px',
                  }}
                />
                <Bar dataKey="avgPrice" fill="url(#colorGradient)" radius={[8, 8, 0, 0]}>
                  {priceComparisonData.map((entry, index) => (
                    <Cell key={`cell-${index}`} fill={lspColors[index % lspColors.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </ChartContainer>
        </CardContent>
        <CardFooter>
          <div className="flex w-full items-start gap-2 text-sm">
            <div className="grid gap-2">
              <div className="flex items-center gap-2 leading-none font-medium">
                Best value: {priceComparisonData[0]?.name || 'N/A'}
              </div>
              <div className="text-muted-foreground flex items-center gap-2 leading-none">
                Average savings potential: {Math.round(
                  (((priceComparisonData[priceComparisonData.length - 1]?.avgPrice ?? 0) - (priceComparisonData[0]?.avgPrice ?? 0)) /
                  (priceComparisonData[0]?.avgPrice || 1)) * 100
                )}%
              </div>
            </div>
          </div>
        </CardFooter>
      </Card>

      {/* Lane-wise Price Comparison */}
      <Card>
        <CardHeader>
          <CardTitle>Lane-wise Price Comparison ({baseCurrency})</CardTitle>
          <CardDescription>
            Top 10 lanes with price variations across LSPs
          </CardDescription>
        </CardHeader>
        <CardContent>
          <ChartContainer className="h-96 w-full" config={chartConfig}>
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={laneWiseData}
                margin={{ top: 20, right: 30, left: 80, bottom: 80 }}
                layout="horizontal"
              >
                <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                <XAxis
                  dataKey="lane"
                  tick={{ fontSize: 10 }}
                  angle={-45}
                  textAnchor="end"
                  height={100}
                />
                <YAxis
                  tick={{ fontSize: 12 }}
                  tickFormatter={(value) => formatAmount(value)}
                />
                <Tooltip
                  formatter={(value: any) => formatAmount(value)}
                  contentStyle={{
                    backgroundColor: 'hsl(var(--background))',
                    border: '1px solid hsl(var(--border))',
                    borderRadius: '6px',
                  }}
                />
                <Legend
                  wrapperStyle={{ fontSize: '12px' }}
                  iconType="rect"
                />
                {priceComparisonData.map((lsp, index) => (
                  <Bar
                    key={lsp.name}
                    dataKey={lsp.name}
                    fill={lspColors[index % lspColors.length]}
                    radius={[4, 4, 0, 0]}
                  />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </ChartContainer>
        </CardContent>
      </Card>

      {/* Savings Distribution */}
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Savings Potential Distribution</CardTitle>
            <CardDescription>
              Lane distribution by price variance percentage
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer className="h-64 w-full" config={chartConfig}>
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={savingsData}
                    cx="50%"
                    cy="50%"
                    outerRadius={80}
                    fill="#8884d8"
                    dataKey="count"
                  >
                    {savingsData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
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

        {/* Performance Metrics */}
        <Card>
          <CardHeader>
            <CardTitle>LSP Performance Metrics</CardTitle>
            <CardDescription>
              Key performance indicators
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {priceComparisonData.slice(0, 3).map((lsp, index) => {
                const isLowest = index === 0;
                const trend = isLowest ? 'up' : 'down';
                const trendColor = isLowest ? 'text-green-500' : 'text-orange-500';

                return (
                  <div key={lsp.name} className="flex items-center justify-between p-3 rounded-lg bg-muted/50">
                    <div className="flex items-center gap-3">
                      <div
                        className="w-12 h-12 rounded-full flex items-center justify-center font-bold text-white"
                        style={{ backgroundColor: lspColors[index] }}
                      >
                        #{index + 1}
                      </div>
                      <div>
                        <div className="font-semibold">{lsp.name}</div>
                        <div className="text-sm text-muted-foreground">
                          {lsp.laneCount} lanes covered
                        </div>
                      </div>
                    </div>
                    <div className="text-right">
                      <div className="font-bold text-lg">
                        {formatAmount(lsp.avgPrice)}
                      </div>
                      <div className={cn("flex items-center gap-1 text-sm", trendColor)}>
                        {trend === 'up' ? <TrendingDown className="h-3 w-3" /> : <TrendingUp className="h-3 w-3" />}
                        {index === 0 ? 'Lowest' : `+${Math.round(((lsp.avgPrice - priceComparisonData[0]!.avgPrice) / priceComparisonData[0]!.avgPrice) * 100)}%`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

function ComparisonSummary({
  comparisons,
  baseCurrency,
}: {
  comparisons: LaneComparison[];
  baseCurrency: string;
}) {
  // Format amount using the base currency
  const formatAmount = (value: number) => {
    try {
      return new Intl.NumberFormat('en-US', {
        style: 'currency',
        currency: baseCurrency,
        minimumFractionDigits: 0,
        maximumFractionDigits: 0,
      }).format(value);
    } catch {
      return `${baseCurrency} ${value.toLocaleString()}`;
    }
  };

  // Calculate savings potential using base currency amounts
  const totalSavings = comparisons.reduce((sum, lane) => {
    const prices = lane.rate_cards.map(rc => rc.total_charge);
    const lowest = Math.min(...prices);
    const highest = Math.max(...prices);
    return sum + (highest - lowest);
  }, 0);

  // Find best LSP by lane count
  const lspWins = new Map<string, number>();
  comparisons.forEach(lane => {
    const lowestPrice = Math.min(...lane.rate_cards.map(rc => rc.total_charge));
    lane.rate_cards.forEach(rc => {
      if (rc.total_charge === lowestPrice) {
        lspWins.set(rc.lsp_name, (lspWins.get(rc.lsp_name) || 0) + 1);
      }
    });
  });

  const sortedLSPs = Array.from(lspWins.entries())
    .sort((a, b) => b[1] - a[1]);

  // Prepare data for performance chart
  const performanceData = sortedLSPs.map(([lsp, count]) => ({
    name: lsp,
    wins: count,
    percentage: Math.round((count / comparisons.length) * 100),
  }));

  const chartConfig = {
    wins: {
      label: 'Best Rate Count',
      color: 'hsl(var(--chart-1))',
    },
  } satisfies ChartConfig;

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-2 border-blue-100 bg-gradient-to-br from-blue-50 to-transparent dark:from-blue-950/20">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Lanes Compared
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-blue-100 dark:bg-blue-900/50 flex items-center justify-center">
              <MapPin className="h-4 w-4 text-blue-600 dark:text-blue-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{comparisons.length}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Origin-destination pairs
            </p>
            <div className="mt-3 flex items-center text-xs">
              <TrendingUp className="h-3 w-3 text-blue-600 mr-1" />
              <span className="text-blue-600 font-medium">Comprehensive coverage</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-2 border-green-100 bg-gradient-to-br from-green-50 to-transparent dark:from-green-950/20">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Potential Savings ({baseCurrency})
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-green-100 dark:bg-green-900/50 flex items-center justify-center">
              <DollarSign className="h-4 w-4 text-green-600 dark:text-green-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {formatAmount(totalSavings)}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              By choosing lowest rates
            </p>
            <div className="mt-3 flex items-center text-xs">
              <ArrowDown className="h-3 w-3 text-green-600 mr-1" />
              <span className="text-green-600 font-medium">Cost optimization potential</span>
            </div>
          </CardContent>
        </Card>

        <Card className="border-2 border-purple-100 bg-gradient-to-br from-purple-50 to-transparent dark:from-purple-950/20">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Best Overall LSP
            </CardTitle>
            <div className="h-8 w-8 rounded-lg bg-purple-100 dark:bg-purple-900/50 flex items-center justify-center">
              <Building2 className="h-4 w-4 text-purple-600 dark:text-purple-400" />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-600">
              {sortedLSPs[0]?.[0] || 'N/A'}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Lowest on {sortedLSPs[0]?.[1] || 0} lanes
            </p>
            <div className="mt-3 flex items-center text-xs">
              <Check className="h-3 w-3 text-purple-600 mr-1" />
              <span className="text-purple-600 font-medium">
                {sortedLSPs[0] ? Math.round((sortedLSPs[0][1] / comparisons.length) * 100) : 0}% win rate
              </span>
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>LSP Performance</CardTitle>
          <CardDescription>
            Number of lanes where each LSP offers the best rate
          </CardDescription>
        </CardHeader>
        <CardContent>
          {/* Performance Chart */}
          <div className="mb-6">
            <ChartContainer className="h-48 w-full" config={chartConfig}>
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={performanceData}
                  layout="horizontal"
                  margin={{ top: 5, right: 30, left: 80, bottom: 5 }}
                >
                  <CartesianGrid strokeDasharray="3 3" className="stroke-muted" />
                  <XAxis type="number" tick={{ fontSize: 12 }} />
                  <YAxis dataKey="name" type="category" tick={{ fontSize: 12 }} width={75} />
                  <Tooltip
                    formatter={(value: any) => `${value} lanes`}
                    contentStyle={{
                      backgroundColor: 'hsl(var(--background))',
                      border: '1px solid hsl(var(--border))',
                      borderRadius: '6px',
                    }}
                  />
                  <Bar dataKey="wins" radius={[0, 4, 4, 0]}>
                    {performanceData.map((entry, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={index === 0 ? '#10b981' : index === 1 ? '#3b82f6' : '#94a3b8'}
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartContainer>
          </div>

          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>LSP</TableHead>
                <TableHead>Best Rate Count</TableHead>
                <TableHead>Percentage</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {sortedLSPs.map(([lsp, count]) => (
                <TableRow key={lsp}>
                  <TableCell className="font-medium">{lsp}</TableCell>
                  <TableCell>{count} lanes</TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2">
                      <div className="flex-1 bg-muted rounded-full h-2">
                        <div
                          className="bg-primary h-2 rounded-full"
                          style={{ width: `${(count / comparisons.length) * 100}%` }}
                        />
                      </div>
                      <span className="text-sm">
                        {((count / comparisons.length) * 100).toFixed(0)}%
                      </span>
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
    </div>
  );
}
