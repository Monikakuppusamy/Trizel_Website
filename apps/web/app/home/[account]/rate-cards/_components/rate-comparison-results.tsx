'use client';

import { useState } from 'react';
import Link from 'next/link';
import { 
  MapPin, 
  Anchor, 
  Ship,
  Truck,
  Package,
  Building2,
  GitCompare,
  TrendingDown,
  TrendingUp,
  Check,
  ChevronRight
} from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Separator } from '@kit/ui/separator';
import { cn } from '@kit/ui/cn';
import { type FilteredLanePair } from '../_lib/server/rate-comparison-filters';
import {
  ComparisonCurrencyControls,
  useComparisonCurrency,
  type ComparisonCurrencyOption,
} from './comparison-currency-context';

interface RateComparisonResultsProps {
  lanes: FilteredLanePair[];
  accountId: string;
  accountSlug: string;
  filters: Record<string, string>;
  currencies: ComparisonCurrencyOption[];
}

export function RateComparisonResults({
  lanes,
  accountId,
  accountSlug,
  filters,
  currencies
}: RateComparisonResultsProps) {
  const { totalFor } = useComparisonCurrency();
  const total = (rc: FilteredLanePair['rateCards'][0]) =>
    totalFor(rc.charges, rc.currency);
  const [selectedLanes, setSelectedLanes] = useState<string[]>([]);
  // Track individually selected rate cards per lane: laneId -> Set of rateCardIds
  const [selectedRateCards, setSelectedRateCards] = useState<Record<string, Set<string>>>({});

  // Separate comparable lanes (multiple rate cards) from single-card lanes
  const comparableLanes = lanes.filter(lane => lane.rateCards.length > 1);
  const singleCardLanes = lanes.filter(lane => lane.rateCards.length === 1);
  const hasComparableData = comparableLanes.length > 0;

  const toggleRateCard = (laneId: string, rateCardId: string) => {
    setSelectedRateCards(prev => {
      const laneSet = new Set(prev[laneId] || []);
      if (laneSet.has(rateCardId)) {
        laneSet.delete(rateCardId);
      } else {
        laneSet.add(rateCardId);
      }
      const next = { ...prev };
      if (laneSet.size === 0) {
        delete next[laneId];
      } else {
        next[laneId] = laneSet;
      }

      // Auto-select the lane when a rate card is checked
      if (laneSet.size > 0 && !selectedLanes.includes(laneId)) {
        setSelectedLanes(sl => [...sl, laneId]);
      }

      return next;
    });
  };

  if (lanes.length === 0) {
    const hasFilters = Object.values(filters).some(value => value);

    return (
      <Card>
        <CardContent className="py-8">
          <div className="text-center">
            <GitCompare className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-semibold mb-2">
              {hasFilters ? 'No matching lanes found' : 'Select filters to find comparable rates'}
            </h3>
            <p className="text-muted-foreground">
              {hasFilters
                ? 'Try adjusting your filters to find lanes with rate options'
                : 'Use the filters above to search for lanes and rate cards'
              }
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }
  
  const getSelectedRateCardIdsForComparison = () => {
    // For each selected lane: if individual rate cards are checked, use those;
    // otherwise include all rate cards from the lane.
    return lanes
      .filter(lane => selectedLanes.includes(lane.id))
      .flatMap(lane => {
        const perLane = selectedRateCards[lane.id];
        if (perLane && perLane.size > 0) {
          return lane.rateCards.filter(rc => perLane.has(rc.id)).map(rc => rc.id);
        }
        return lane.rateCards.map(rc => rc.id);
      });
  };

  const handleCompareSelected = () => {
    if (selectedLanes.length === 0) return;

    const rateCardIds = getSelectedRateCardIdsForComparison();
    const ratesParam = rateCardIds.join(',');
    const lanesParam = selectedLanes.join(',');
    const comparisonUrl = `/home/${accountSlug}/rate-cards/compare/dashboard?rates=${ratesParam}&lanes=${lanesParam}`;

    window.location.href = comparisonUrl;
  };

  const getComparisonUrl = () => {
    if (selectedLanes.length === 0) return '';

    const rateCardIds = getSelectedRateCardIdsForComparison();
    const ratesParam = rateCardIds.join(',');
    const lanesParam = selectedLanes.join(',');
    return `/home/${accountSlug}/rate-cards/compare/dashboard?rates=${ratesParam}&lanes=${lanesParam}`;
  };
  
  const toggleLaneSelection = (laneId: string) => {
    setSelectedLanes(prev => 
      prev.includes(laneId) 
        ? prev.filter(id => id !== laneId)
        : [...prev, laneId]
    );
  };
  
  const selectAllLanes = () => {
    setSelectedLanes(lanes.map(l => l.id));
  };
  
  const clearSelection = () => {
    setSelectedLanes([]);
  };
  
  // Calculate summary stats
  const totalLanes = lanes.length;
  const totalRateCards = lanes.reduce((sum, lane) => sum + lane.rateCards.length, 0);
  const avgSavingsPercent = hasComparableData ? comparableLanes.reduce((sum, lane) => {
    const prices = lane.rateCards.map(total);
    const lowest = Math.min(...prices);
    const highest = Math.max(...prices);
    const savingsPercent = lowest > 0 ? ((highest - lowest) / lowest) * 100 : 0;
    return sum + savingsPercent;
  }, 0) / comparableLanes.length : 0;

  const involvedCurrencies = Array.from(
    new Set(
      lanes
        .flatMap((lane) =>
          lane.rateCards.flatMap((rc) => [
            rc.currency,
            ...rc.charges.map((c) => c.charge_currency || ''),
          ]),
        )
        .filter(Boolean) as string[],
    ),
  );

  return (
    <div className="space-y-6">
      {/* Comparison currency + rate-mode controls */}
      <ComparisonCurrencyControls
        currencies={currencies}
        involvedCurrencies={involvedCurrencies}
        rateCards={lanes.flatMap((lane) =>
          lane.rateCards.map((rc) => ({
            charges: rc.charges,
            rcBase: rc.currency,
          })),
        )}
      />

      {/* Summary Stats */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card className="border-2 border-blue-100 bg-gradient-to-br from-blue-50 to-transparent dark:from-blue-950/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <MapPin className="h-4 w-4 text-blue-600" />
              {hasComparableData ? 'Comparable Lanes' : 'Available Lanes'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{totalLanes}</div>
            <p className="text-xs text-muted-foreground mt-1">
              {hasComparableData 
                ? `${comparableLanes.length} comparable, ${singleCardLanes.length} single option`
                : 'Lanes available for viewing'
              }
            </p>
          </CardContent>
        </Card>
        
        <Card className="border-2 border-green-100 bg-gradient-to-br from-green-50 to-transparent dark:from-green-950/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <Building2 className="h-4 w-4 text-green-600" />
              Rate Options
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{totalRateCards}</div>
            <p className="text-xs text-muted-foreground mt-1">
              Total rate cards available
            </p>
          </CardContent>
        </Card>
        
        <Card className="border-2 border-purple-100 bg-gradient-to-br from-purple-50 to-transparent dark:from-purple-950/20">
          <CardHeader className="pb-3">
            <CardTitle className="text-sm font-medium flex items-center gap-2">
              <TrendingDown className="h-4 w-4 text-purple-600" />
              {hasComparableData ? 'Avg. Savings' : 'Comparison Status'}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-600">
              {hasComparableData ? `${avgSavingsPercent.toFixed(0)}%` : 'N/A'}
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              {hasComparableData 
                ? 'Potential cost reduction'
                : 'Need multiple LSPs to compare'
              }
            </p>
          </CardContent>
        </Card>
      </div>
      
      {/* Action Bar - Sticky */}
      <div className="sticky top-0 z-10">
        <Card className="shadow-md">
          <CardContent className="py-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-4">
                {hasComparableData ? (
                  <>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={selectedLanes.length === comparableLanes.length ? clearSelection : () => setSelectedLanes(comparableLanes.map(l => l.id))}
                    >
                      {selectedLanes.length === comparableLanes.length ? 'Clear All' : 'Select Comparable'}
                    </Button>
                    {selectedLanes.length > 0 && (
                      <Badge variant="secondary">
                        {selectedLanes.length} lane{selectedLanes.length > 1 ? 's' : ''} selected
                      </Badge>
                    )}
                  </>
                ) : (
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className="bg-yellow-50 text-yellow-700 border-yellow-200">
                      Browse Mode
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      Showing available lanes - comparison requires multiple LSPs per lane
                    </span>
                  </div>
                )}
              </div>

              {hasComparableData && selectedLanes.length > 0 && (
                <Button onClick={handleCompareSelected}>
                  <GitCompare className="h-4 w-4 mr-2" />
                  Compare Selected ({selectedLanes.length})
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      </div>
      
      {/* Lanes List */}
      <div className="space-y-4">
        {lanes.map((lane) => (
          <LaneCard
            key={lane.id}
            lane={lane}
            isSelected={selectedLanes.includes(lane.id)}
            onToggleSelection={toggleLaneSelection}
            selectedRateCardIds={selectedRateCards[lane.id]}
            onToggleRateCard={(rateCardId) => toggleRateCard(lane.id, rateCardId)}
          />
        ))}
      </div>
    </div>
  );
}

function LaneCard({
  lane,
  isSelected,
  onToggleSelection,
  selectedRateCardIds,
  onToggleRateCard
}: {
  lane: FilteredLanePair;
  isSelected: boolean;
  onToggleSelection: (laneId: string) => void;
  selectedRateCardIds?: Set<string>;
  onToggleRateCard: (rateCardId: string) => void;
}) {
  const { totalFor, format } = useComparisonCurrency();
  const total = (rc: FilteredLanePair['rateCards'][0]) =>
    totalFor(rc.charges, rc.currency);
  const lowestPrice = Math.min(...lane.rateCards.map(total));
  const highestPrice = Math.max(...lane.rateCards.map(total));
  const savingsPercent = lowestPrice > 0 ? ((highestPrice - lowestPrice) / lowestPrice) * 100 : 0;
  const isComparable = lane.rateCards.length > 1;
  
  return (
    <Card
      className={cn(
        "transition-all duration-200 hover:shadow-md",
        isComparable && "cursor-pointer",
        isSelected && "ring-2 ring-primary bg-primary/5",
        !isComparable && "opacity-75 border-dashed"
      )}
      onClick={() => isComparable && onToggleSelection(lane.id)}
    >
      <CardHeader className="pb-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {isComparable && (
              <div className={cn(
                "w-4 h-4 rounded border-2 flex items-center justify-center",
                isSelected 
                  ? "bg-primary border-primary" 
                  : "border-muted-foreground"
              )}>
                {isSelected && <Check className="h-3 w-3 text-primary-foreground" />}
              </div>
            )}
            
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 text-muted-foreground" />
              <CardTitle className="text-lg">
                {lane.origin} → {lane.destination}
              </CardTitle>
              {!isComparable && (
                <Badge variant="outline" className="bg-blue-50 text-blue-700 border-blue-200">
                  Reference Only
                </Badge>
              )}
            </div>
          </div>
          
          <div className="flex items-center gap-2">
            {isComparable ? (
              <Badge variant={savingsPercent > 20 ? "destructive" : "secondary"}>
                {savingsPercent.toFixed(0)}% variance
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-muted">
                Single Option
              </Badge>
            )}
            <Badge variant="outline">
              {lane.rateCards.length} option{lane.rateCards.length > 1 ? 's' : ''}
            </Badge>
          </div>
        </div>
        
        {/* Lane Details */}
        <div className="flex items-center gap-4 text-sm text-muted-foreground ml-7">
          {lane.portOfLoading && (
            <div className="flex items-center gap-1">
              <Anchor className="h-3 w-3" />
              POL: {lane.portOfLoading}
            </div>
          )}
          {lane.portOfDischarge && (
            <div className="flex items-center gap-1">
              <Anchor className="h-3 w-3" />
              POD: {lane.portOfDischarge}
            </div>
          )}
          {lane.transportMode && (
            <div className="flex items-center gap-1">
              <Truck className="h-3 w-3" />
              {lane.transportMode.name}
            </div>
          )}
          {(lane.containerType || lane.containerSize) && (
            <div className="flex items-center gap-1">
              <Package className="h-3 w-3" />
              {[lane.containerType?.name, lane.containerSize?.name].filter(Boolean).join(' ')}
            </div>
          )}
        </div>
      </CardHeader>
      
      <CardContent>
        <div className="space-y-3">
          {lane.rateCards.map((rateCard, index) => {
            const rcTotal = total(rateCard);
            const isLowest = rcTotal === lowestPrice;
            const priceDiff = rcTotal - lowestPrice;
            const priceDiffPercent = lowestPrice > 0 ? (priceDiff / lowestPrice) * 100 : 0;
            
            return (
              <div
                key={rateCard.id}
                className={cn(
                  "flex items-center justify-between p-3 rounded-lg border",
                  isLowest
                    ? "bg-green-50 border-green-200 dark:bg-green-950/20"
                    : "bg-muted/30",
                  selectedRateCardIds?.has(rateCard.id) && "ring-1 ring-primary"
                )}
              >
                <div className="flex items-center gap-3">
                  {isComparable && (
                    <div
                      className={cn(
                        "w-4 h-4 rounded border-2 flex items-center justify-center cursor-pointer flex-shrink-0",
                        selectedRateCardIds?.has(rateCard.id)
                          ? "bg-primary border-primary"
                          : "border-muted-foreground/40"
                      )}
                      onClick={(e) => {
                        e.stopPropagation();
                        onToggleRateCard(rateCard.id);
                      }}
                    >
                      {selectedRateCardIds?.has(rateCard.id) && <Check className="h-3 w-3 text-primary-foreground" />}
                    </div>
                  )}
                  {rateCard.lsp.logo ? (
                    <img 
                      src={rateCard.lsp.logo} 
                      alt={rateCard.lsp.name}
                      className="h-8 w-8 rounded-full object-cover"
                    />
                  ) : (
                    <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                    </div>
                  )}
                  
                  <div>
                    <div className="font-medium">
                      {rateCard.lsp.name}
                      {rateCard.variant && (
                        <span className="ml-2 text-xs font-normal text-muted-foreground bg-muted px-1.5 py-0.5 rounded">
                          Option {rateCard.variant}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-2 text-sm text-muted-foreground">
                      <span>{rateCard.rate_card_name} • {rateCard.chargeCount} charges</span>
                      {rateCard.approvalStatus && rateCard.approvalStatus !== 'approved' && (
                        <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 capitalize">
                          {rateCard.approvalStatus.replace('_', ' ')}
                        </Badge>
                      )}
                      {rateCard.approvalStatus === 'approved' && (
                        <Badge variant="default" className="text-[10px] px-1.5 py-0 h-4 bg-blue-600">
                          Approved
                        </Badge>
                      )}
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center gap-3">
                  {isLowest ? (
                    <Badge variant="default" className="bg-green-600">
                      <Check className="mr-1 h-3 w-3" />
                      Lowest
                    </Badge>
                  ) : (
                    <div className="flex items-center gap-2 text-sm">
                      <TrendingUp className="h-4 w-4 text-red-500" />
                      <span>+{priceDiffPercent.toFixed(0)}%</span>
                    </div>
                  )}
                  
                  <div className={cn(
                    "text-right",
                    isLowest && "text-green-600 font-semibold"
                  )}>
                    <div className="font-medium">
                      {format(rcTotal)}
                    </div>
                    {rateCard.currency && (
                      <div className="text-xs font-normal text-muted-foreground">
                        Base: {rateCard.currency}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}