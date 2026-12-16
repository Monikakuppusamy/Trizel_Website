'use client';

import { useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { If } from '@kit/ui/if';
import { ShipmentLspFilter } from './shipment-lsp-filter';
import type { LspFilterOption } from '../_lib/server/shipment-scope';

export interface FilterState {
  destinationFilter: string;
  lspFilter: string; // vendor_relationship_id, '' = All LSPs
  dateFrom: string;
  dateTo: string;
}

interface ShipmentFilterPanelProps {
  filters: FilterState;
  onFiltersChange: (filters: FilterState) => void;
  lspOptions: LspFilterOption[];
}

export function ShipmentFilterPanel({ filters, onFiltersChange, lspOptions }: ShipmentFilterPanelProps) {
  const [isOpen, setIsOpen] = useState(false);

  const hasActiveFilters =
    filters.destinationFilter || filters.lspFilter || filters.dateFrom || filters.dateTo;

  const handleChange = (key: keyof FilterState, value: string) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  const handleClearAll = () => {
    onFiltersChange({ destinationFilter: '', lspFilter: '', dateFrom: '', dateTo: '' });
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2">
        <Button
          variant="outline"
          size="sm"
          onClick={() => setIsOpen(!isOpen)}
          data-test="filter-panel-toggle"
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
          <Button variant="ghost" size="sm" onClick={handleClearAll} data-test="filter-clear-all">
            Clear all
          </Button>
        )}
      </div>

      <If condition={isOpen}>
        <div className="bg-muted/30 grid grid-cols-2 gap-4 rounded-lg border p-4 lg:grid-cols-4">
          <div className="space-y-1">
            <Label className="text-xs">LSP</Label>
            <ShipmentLspFilter
              options={lspOptions}
              value={filters.lspFilter}
              onChange={(v) => handleChange('lspFilter', v)}
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">ETA From</Label>
            <Input
              type="date"
              value={filters.dateFrom}
              onChange={(e) => handleChange('dateFrom', e.target.value)}
              data-test="filter-date-from"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">ETA To</Label>
            <Input
              type="date"
              value={filters.dateTo}
              onChange={(e) => handleChange('dateTo', e.target.value)}
              data-test="filter-date-to"
            />
          </div>
          <div className="space-y-1">
            <Label className="text-xs">Destination</Label>
            <Input
              value={filters.destinationFilter}
              onChange={(e) => handleChange('destinationFilter', e.target.value)}
              placeholder="e.g. Melbourne"
              data-test="filter-destination"
            />
          </div>
        </div>
      </If>
    </div>
  );
}
