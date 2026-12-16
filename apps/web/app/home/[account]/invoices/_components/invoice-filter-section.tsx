'use client';

import { useState } from 'react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent } from '@kit/ui/card';
import { Checkbox } from '@kit/ui/checkbox';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import {
  Search,
  Download,
  SlidersHorizontal,
  X,
  Calendar,
  DollarSign,
  Truck,
  CheckSquare
} from 'lucide-react';

interface FilterState {
  search: string;
  status: string[];
  carriers: string[];
  dateRange: {
    from: string;
    to: string;
  };
  amountRange: {
    min: string;
    max: string;
  };
  hasDiscrepancies: boolean | null;
}

interface InvoiceFilterSectionProps {
  onFiltersChange: (filters: FilterState) => void;
  totalInvoices: number;
  filteredCount: number;
}

const statusOptions = [
  { value: 'received', label: 'Received' },
  { value: 'processing', label: 'Processing' },
  { value: 'extracted', label: 'Extracted' }, // Plan 50-18
  { value: 'validated', label: 'Validated' },
  { value: 'discrepancy_found', label: 'Discrepancy' },
  { value: 'approved', label: 'Approved' },
  { value: 'disputed', label: 'Disputed' },
  { value: 'paid', label: 'Paid' },
];

const carrierOptions = [
  'Ocean Freight Inc.',
  'Air Express Ltd.',
  'Global Logistics Co.',
  'Fast Freight Inc.',
  'Maritime Shipping LLC',
];

