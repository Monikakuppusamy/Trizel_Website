'use client';

import { useState } from 'react';

import { SlidersHorizontal } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { If } from '@kit/ui/if';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';

export interface PoFilterState {
  status: string[];    // multi-select: 'draft', 'active', 'shipped', 'closed'
  poType: string;      // '' (any), 'ex_china', 'local_pick'
  store: string;       // free text
  country: string;     // free text
  dateFrom: string;    // ISO date string
  dateTo: string;      // ISO date string
}

export const EMPTY_PO_FILTERS: PoFilterState = {
  status: [],
  poType: '',
  store: '',
  country: '',
  dateFrom: '',
  dateTo: '',
};

interface PoFilterPanelProps {
  filters: PoFilterState;
  onFiltersChange: (filters: PoFilterState) => void;
}

const STATUS_OPTIONS = [
  { value: 'draft', label: 'Draft' },
  { value: 'active', label: 'Active' },
  { value: 'shipped', label: 'Shipped' },
  { value: 'closed', label: 'Closed' },
];

export function PoFilterPanel({ filters, onFiltersChange }: PoFilterPanelProps) {
  const [isOpen, setIsOpen] = useState(false);

  const hasActiveFilters =
    filters.status.length > 0 ||
    filters.poType !== '' ||
    filters.store !== '' ||
    filters.country !== '' ||
    filters.dateFrom !== '' ||
    filters.dateTo !== '';

  const handleStatusToggle = (value: string) => {
    const newStatus = filters.status.includes(value)
      ? filters.status.filter((s) => s !== value)
      : [...filters.status, value];
    onFiltersChange({ ...filters, status: newStatus });
  };

  const handleChange = (key: keyof Omit<PoFilterState, 'status'>, value: string) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  const handleClearAll = () => {
    onFiltersChange(EMPTY_PO_FILTERS);
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsOpen(!isOpen)}
          data-test="po-filter-toggle"
          className="relative"
        >
          <SlidersHorizontal className="mr-2 h-4 w-4" />
          Filters
          {hasActiveFilters && (
            <span className="bg-primary text-primary-foreground absolute -right-1 -top-1 flex h-4 w-4 items-center justify-center rounded-full text-[10px]">
              !
            </span>
          )}
        </Button>
        {hasActiveFilters && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleClearAll}
            data-test="po-filter-clear-all"
          >
            Clear all
          </Button>
        )}
      </div>

      <If condition={isOpen}>
        <div className="bg-muted/30 grid grid-cols-1 gap-4 rounded-lg border p-4 md:grid-cols-2 lg:grid-cols-3">
          {/* Field 1: Status (multi-select via checkboxes) */}
          <div className="space-y-1" data-test="po-filter-status">
            <Label className="text-xs">Status</Label>
            <div className="flex flex-col gap-1.5">
              {STATUS_OPTIONS.map((option) => (
                <div key={option.value} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id={`po-status-${option.value}`}
                    checked={filters.status.includes(option.value)}
                    onChange={() => handleStatusToggle(option.value)}
                    className="h-4 w-4 cursor-pointer rounded border"
                  />
                  <label
                    htmlFor={`po-status-${option.value}`}
                    className="cursor-pointer text-sm"
                  >
                    {option.label}
                  </label>
                </div>
              ))}
            </div>
          </div>

          {/* Field 2: PO Type (Select) */}
          <div className="space-y-1">
            <Label className="text-xs">PO Type</Label>
            <Select
              value={filters.poType || '__all__'}
              onValueChange={(v) => handleChange('poType', v === '__all__' ? '' : v)}
            >
              <SelectTrigger data-test="po-filter-po-type">
                <SelectValue placeholder="Any" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__all__">Any</SelectItem>
                <SelectItem value="ex_china">Ex-China</SelectItem>
                <SelectItem value="local_pick">Local Pick</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Field 3: Store (Input) */}
          <div className="space-y-1">
            <Label className="text-xs">Store</Label>
            <Input
              value={filters.store}
              onChange={(e) => handleChange('store', e.target.value)}
              placeholder="e.g. Sydney CBD"
              data-test="po-filter-store"
            />
          </div>

          {/* Field 4: Country (Input) */}
          <div className="space-y-1">
            <Label className="text-xs">Country</Label>
            <Input
              value={filters.country}
              onChange={(e) => handleChange('country', e.target.value)}
              placeholder="e.g. Australia"
              data-test="po-filter-country"
            />
          </div>

          {/* Field 5: Upload Date From */}
          <div className="space-y-1">
            <Label className="text-xs">Upload Date From</Label>
            <Input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => handleChange('dateFrom', e.target.value)}
              data-test="po-filter-date-from"
            />
          </div>

          {/* Field 6: Upload Date To */}
          <div className="space-y-1">
            <Label className="text-xs">Upload Date To</Label>
            <Input
              type="date"
              value={filters.dateTo}
              onChange={(e) => handleChange('dateTo', e.target.value)}
              data-test="po-filter-date-to"
            />
          </div>
        </div>
      </If>
    </div>
  );
}
