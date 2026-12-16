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
  Building2,
  Settings
} from 'lucide-react';

interface FilterOptions {
  lsps: Array<{ id: string; name: string }>;
  currencies: Array<{ id: string; currency_code: string }>;
}

interface MyRateCardsFilterSectionProps {
  filterOptions: FilterOptions;
  searchParams: Record<string, string | undefined>;
  accountSlug: string;
}

const statusOptions = [
  { value: 'active', label: 'Active', color: 'bg-green-500' },
  { value: 'pending', label: 'Pending', color: 'bg-yellow-500' },
  { value: 'expired', label: 'Expired', color: 'bg-red-500' },
  { value: 'draft', label: 'Draft', color: 'bg-gray-500' },
];

export function MyRateCardsFilterSection({ 
  filterOptions, 
  searchParams,
  accountSlug
}: MyRateCardsFilterSectionProps) {
  const router = useRouter();
  const urlSearchParams = useSearchParams();
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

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
    
    // Preserve the view parameter
    const view = searchParams.view || 'cards';
    current.set('view', view);
    
    const newUrl = `/home/${accountSlug}/my-rate-cards?${current.toString()}`;
    router.push(newUrl);
  }, [router, urlSearchParams, accountSlug, searchParams.view]);

  const clearFilters = () => {
    const view = searchParams.view || 'cards';
    router.push(`/home/${accountSlug}/my-rate-cards?view=${view}`);
  };

  const removeFilter = (key: string) => {
    updateUrl({ [key]: undefined });
  };

  const getActiveFiltersCount = () => {
    let count = 0;
    if (searchParams.search) count++;
    if (searchParams.status) count++;
    if (searchParams.lsp) count++;
    if (searchParams.currency) count++;
    if (searchParams.date_from || searchParams.date_to) count++;
    return count;
  };

  const getLspName = (lspId: string) => {
    const lsp = filterOptions.lsps.find(l => l.id === lspId);
    return lsp?.name || lspId;
  };

  const getCurrencyName = (currencyId: string) => {
    const currency = filterOptions.currencies.find(c => c.id === currencyId);
    return currency?.currency_code || currencyId;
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
                placeholder="Search by rate card ID, name, or vendor..."
                defaultValue={searchParams.search || ''}
                onChange={(e) => updateUrl({ search: e.target.value })}
                className="pl-8"
              />
            </div>
            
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
            {/* LSP Filter */}
            <Select 
              value={searchParams.lsp || ''} 
              onValueChange={(value) => updateUrl({ lsp: value })}
            >
              <SelectTrigger className="w-48">
                <SelectValue placeholder="All Vendors" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Vendors</SelectItem>
                {filterOptions.lsps.map((lsp) => (
                  <SelectItem key={lsp.id} value={lsp.id}>
                    <div className="flex items-center gap-2">
                      <Building2 className="h-3 w-3" />
                      {lsp.name}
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
            
            {searchParams.lsp && (
              <Badge variant="secondary" className="text-xs flex items-center gap-1">
                <Building2 className="h-3 w-3" />
                {getLspName(searchParams.lsp)}
                <X 
                  className="h-3 w-3 cursor-pointer hover:text-destructive" 
                  onClick={() => removeFilter('lsp')}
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
                  Assigned Date Range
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