export function InvoiceFilterSection({ onFiltersChange, totalInvoices, filteredCount }: InvoiceFilterSectionProps) {
  const [filters, setFilters] = useState<FilterState>({
    search: '',
    status: [],
    carriers: [],
    dateRange: { from: '', to: '' },
    amountRange: { min: '', max: '' },
    hasDiscrepancies: null,
  });
  
  const [showAdvancedFilters, setShowAdvancedFilters] = useState(false);

  const updateFilters = (newFilters: Partial<FilterState>) => {
    const updatedFilters = { ...filters, ...newFilters };
    setFilters(updatedFilters);
    onFiltersChange(updatedFilters);
  };

  const clearFilters = () => {
    const clearedFilters: FilterState = {
      search: '',
      status: [],
      carriers: [],
      dateRange: { from: '', to: '' },
      amountRange: { min: '', max: '' },
      hasDiscrepancies: null,
    };
    setFilters(clearedFilters);
    onFiltersChange(clearedFilters);
  };

  const removeFilter = (type: string, value: string) => {
    if (type === 'status') {
      updateFilters({ status: filters.status.filter(s => s !== value) });
    } else if (type === 'carriers') {
      updateFilters({ carriers: filters.carriers.filter(c => c !== value) });
    }
  };

  const getActiveFiltersCount = () => {
    let count = 0;
    if (filters.search) count++;
    if (filters.status.length > 0) count++;
    if (filters.carriers.length > 0) count++;
    if (filters.dateRange.from || filters.dateRange.to) count++;
    if (filters.amountRange.min || filters.amountRange.max) count++;
    if (filters.hasDiscrepancies !== null) count++;
    return count;
  };

  const activeFiltersCount = getActiveFiltersCount();

  return (
    <div className="space-y-4">
      {/* Main Search and Quick Filters */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div className="flex flex-1 gap-2 max-w-2xl">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by invoice #, BOL/AWB, carrier..."
              value={filters.search}
              onChange={(e) => updateFilters({ search: e.target.value })}
              className="pl-8"
            />
          </div>
          
          {/* Quick Status Filter */}
          <Select 
            value={filters.status[0] || ''} 
            onValueChange={(value) => updateFilters({ status: value ? [value] : [] })}
          >
            <SelectTrigger className="w-40">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              {statusOptions.map((status) => (
                <SelectItem key={status.value} value={status.value}>
                  {status.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {/* Advanced Filters Toggle */}
          <Button 
            variant="outline" 
            size="sm"
            onClick={() => setShowAdvancedFilters(!showAdvancedFilters)}
            className="relative"
          >
            <SlidersHorizontal className="h-4 w-4 mr-2" />
            Filters
            {activeFiltersCount > 0 && (
              <Badge 
                variant="destructive" 
                className="absolute -top-2 -right-2 h-5 w-5 p-0 flex items-center justify-center text-xs"
              >
                {activeFiltersCount}
              </Badge>
            )}
          </Button>
        </div>

        {/* Action Buttons. TRZ-525: no bulk-approve; it approved nothing. */}
        <div className="flex gap-2">
          <Button variant="outline" size="sm">
            <Download className="h-4 w-4 mr-2" />
            Export All
          </Button>
        </div>
      </div>

      {/* Results Summary */}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <div className="flex items-center gap-4">
          {/*
            TRZ-522: totalInvoices is every invoice of the account, but search and the filters run on the page shown
            only, so a filtered count says so rather than reading as a search of every invoice.
          */}
          <span data-test="invoice-list-count">
            {activeFiltersCount > 0
              ? `${filteredCount.toLocaleString()} matching on this page · ${totalInvoices.toLocaleString()} invoices in total`
              : `Showing ${filteredCount.toLocaleString()} of ${totalInvoices.toLocaleString()} invoices`}
          </span>
          
          {/* Active Filter Tags */}
          {(filters.status.length > 0 || filters.carriers.length > 0) && (
            <div className="flex items-center gap-2">
              <span className="text-xs">Filters:</span>
              {filters.status.map((status) => {
                const statusOption = statusOptions.find(s => s.value === status);
                return (
                  <Badge 
                    key={status} 
                    variant="secondary" 
                    className="text-xs flex items-center gap-1"
                  >
                    {statusOption?.label}
                    <X 
                      className="h-3 w-3 cursor-pointer hover:text-destructive" 
                      onClick={() => removeFilter('status', status)}
                    />
                  </Badge>
                );
              })}
              {filters.carriers.map((carrier) => (
                <Badge 
                  key={carrier} 
                  variant="secondary" 
                  className="text-xs flex items-center gap-1"
                >
                  {carrier}
                  <X 
                    className="h-3 w-3 cursor-pointer hover:text-destructive" 
                    onClick={() => removeFilter('carriers', carrier)}
                  />
                </Badge>
              ))}
              
              {activeFiltersCount > 0 && (
                <Button 
                  variant="ghost" 
                  size="sm" 
                  onClick={clearFilters}
                  className="h-6 px-2 text-xs text-muted-foreground hover:text-destructive"
                >
                  Clear all
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Advanced Filters Panel */}
      {showAdvancedFilters && (
        <Card className="border-dashed">
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* Multi-Status Selection */}
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <CheckSquare className="h-4 w-4" />
                  Status (Multiple)
                </label>
                <div className="space-y-2 max-h-32 overflow-y-auto">
                  {statusOptions.map((status) => (
                    <div key={status.value} className="flex items-center space-x-2">
                      <Checkbox
                        id={`status-${status.value}`}
                        checked={filters.status.includes(status.value)}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            updateFilters({ status: [...filters.status, status.value] });
                          } else {
                            updateFilters({ status: filters.status.filter(s => s !== status.value) });
                          }
                        }}
                      />
                      <label 
                        htmlFor={`status-${status.value}`} 
                        className="text-sm font-normal cursor-pointer"
                      >
                        {status.label}
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              {/* Carrier Selection */}
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <Truck className="h-4 w-4" />
                  Carriers
                </label>
                <div className="space-y-2 max-h-32 overflow-y-auto">
                  {carrierOptions.map((carrier) => (
                    <div key={carrier} className="flex items-center space-x-2">
                      <Checkbox
                        id={`carrier-${carrier}`}
                        checked={filters.carriers.includes(carrier)}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            updateFilters({ carriers: [...filters.carriers, carrier] });
                          } else {
                            updateFilters({ carriers: filters.carriers.filter(c => c !== carrier) });
                          }
                        }}
                      />
                      <label 
                        htmlFor={`carrier-${carrier}`} 
                        className="text-sm font-normal cursor-pointer truncate"
                      >
                        {carrier}
                      </label>
                    </div>
                  ))}
                </div>
              </div>

              {/* Date Range */}
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <Calendar className="h-4 w-4" />
                  Date Range
                </label>
                <div className="space-y-2">
                  <Input
                    type="date"
                    placeholder="From date"
                    value={filters.dateRange.from}
                    onChange={(e) => updateFilters({ 
                      dateRange: { ...filters.dateRange, from: e.target.value } 
                    })}
                    className="text-xs"
                  />
                  <Input
                    type="date"
                    placeholder="To date"
                    value={filters.dateRange.to}
                    onChange={(e) => updateFilters({ 
                      dateRange: { ...filters.dateRange, to: e.target.value } 
                    })}
                    className="text-xs"
                  />
                </div>
              </div>

              {/* Amount Range */}
              <div className="space-y-2">
                <label className="text-sm font-medium flex items-center gap-2">
                  <DollarSign className="h-4 w-4" />
                  Amount Range
                </label>
                <div className="space-y-2">
                  <Input
                    type="number"
                    placeholder="Min amount"
                    value={filters.amountRange.min}
                    onChange={(e) => updateFilters({ 
                      amountRange: { ...filters.amountRange, min: e.target.value } 
                    })}
                    className="text-xs"
                  />
                  <Input
                    type="number"
                    placeholder="Max amount"
                    value={filters.amountRange.max}
                    onChange={(e) => updateFilters({ 
                      amountRange: { ...filters.amountRange, max: e.target.value } 
                    })}
                    className="text-xs"
                  />
                </div>
              </div>
            </div>

            {/* Discrepancy Filter */}
            <div className="mt-4 pt-4 border-t">
              <div className="flex items-center justify-between">
                <label className="text-sm font-medium">Discrepancies</label>
                <div className="flex gap-2">
                  <Button
                    variant={filters.hasDiscrepancies === true ? "default" : "outline"}
                    size="sm"
                    onClick={() => updateFilters({ hasDiscrepancies: true })}
                  >
                    Has Issues
                  </Button>
                  <Button
                    variant={filters.hasDiscrepancies === false ? "default" : "outline"}
                    size="sm"
                    onClick={() => updateFilters({ hasDiscrepancies: false })}
                  >
                    Clean
                  </Button>
                  <Button
                    variant={filters.hasDiscrepancies === null ? "default" : "outline"}
                    size="sm"
                    onClick={() => updateFilters({ hasDiscrepancies: null })}
                  >
                    All
                  </Button>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
