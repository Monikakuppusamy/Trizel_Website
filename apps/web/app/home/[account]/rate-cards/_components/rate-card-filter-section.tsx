'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { useState, useCallback } from 'react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent } from '@kit/ui/card';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import {
  Search,
  SlidersHorizontal,
  X,
  Calendar,
  DollarSign,
  Truck,
  Ship,
  Settings,
  Building2
} from 'lucide-react';
import { CarrierFilterSelect } from './carrier-filter-select';
import { LSPFilter } from './lsp-filter';

interface FilterOptions {
  carriers: Array<{ id: string; carrier_name: string }>;
  serviceTypes: Array<{ id: string; service_type: string }>;
  currencies: Array<{ id: string; currency_code: string }>;
  customers?: Array<{ id: string; name: string }>;
  lsps?: Array<{ id: string; name: string; picture_url?: string; rate_card_count?: number }>;
}

interface RateCardFilterSectionProps {
  filterOptions: FilterOptions;
  searchParams: Record<string, string | undefined>;
  accountSlug: string;
}

const statusOptions = [
  { value: 'active', label: 'Active', color: 'bg-green-500' },
  { value: 'pending', label: 'Pending', color: 'bg-yellow-500' },
  { value: 'expired', label: 'Expired', color: 'bg-red-500' },
  { value: 'draft', label: 'Draft', color: 'bg-muted-foreground' },
];

