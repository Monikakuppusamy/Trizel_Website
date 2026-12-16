'use client';

import { useState } from 'react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { 
  Select, 
  SelectContent, 
  SelectItem, 
  SelectTrigger, 
  SelectValue 
} from '@kit/ui/select';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { Calendar } from '@kit/ui/calendar';
import { Badge } from '@kit/ui/badge';
import { Card } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';
import { 
  Filter, 
  X, 
  Calendar as CalendarIcon, 
  Search,
  Building2,
  MapPin,
  Anchor,
  Package,
  Truck
} from 'lucide-react';
import { format } from 'date-fns';

import { CarrierFilterSelect } from './carrier-filter-select';

interface FilterOptions {
  carriers?: Array<{ id: string; carrier_name: string }>;
  serviceTypes?: Array<{ id: string; service_type: string }>;
  currencies?: Array<{ id: string; currency_code: string }>;
  customers?: Array<{ id: string; name: string }>;
  lsps?: Array<{ id: string; name: string; picture_url?: string }>;
  origins?: Array<{ id: string; name: string }>;
  destinations?: Array<{ id: string; name: string }>;
  ports?: Array<{ id: string; name: string; type: 'POL' | 'POD' }>;
  containerTypes?: Array<{ id: string; name: string }>;
}

interface Filters {
  lsp: string;
  vendor: string;
  effectiveFrom: string;
  effectiveTo: string;
  origin: string;
  pol: string;
  pod: string;
  destination: string;
  serviceType: string;
  containerType: string;
  carrier: string;
  currency: string;
  search: string;
}

interface RateCardFiltersPanelProps {
  filters: Filters;
  onFiltersChange: (filters: Filters) => void;
  filterOptions?: FilterOptions;
  accountType: 'lsp' | 'shipper';
}

