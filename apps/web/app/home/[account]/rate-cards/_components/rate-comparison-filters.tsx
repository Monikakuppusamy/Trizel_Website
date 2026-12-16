'use client';

import { useState, useEffect, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { 
  MapPin, 
  Anchor, 
  Ship,
  Truck,
  Train,
  Plane,
  Package,
  Building2,
  Filter,
  GitCompare,
  X,
  ChevronDown,
  SlidersHorizontal
} from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { Separator } from '@kit/ui/separator';
import { Spinner } from '@kit/ui/spinner';
import { toast } from '@kit/ui/sonner';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@kit/ui/tabs';
import {
  getFilterOptions,
  getFilteredLanePairs,
  getSelectableRateCards,
  type FilterOptions,
  type FilteredLanePair,
  type SelectableRateCard,
} from '../_lib/server/rate-comparison-filters';
import { RateComparisonResults } from './rate-comparison-results';
import { RateCardSelector } from './rate-card-selector';
import { getComparisonCurrencyData } from '../_lib/server/comparison-currency';
import {
  ComparisonCurrencyProvider,
  type ComparisonCurrencyOption,
} from './comparison-currency-context';

interface RateComparisonFiltersProps {
  accountId: string;
  accountSlug: string;
  accountType: 'lsp' | 'shipper';
  initialFilters: Record<string, string | string[] | undefined>;
}

export function RateComparisonFilters({
  accountId,
  accountSlug,
  accountType,
  initialFilters
}: RateComparisonFiltersProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  
  const [loading, setLoading] = useState(true);
  const [filterOptions, setFilterOptions] = useState<FilterOptions | null>(null);
  const [filteredLanes, setFilteredLanes] = useState<FilteredLanePair[]>([]);
  const [comparing, setComparing] = useState(false);
  const [hideApproved, setHideApproved] = useState(false);
  const [availableRateCards, setAvailableRateCards] = useState<SelectableRateCard[]>([]);
  const [selectedRateCardIds, setSelectedRateCardIds] = useState<string[]>([]);
  const [currencyData, setCurrencyData] = useState<{
    currencies: ComparisonCurrencyOption[];
    usdRates: Record<string, number>;
    accountBaseCurrency: string;
  }>({ currencies: [], usdRates: { USD: 1 }, accountBaseCurrency: 'AUD' });
  
  // Filter states
  const [filters, setFilters] = useState({
    origin: initialFilters.origin as string || '',
    portOfLoading: initialFilters.portOfLoading as string || '',
    portOfDischarge: initialFilters.portOfDischarge as string || '',
    destination: initialFilters.destination as string || '',
    transportMode: initialFilters.transportMode as string || '',
    containerType: initialFilters.containerType as string || '',
    containerSize: initialFilters.containerSize as string || '',
    serviceType: initialFilters.serviceType as string || '',
    lsp: initialFilters.lsp as string || '',
  });
  
  // Load filter options on mount
  useEffect(() => {
    loadFilterOptions();
  }, [accountId]);
  
  // Apply filters when they change
  useEffect(() => {
    if (filterOptions) {
      applyFilters();
    }
  }, [filters, filterOptions, selectedRateCardIds]);
  
  const loadFilterOptions = async () => {
    try {
      setLoading(true);

      const [options, cards, currency] = await Promise.all([
        getFilterOptions(accountId),
        getSelectableRateCards(accountId),
        getComparisonCurrencyData(accountId),
      ]);

      setFilterOptions(options);
      setAvailableRateCards(cards);
      setCurrencyData(currency);
      // Select all by default
      setSelectedRateCardIds(cards.map(c => c.id));
    } catch (error) {
      console.error('Error loading filter options:', error);
      toast.error('Failed to load filter options');
    } finally {
      setLoading(false);
    }
  };
  
  const applyFilters = async () => {
    try {
      const activeFilters = Object.entries(filters)
        .filter(([_, value]) => value)
        .reduce((acc, [key, value]) => ({ ...acc, [key]: value }), {});

      // Always scope to the selected cards (the selector defaults to all
      // selectable cards). Passing undefined made getFilteredLanePairs fall back
      // to the entire accessible history — thousands of lane pairs that blew
      // past the 1000-row cap and corrupted the comparison.
      const lanes = await getFilteredLanePairs(
        accountId,
        activeFilters,
        selectedRateCardIds.length > 0 ? selectedRateCardIds : undefined,
      );

      setFilteredLanes(lanes);
      
      // Update URL with filters
      const params = new URLSearchParams();
      Object.entries(activeFilters).forEach(([key, value]) => {
        if (value) params.set(key, String(value));
      });
      
      router.push(`?${params.toString()}`, { scroll: false });
    } catch (error) {
      console.error('Error applying filters:', error);
      toast.error('Failed to apply filters');
    }
  };
  
  const handleFilterChange = (key: string, value: string) => {
    setFilters(prev => ({ ...prev, [key]: value }));
  };
  
  const clearFilters = () => {
    setFilters({
      origin: '',
      portOfLoading: '',
      portOfDischarge: '',
      destination: '',
      transportMode: '',
      containerType: '',
      containerSize: '',
      serviceType: '',
      lsp: '',
    });
    router.push(window.location.pathname);
  };
  
  const getActiveFilterCount = () => {
    return Object.values(filters).filter(value => value).length;
  };
  
  if (loading) {
    return (
      <div className="flex items-center justify-center py-8">
        <Spinner className="h-8 w-8" />
      </div>
    );
  }
  
  if (!filterOptions) {
    return (
      <div className="text-center py-8">
        <p className="text-muted-foreground">No rate cards available for comparison</p>
      </div>
    );
  }
  
  const activeFilterCount = getActiveFilterCount();

  return (
    <div className="space-y-6">
      {/* Compact Filter Section */}
      <Card className="overflow-hidden">
        <Collapsible defaultOpen>
          <CollapsibleTrigger className="w-full">
            <CardHeader className="hover:bg-muted/50 transition-colors cursor-pointer">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="h-10 w-10 rounded-lg bg-primary/10 flex items-center justify-center">
                    <SlidersHorizontal className="h-5 w-5 text-primary" />
                  </div>
                  <div className="text-left">
                    <CardTitle className="text-base">
                      Smart Filters
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {activeFilterCount > 0 
                        ? `${filteredLanes.length} lanes found with ${activeFilterCount} filter${activeFilterCount > 1 ? 's' : ''}`
                        : 'Click to filter rate cards by location, transport, and more'
                      }
                    </CardDescription>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {activeFilterCount > 0 && (
                    <Badge variant="secondary" className="font-mono">
                      {activeFilterCount}
                    </Badge>
                  )}
                  <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200" />
                </div>
              </div>
            </CardHeader>
          </CollapsibleTrigger>
          
          <CollapsibleContent>
            <CardContent className="space-y-4 pt-2 pb-4">
              {/* Compact Tab-like Filter Groups */}
              <Tabs defaultValue="location" className="w-full">
                <TabsList className="grid w-full grid-cols-3">
                  <TabsTrigger value="location" className="text-xs">
                    <MapPin className="h-3 w-3 mr-1" />
                    Location
                  </TabsTrigger>
                  <TabsTrigger value="transport" className="text-xs">
                    <Truck className="h-3 w-3 mr-1" />
                    Transport
                  </TabsTrigger>
                  {accountType === 'shipper' && filterOptions.lsps.length > 0 && (
                    <TabsTrigger value="lsp" className="text-xs">
                      <Building2 className="h-3 w-3 mr-1" />
                      LSP
                    </TabsTrigger>
                  )}
                </TabsList>
                
                <TabsContent value="location" className="mt-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="origin" className="text-xs font-medium">Origin</Label>
                      <Select value={filters.origin || undefined} onValueChange={(value) => handleFilterChange('origin', value || '')}>
                        <SelectTrigger id="origin" className="h-8 text-xs">
                          <SelectValue placeholder="All origins" />
                        </SelectTrigger>
                        <SelectContent>
                          {filterOptions.origins.map(origin => (
                            <SelectItem key={origin} value={origin} className="text-xs">
                              {origin}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div className="space-y-1.5">
                      <Label htmlFor="portOfLoading" className="text-xs font-medium">Port of Loading</Label>
                      <Select value={filters.portOfLoading || undefined} onValueChange={(value) => handleFilterChange('portOfLoading', value || '')}>
                        <SelectTrigger id="portOfLoading" className="h-8 text-xs">
                          <SelectValue placeholder="All ports" />
                        </SelectTrigger>
                        <SelectContent>
                          {filterOptions.portsOfLoading.map(port => (
                            <SelectItem key={port} value={port} className="text-xs">
                              {port}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div className="space-y-1.5">
                      <Label htmlFor="portOfDischarge" className="text-xs font-medium">Port of Discharge</Label>
                      <Select value={filters.portOfDischarge || undefined} onValueChange={(value) => handleFilterChange('portOfDischarge', value || '')}>
                        <SelectTrigger id="portOfDischarge" className="h-8 text-xs">
                          <SelectValue placeholder="All ports" />
                        </SelectTrigger>
                        <SelectContent>
                          {filterOptions.portsOfDischarge.map(port => (
                            <SelectItem key={port} value={port} className="text-xs">
                              {port}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div className="space-y-1.5">
                      <Label htmlFor="destination" className="text-xs font-medium">Destination</Label>
                      <Select value={filters.destination || undefined} onValueChange={(value) => handleFilterChange('destination', value || '')}>
                        <SelectTrigger id="destination" className="h-8 text-xs">
                          <SelectValue placeholder="All destinations" />
                        </SelectTrigger>
                        <SelectContent>
                          {filterOptions.destinations.map(dest => (
                            <SelectItem key={dest} value={dest} className="text-xs">
                              {dest}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </TabsContent>
                
                <TabsContent value="transport" className="mt-4">
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1.5">
                      <Label htmlFor="transportMode" className="text-xs font-medium">Transport Mode</Label>
                      <Select value={filters.transportMode || undefined} onValueChange={(value) => handleFilterChange('transportMode', value || '')}>
                        <SelectTrigger id="transportMode" className="h-8 text-xs">
                          <SelectValue placeholder="All modes" />
                        </SelectTrigger>
                        <SelectContent>
                          {filterOptions.transportModes.map(mode => (
                            <SelectItem key={mode.id} value={mode.id} className="text-xs">
                              <div className="flex items-center gap-2">
                                {getTransportIcon(mode.name)}
                                {mode.name}
                              </div>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div className="space-y-1.5">
                      <Label htmlFor="containerType" className="text-xs font-medium">Container Type</Label>
                      <Select value={filters.containerType || undefined} onValueChange={(value) => handleFilterChange('containerType', value || '')}>
                        <SelectTrigger id="containerType" className="h-8 text-xs">
                          <SelectValue placeholder="All types" />
                        </SelectTrigger>
                        <SelectContent>
                          {filterOptions.containerTypes.map(type => (
                            <SelectItem key={type.id} value={type.id} className="text-xs">
                              {type.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div className="space-y-1.5">
                      <Label htmlFor="containerSize" className="text-xs font-medium">Container Size</Label>
                      <Select value={filters.containerSize || undefined} onValueChange={(value) => handleFilterChange('containerSize', value || '')}>
                        <SelectTrigger id="containerSize" className="h-8 text-xs">
                          <SelectValue placeholder="All sizes" />
                        </SelectTrigger>
                        <SelectContent>
                          {filterOptions.containerSizes.map(size => (
                            <SelectItem key={size.id} value={size.id} className="text-xs">
                              {size.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                    
                    <div className="space-y-1.5">
                      <Label htmlFor="serviceType" className="text-xs font-medium">Service Type</Label>
                      <Select value={filters.serviceType || undefined} onValueChange={(value) => handleFilterChange('serviceType', value || '')}>
                        <SelectTrigger id="serviceType" className="h-8 text-xs">
                          <SelectValue placeholder="All services" />
                        </SelectTrigger>
                        <SelectContent>
                          {filterOptions.serviceTypes.map(service => (
                            <SelectItem key={service.id} value={service.id} className="text-xs">
                              {service.name}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                </TabsContent>
                
                {accountType === 'shipper' && filterOptions.lsps.length > 0 && (
                  <TabsContent value="lsp" className="mt-4">
                    <div className="max-w-xs">
                      <div className="space-y-1.5">
                        <Label htmlFor="lsp" className="text-xs font-medium">Select LSP</Label>
                        <Select value={filters.lsp || undefined} onValueChange={(value) => handleFilterChange('lsp', value || '')}>
                          <SelectTrigger className="h-8 text-xs">
                            <SelectValue placeholder="All LSPs" />
                          </SelectTrigger>
                          <SelectContent>
                            {filterOptions.lsps.map(lsp => (
                              <SelectItem key={lsp.id} value={lsp.id} className="text-xs">
                                <div className="flex items-center gap-2">
                                  {lsp.logo && (
                                    <img 
                                      src={lsp.logo} 
                                      alt={lsp.name}
                                      className="h-4 w-4 rounded-full object-cover"
                                    />
                                  )}
                                  {lsp.name}
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>
                  </TabsContent>
                )}
              </Tabs>
              
              {activeFilterCount > 0 && (
                <div className="flex justify-end mt-3">
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={clearFilters}
                    className="h-7 text-xs"
                  >
                    <X className="h-3 w-3 mr-1" />
                    Clear all filters
                  </Button>
                </div>
              )}
            </CardContent>
          </CollapsibleContent>
        </Collapsible>
      </Card>
      
      {/* Rate Card Selector */}
      {availableRateCards.length > 0 && (
        <RateCardSelector
          rateCards={availableRateCards}
          selectedIds={selectedRateCardIds}
          onSelectionChange={setSelectedRateCardIds}
        />
      )}

      {/* Status Filter Toggle */}
      {filteredLanes.length > 0 && (
        <div className="flex items-center justify-end gap-2">
          <label htmlFor="hide-approved" className="text-sm text-muted-foreground cursor-pointer">
            Hide approved rate cards
          </label>
          <input
            id="hide-approved"
            type="checkbox"
            checked={hideApproved}
            onChange={(e) => setHideApproved(e.target.checked)}
            className="h-4 w-4 rounded border-input accent-primary cursor-pointer"
          />
        </div>
      )}

      {/* Results Section */}
      <ComparisonCurrencyProvider
        defaultCurrency={currencyData.accountBaseCurrency}
        usdRates={currencyData.usdRates}
      >
        <RateComparisonResults
          lanes={hideApproved
            ? filteredLanes
                .map(lane => ({
                  ...lane,
                  rateCards: lane.rateCards.filter(rc => rc.approvalStatus !== 'approved'),
                }))
                .filter(lane => lane.rateCards.length > 0)
            : filteredLanes
          }
          accountId={accountId}
          accountSlug={accountSlug}
          filters={filters}
          currencies={currencyData.currencies}
        />
      </ComparisonCurrencyProvider>
    </div>
  );
}

function getTransportIcon(mode: string) {
  const iconMap: Record<string, React.ReactNode> = {
    'Sea': <Ship className="h-4 w-4" />,
    'Air': <Plane className="h-4 w-4" />,
    'Road': <Truck className="h-4 w-4" />,
    'Rail': <Train className="h-4 w-4" />,
  };
  
  return iconMap[mode] || <Truck className="h-4 w-4" />;
}