export function RateCardFilterSection({ 
  filterOptions, 
  searchParams,
  accountSlug
}: RateCardFilterSectionProps) {
  const router = useRouter();
  const urlSearchParams = useSearchParams();
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);
  
  // Parse LSP filter from URL (comma-separated IDs)
  const selectedLSPs = searchParams.lsp?.split(',').filter(Boolean) || [];

  const updateUrl = useCallback((updates: Record<string, string | undefined>) => {
    const current = new URLSearchParams(urlSearchParams.toString());
    
    Object.entries(updates).forEach(([key, value]) => {
      if (value && value !== '') {
        current.set(key, value);
      } else {
        current.delete(key);
      }
    });

    // Always reset to page 1 when filters change
    current.delete('page');
    
    const newUrl = `/home/${accountSlug}/rate-cards?${current.toString()}`;
    router.push(newUrl);
  }, [router, urlSearchParams, accountSlug]);

  const clearFilters = () => {
    router.push(`/home/${accountSlug}/rate-cards`);
  };

  const removeFilter = (key: string) => {
    updateUrl({ [key]: undefined });
  };
  
  const handleLSPChange = (lspIds: string[]) => {
    updateUrl({ lsp: lspIds.length > 0 ? lspIds.join(',') : undefined });
  };

  const getActiveFiltersCount = () => {
    let count = 0;
    if (searchParams.search) count++;
    if (searchParams.status) count++;
    if (searchParams.carrier) count++;
    if (searchParams.service_type) count++;
    if (searchParams.currency) count++;
    if (searchParams.customer) count++;
    if (searchParams.lsp) count++;
    if (searchParams.date_from || searchParams.date_to) count++;
    return count;
  };

  const getCarrierName = (carrierId: string) => {
    const carrier = filterOptions.carriers.find(c => c.id === carrierId);
    return carrier?.carrier_name || carrierId;
  };

  const getServiceTypeName = (serviceTypeId: string) => {
    const serviceType = filterOptions.serviceTypes.find(st => st.id === serviceTypeId);
    return serviceType?.service_type || serviceTypeId;
  };

  const getCurrencyName = (currencyId: string) => {
    const currency = filterOptions.currencies.find(c => c.id === currencyId);
    return currency?.currency_code || currencyId;
  };

  const getCustomerName = (customerId: string) => {
    const customer = filterOptions.customers?.find(c => c.id === customerId);
    return customer?.name || customerId;
  };

  const activeFiltersCount = getActiveFiltersCount();

  return (
    <Card>
      <CardContent className="space-y-4 pt-6">
        {/* Main Search and Quick Filters */}
        <div className="flex flex-col gap-4">
          {/* Search Row */}
          <div className="flex gap-2">
            {/* Search - takes more space */}
            <div className="relative flex-1 max-w-2xl">
              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search by rate card ID, carrier, route..."
                defaultValue={searchParams.search || ''}
                onChange={(e) => updateUrl({ search: e.target.value })}
                className="pl-8"
              />
            </div>
            
            {/* LSP Filter - only for shipper accounts */}
            {filterOptions.lsps && filterOptions.lsps.length > 0 && (
              <LSPFilter
                lspOptions={filterOptions.lsps}
                selectedLSPs={selectedLSPs}
                onLSPChange={handleLSPChange}
                className="w-48"
              />
            )}
            
            {/* Status Filter */}
            <Select 
              value={searchParams.status || ''} 
              onValueChange={(value) => updateUrl({ status: value })}
            >
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Status</SelectItem>
                {statusOptions.map((status) => (
                  <SelectItem key={status.value} value={status.value}>
                    <div className="flex items-center gap-2">
                      <div className={`h-2 w-2 rounded-full ${status.color}`} />
                      {status.label}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            
            {/* Advanced Filters Toggle */}
            <Button
              variant="outline"
              onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
              className={`${activeFiltersCount > 0 ? 'border-primary bg-primary/5' : ''}`}
            >
              <SlidersHorizontal className="mr-2 h-4 w-4" />
              More
              {activeFiltersCount > 0 && (
                <Badge variant="secondary" className="ml-2 h-5 w-5 rounded-full p-0 text-xs">
                  {activeFiltersCount}
                </Badge>
              )}
            </Button>
          </div>
          
          {/* Filter Row */}
          <div className="flex gap-2 flex-wrap">

            {/* Carrier Filter: every carrier, searchable (TRZ-524) */}
            <CarrierFilterSelect
              carriers={filterOptions.carriers}
              value={searchParams.carrier || ''}
              // 'all' clears the filter rather than becoming `?carrier=all`, which the list query read as a carrier id.
              onValueChange={(value) => updateUrl({ carrier: value === 'all' ? undefined : value })}
            />

            {/* Service Type Filter */}
            <Select 
              value={searchParams.service_type || ''} 
              onValueChange={(value) => updateUrl({ service_type: value })}
            >
              <SelectTrigger className="w-40">
                <SelectValue placeholder="Service" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Services</SelectItem>
                {filterOptions.serviceTypes.map((serviceType) => (
                  <SelectItem key={serviceType.id} value={serviceType.id}>
                    <div className="flex items-center gap-2">
                      <Ship className="h-3 w-3" />
                      {serviceType.service_type}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Currency Filter */}
            <Select 
              value={searchParams.currency || ''} 
              onValueChange={(value) => updateUrl({ currency: value })}
            >
              <SelectTrigger className="w-32">
                <SelectValue placeholder="Currency" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Currencies</SelectItem>
                {filterOptions.currencies.map((currency) => (
                  <SelectItem key={currency.id} value={currency.id}>
                    <div className="flex items-center gap-2">
                      <DollarSign className="h-3 w-3" />
                      {currency.currency_code}
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {/* Customer Filter (only for LSP accounts) */}
            {filterOptions.customers && filterOptions.customers.length > 0 && (
              <Select 
                value={searchParams.customer || ''} 
                onValueChange={(value) => updateUrl({ customer: value })}
              >
                <SelectTrigger className="w-48">
                  <SelectValue placeholder="All Customers" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Customers</SelectItem>
                  {filterOptions.customers.map((customer) => (
                    <SelectItem key={customer.id} value={customer.id}>
                      {customer.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>
        </div>

        {/* Active Filter Tags */}
        {activeFiltersCount > 0 && (
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm text-muted-foreground">Active filters:</span>
            
            {searchParams.search && (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                <Search className="h-3 w-3" />
                &quot;{searchParams.search}&quot;
                <X 
                  className="h-3 w-3 cursor-pointer hover:text-destructive" 
                  onClick={() => removeFilter('search')}
                />
              </Badge>
            )}
            
            {searchParams.status && (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                <Settings className="h-3 w-3" />
                {statusOptions.find(s => s.value === searchParams.status)?.label}
                <X 
                  className="h-3 w-3 cursor-pointer hover:text-destructive" 
                  onClick={() => removeFilter('status')}
                />
              </Badge>
            )}
            
            {searchParams.carrier && (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                <Truck className="h-3 w-3" />
                {getCarrierName(searchParams.carrier)}
                <X 
                  className="h-3 w-3 cursor-pointer hover:text-destructive" 
                  onClick={() => removeFilter('carrier')}
                />
              </Badge>
            )}
            
            {searchParams.service_type && (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                <Ship className="h-3 w-3" />
                {getServiceTypeName(searchParams.service_type)}
                <X 
                  className="h-3 w-3 cursor-pointer hover:text-destructive" 
                  onClick={() => removeFilter('service_type')}
                />
              </Badge>
            )}
            
            {searchParams.currency && (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                <DollarSign className="h-3 w-3" />
                {getCurrencyName(searchParams.currency)}
                <X 
                  className="h-3 w-3 cursor-pointer hover:text-destructive" 
                  onClick={() => removeFilter('currency')}
                />
              </Badge>
            )}
            
            {searchParams.customer && (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                {getCustomerName(searchParams.customer)}
                <X 
                  className="h-3 w-3 cursor-pointer hover:text-destructive" 
                  onClick={() => removeFilter('customer')}
                />
              </Badge>
            )}
            
            {searchParams.lsp && (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                <Building2 className="h-3 w-3" />
                {selectedLSPs.length} LSP{selectedLSPs.length > 1 ? 's' : ''}
                <X 
                  className="h-3 w-3 cursor-pointer hover:text-destructive" 
                  onClick={() => removeFilter('lsp')}
                />
              </Badge>
            )}
            
            {(searchParams.date_from || searchParams.date_to) && (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                Date Range
                <X 
                  className="h-3 w-3 cursor-pointer hover:text-destructive" 
                  onClick={() => updateUrl({ date_from: undefined, date_to: undefined })}
                />
              </Badge>
            )}
            
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={clearFilters}
              className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive"
            >
              Clear all
            </Button>
          </div>
        )}

        {/* Advanced Filters Panel */}
        {showAdvancedFilters && (
          <div className="border-t pt-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Date Range */}
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Created Date Range
                </label>
                <div className="flex gap-2">
                  <Input
                    type="date"
                    placeholder="From"
                    defaultValue={searchParams.date_from || ''}
                    onChange={(e) => updateUrl({ date_from: e.target.value })}
                    className="text-sm"
                  />
                  <Input
                    type="date"
                    placeholder="To"
                    defaultValue={searchParams.date_to || ''}
                    onChange={(e) => updateUrl({ date_to: e.target.value })}
                    className="text-sm"
                  />
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