export function RateCardFiltersPanel({
  filters,
  onFiltersChange,
  filterOptions,
  accountType,
}: RateCardFiltersPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [dateFrom, setDateFrom] = useState<Date | undefined>(
    filters.effectiveFrom ? new Date(filters.effectiveFrom) : undefined
  );
  const [dateTo, setDateTo] = useState<Date | undefined>(
    filters.effectiveTo ? new Date(filters.effectiveTo) : undefined
  );

  const handleFilterChange = (key: keyof Filters, value: string) => {
    // Treat "all" as no filter (empty string)
    const filterValue = value === 'all' ? '' : value;
    onFiltersChange({
      ...filters,
      [key]: filterValue,
    });
  };

  const handleDateChange = (type: 'from' | 'to', date: Date | undefined) => {
    if (type === 'from') {
      setDateFrom(date);
      handleFilterChange('effectiveFrom', date ? format(date, 'yyyy-MM-dd') : '');
    } else {
      setDateTo(date);
      handleFilterChange('effectiveTo', date ? format(date, 'yyyy-MM-dd') : '');
    }
  };

  const clearAllFilters = () => {
    onFiltersChange({
      lsp: '',
      vendor: '',
      effectiveFrom: '',
      effectiveTo: '',
      origin: '',
      pol: '',
      pod: '',
      destination: '',
      serviceType: '',
      containerType: '',
      carrier: '',
      currency: '',
      search: '',
    });
    setDateFrom(undefined);
    setDateTo(undefined);
  };

  const activeFilterCount = Object.values(filters).filter(v => v !== '').length;

  const polOptions = filterOptions?.ports?.filter(p => p.type === 'POL') || [];
  const podOptions = filterOptions?.ports?.filter(p => p.type === 'POD') || [];

  return (
    <Card className="p-4">
      <div className="space-y-4">
        {/* Search and Quick Filters */}
        <div className="flex flex-wrap gap-4">
          {/* Search */}
          <div className="flex-1 min-w-[200px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                placeholder="Search rate cards..."
                value={filters.search}
                onChange={(e) => handleFilterChange('search', e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          {/* LSP/Vendor Filter */}
          {accountType === 'shipper' && filterOptions?.lsps && (
            <Select value={filters.lsp || 'all'} onValueChange={(v) => handleFilterChange('lsp', v)}>
              <SelectTrigger className="w-[200px]">
                <Building2 className="mr-2 h-4 w-4" />
                <SelectValue placeholder="All LSPs" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All LSPs</SelectItem>
                {filterOptions.lsps.map((lsp) => (
                  <SelectItem key={lsp.id} value={lsp.id}>
                    {lsp.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          {/* Effective Period */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" className="w-[200px] justify-start text-left font-normal">
                <CalendarIcon className="mr-2 h-4 w-4" />
                {dateFrom || dateTo ? (
                  <span className="truncate">
                    {dateFrom && format(dateFrom, 'MMM d, yyyy')}
                    {dateFrom && dateTo && ' - '}
                    {dateTo && format(dateTo, 'MMM d, yyyy')}
                  </span>
                ) : (
                  <span>Effective Period</span>
                )}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <div className="p-4 space-y-4">
                <div>
                  <Label>From</Label>
                  <Calendar
                    mode="single"
                    selected={dateFrom}
                    onSelect={(date) => handleDateChange('from', date)}
                    initialFocus
                  />
                </div>
                <div>
                  <Label>To</Label>
                  <Calendar
                    mode="single"
                    selected={dateTo}
                    onSelect={(date) => handleDateChange('to', date)}
                  />
                </div>
              </div>
            </PopoverContent>
          </Popover>

          {/* Expand/Collapse Button */}
          <Button
            variant="outline"
            onClick={() => setIsExpanded(!isExpanded)}
            className="relative"
          >
            <Filter className="mr-2 h-4 w-4" />
            {isExpanded ? 'Hide' : 'More'} Filters
            {activeFilterCount > 0 && (
              <Badge variant="secondary" className="ml-2">
                {activeFilterCount}
              </Badge>
            )}
          </Button>

          {/* Clear All */}
          {activeFilterCount > 0 && (
            <Button variant="ghost" size="sm" onClick={clearAllFilters}>
              <X className="mr-1 h-4 w-4" />
              Clear All
            </Button>
          )}
        </div>

        {/* Expanded Filters */}
        {isExpanded && (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 pt-4 border-t">
            {/* Origin */}
            <div>
              <Label className="mb-2 flex items-center gap-2">
                <MapPin className="h-4 w-4" />
                Origin
              </Label>
              <Select value={filters.origin || 'all'} onValueChange={(v) => handleFilterChange('origin', v)}>
                <SelectTrigger>
                  <SelectValue placeholder="All Origins" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Origins</SelectItem>
                  {filterOptions?.origins?.map((origin) => (
                    <SelectItem key={origin.id} value={origin.id}>
                      {origin.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* POL */}
            <div>
              <Label className="mb-2 flex items-center gap-2">
                <Anchor className="h-4 w-4" />
                Port of Loading
              </Label>
              <Select value={filters.pol || 'all'} onValueChange={(v) => handleFilterChange('pol', v)}>
                <SelectTrigger>
                  <SelectValue placeholder="All POL" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All POL</SelectItem>
                  {polOptions.map((port) => (
                    <SelectItem key={port.id} value={port.id}>
                      {port.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* POD */}
            <div>
              <Label className="mb-2 flex items-center gap-2">
                <Anchor className="h-4 w-4" />
                Port of Discharge
              </Label>
              <Select value={filters.pod || 'all'} onValueChange={(v) => handleFilterChange('pod', v)}>
                <SelectTrigger>
                  <SelectValue placeholder="All POD" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All POD</SelectItem>
                  {podOptions.map((port) => (
                    <SelectItem key={port.id} value={port.id}>
                      {port.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Destination */}
            <div>
              <Label className="mb-2 flex items-center gap-2">
                <MapPin className="h-4 w-4" />
                Destination
              </Label>
              <Select value={filters.destination || 'all'} onValueChange={(v) => handleFilterChange('destination', v)}>
                <SelectTrigger>
                  <SelectValue placeholder="All Destinations" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Destinations</SelectItem>
                  {filterOptions?.destinations?.map((dest) => (
                    <SelectItem key={dest.id} value={dest.id}>
                      {dest.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Service Type */}
            <div>
              <Label className="mb-2 flex items-center gap-2">
                <Truck className="h-4 w-4" />
                Service Type
              </Label>
              <Select value={filters.serviceType || 'all'} onValueChange={(v) => handleFilterChange('serviceType', v)}>
                <SelectTrigger>
                  <SelectValue placeholder="All Services" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Services</SelectItem>
                  {filterOptions?.serviceTypes?.map((service) => (
                    <SelectItem key={service.id} value={service.id}>
                      {service.service_type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Container Type */}
            <div>
              <Label className="mb-2 flex items-center gap-2">
                <Package className="h-4 w-4" />
                Container Type
              </Label>
              <Select value={filters.containerType || 'all'} onValueChange={(v) => handleFilterChange('containerType', v)}>
                <SelectTrigger>
                  <SelectValue placeholder="All Containers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Containers</SelectItem>
                  {filterOptions?.containerTypes?.map((container) => (
                    <SelectItem key={container.id} value={container.id}>
                      {container.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Carrier */}
            <div>
              <Label className="mb-2">Carrier</Label>
              {/* Every carrier, searchable (TRZ-524) */}
              <CarrierFilterSelect
                carriers={filterOptions?.carriers ?? []}
                value={filters.carrier && filters.carrier !== 'all' ? filters.carrier : ''}
                onValueChange={(v) => handleFilterChange('carrier', v)}
                className="w-full"
              />
            </div>

            {/* Currency */}
            <div>
              <Label className="mb-2">Currency</Label>
              <Select value={filters.currency || 'all'} onValueChange={(v) => handleFilterChange('currency', v)}>
                <SelectTrigger>
                  <SelectValue placeholder="All Currencies" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Currencies</SelectItem>
                  {filterOptions?.currencies?.map((currency) => (
                    <SelectItem key={currency.id} value={currency.id}>
                      {currency.currency_code}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
        )}
      </div>
    </Card>
  );
}