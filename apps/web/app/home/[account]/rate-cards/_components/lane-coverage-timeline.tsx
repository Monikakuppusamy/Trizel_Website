'use client';

import { useState, useEffect } from 'react';
import { format, differenceInDays, addMonths, startOfMonth, endOfMonth } from 'date-fns';
import { Calendar, Package, AlertCircle } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Skeleton } from '@kit/ui/skeleton';
import { Alert, AlertDescription } from '@kit/ui/alert';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { cn } from '@kit/ui/cn';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';

interface LaneCoverage {
  vendor_name: string;
  vendor_account_id: string;
  rate_card_name: string;
  lane_pair_id: string;
  valid_from: string;
  valid_to: string;
  service_scope: string;
  is_active: boolean;
}

interface LaneCoverageTimelineProps {
  shipperAccountId: string;
  routeFilter?: {
    polCode?: string;
    podCode?: string;
    originCode?: string;
    deliveryCode?: string;
  };
}

export function LaneCoverageTimeline({ 
  shipperAccountId, 
  routeFilter 
}: LaneCoverageTimelineProps) {
  const [coverage, setCoverage] = useState<LaneCoverage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [timeRange, setTimeRange] = useState('6months');

  // Calculate date range based on selection
  const getDateRange = () => {
    const today = new Date();
    const startDate = new Date();
    let endDate = new Date();

    switch (timeRange) {
      case '3months':
        endDate = addMonths(today, 3);
        break;
      case '6months':
        endDate = addMonths(today, 6);
        break;
      case '1year':
        endDate = addMonths(today, 12);
        break;
      default:
        endDate = addMonths(today, 6);
    }

    return { startDate, endDate };
  };

  useEffect(() => {
    fetchCoverageData();
  }, [shipperAccountId, routeFilter, timeRange]);

  const fetchCoverageData = async () => {
    try {
      setLoading(true);
      setError(null);

      const { startDate, endDate } = getDateRange();
      
      const params = new URLSearchParams({
        shipper_account_id: shipperAccountId,
        start_date: format(startDate, 'yyyy-MM-dd'),
        end_date: format(endDate, 'yyyy-MM-dd'),
        ...(routeFilter?.polCode && { pol_code: routeFilter.polCode }),
        ...(routeFilter?.podCode && { pod_code: routeFilter.podCode }),
        ...(routeFilter?.originCode && { origin_code: routeFilter.originCode }),
        ...(routeFilter?.deliveryCode && { delivery_code: routeFilter.deliveryCode }),
      });

      const response = await fetch(`/api/rate-cards/coverage-timeline?${params}`);
      
      if (!response.ok) {
        throw new Error('Failed to fetch coverage data');
      }

      const data = await response.json();
      setCoverage(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'An error occurred');
    } finally {
      setLoading(false);
    }
  };

  // Group coverage by vendor
  const groupedCoverage = coverage.reduce((acc, item) => {
    if (!acc[item.vendor_name]) {
      acc[item.vendor_name] = [];
    }
    acc[item.vendor_name]!.push(item);
    return acc;
  }, {} as Record<string, LaneCoverage[]>);

  // Find gaps in coverage
  const findCoverageGaps = () => {
    if (coverage.length === 0) return [];

    const gaps: { start: Date; end: Date }[] = [];
    const sortedCoverage = [...coverage].sort((a, b) => 
      new Date(a.valid_from).getTime() - new Date(b.valid_from).getTime()
    );

    for (let i = 0; i < sortedCoverage.length - 1; i++) {
      const currentEnd = new Date(sortedCoverage[i]?.valid_to || Date.now());
      const nextStart = new Date(sortedCoverage[i + 1]?.valid_from || Date.now());
      
      if (currentEnd < nextStart) {
        gaps.push({ start: currentEnd, end: nextStart });
      }
    }

    return gaps;
  };

  const gaps = findCoverageGaps();
  const { startDate, endDate } = getDateRange();
  const totalDays = differenceInDays(endDate, startDate);

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Lane Coverage Timeline</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
        </CardContent>
      </Card>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive">
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>{error}</AlertDescription>
      </Alert>
    );
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Lane Coverage Timeline
          </CardTitle>
          <Select value={timeRange} onValueChange={setTimeRange}>
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="3months">3 Months</SelectItem>
              <SelectItem value="6months">6 Months</SelectItem>
              <SelectItem value="1year">1 Year</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </CardHeader>
      <CardContent>
        {coverage.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            <Package className="h-12 w-12 mx-auto mb-4 opacity-50" />
            <p>No rate cards found for the selected route and time period</p>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Timeline header with months */}
            <div className="relative h-8 mb-4">
              <div className="absolute inset-0 flex">
                {Array.from({ length: parseInt(timeRange.replace(/\D/g, '')) }, (_, i) => {
                  const monthDate = addMonths(startDate, i);
                  return (
                    <div 
                      key={i} 
                      className="flex-1 text-center text-xs text-muted-foreground border-r last:border-r-0"
                    >
                      {format(monthDate, 'MMM yyyy')}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Coverage bars by vendor */}
            {Object.entries(groupedCoverage).map(([vendorName, vendorCoverage]) => (
              <div key={vendorName} className="space-y-2">
                <div className="flex items-center gap-2">
                  <h4 className="font-medium">{vendorName}</h4>
                  <Badge variant="secondary" className="text-xs">
                    {vendorCoverage.length} lane{vendorCoverage.length > 1 ? 's' : ''}
                  </Badge>
                </div>
                
                <div className="relative h-12 bg-muted rounded-md overflow-hidden">
                  {vendorCoverage.map((item, idx) => {
                    const startDays = differenceInDays(new Date(item.valid_from), startDate);
                    const endDays = differenceInDays(new Date(item.valid_to), startDate);
                    const left = (startDays / totalDays) * 100;
                    const width = ((endDays - startDays) / totalDays) * 100;

                    return (
                      <TooltipProvider key={item.lane_pair_id}>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div
                              className={cn(
                                "absolute h-full flex items-center justify-center text-xs font-medium cursor-pointer transition-opacity hover:opacity-80",
                                idx % 2 === 0 ? "bg-primary text-primary-foreground" : "bg-secondary text-secondary-foreground"
                              )}
                              style={{
                                left: `${Math.max(0, left)}%`,
                                width: `${Math.min(100 - Math.max(0, left), width)}%`,
                              }}
                            >
                              <span className="truncate px-2">
                                {item.service_scope}
                              </span>
                            </div>
                          </TooltipTrigger>
                          <TooltipContent>
                            <div className="space-y-1">
                              <p className="font-medium">{item.rate_card_name}</p>
                              <p className="text-xs">
                                {format(new Date(item.valid_from), 'dd MMM yyyy')} - 
                                {format(new Date(item.valid_to), 'dd MMM yyyy')}
                              </p>
                              <p className="text-xs">{item.service_scope}</p>
                            </div>
                          </TooltipContent>
                        </Tooltip>
                      </TooltipProvider>
                    );
                  })}
                </div>
              </div>
            ))}

            {/* Coverage gaps alert */}
            {gaps.length > 0 && (
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  <p className="font-medium mb-2">Coverage gaps detected:</p>
                  <ul className="text-sm space-y-1">
                    {gaps.map((gap, idx) => (
                      <li key={idx}>
                        {format(gap.start, 'dd MMM yyyy')} - {format(gap.end, 'dd MMM yyyy')}
                        <span className="text-muted-foreground ml-2">
                          ({differenceInDays(gap.end, gap.start)} days)
                        </span>
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {/* Legend */}
            <div className="flex items-center gap-4 text-xs text-muted-foreground pt-4 border-t">
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 bg-primary rounded" />
                <span>Active coverage</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-4 h-4 bg-secondary rounded" />
                <span>Alternate vendor</span>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}