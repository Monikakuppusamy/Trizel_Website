'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronsUpDown, Search, Truck } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { cn } from '@kit/ui/cn';
import { Command, CommandGroup, CommandItem, CommandList } from '@kit/ui/command';
import { Popover, PopoverContent, PopoverTrigger } from '@kit/ui/popover';

import { matchesCarrierSearch } from '../_lib/carrier-search';
import type { Carrier } from '../_lib/types';

interface CarrierFilterSelectProps {
  /** Every carrier (getCarriersForFilter reads the full list, TRZ-524). */
  carriers: Array<Pick<Carrier, 'id' | 'carrier_name'> & { carrier_code?: string | null }>;
  /** The selected carrier id, or empty for all carriers. */
  value: string;
  /** Called with a carrier id, or 'all' to clear, as the plain select it replaces did. */
  onValueChange: (value: string) => void;
  className?: string;
}

/**
 * TRZ-524 · the carrier filter on the rate-card lists. It was a plain select of the first 50 carriers, so a carrier
 * after the 50th could not be chosen. It now lists every carrier and searches them as you type.
 */
export function CarrierFilterSelect({ carriers, value, onValueChange, className }: CarrierFilterSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  // The highlighted row, which Enter chooses. Kept here rather than left to cmdk, which loses it when the highlighted
  // row disappears from the list; a new search highlights its first match.
  const [highlighted, setHighlighted] = useState('all');

  const selected = carriers.find((carrier) => carrier.id === value);
  const filtering = Boolean(value) && value !== 'all';
  // A `?carrier=` id that is not in the list still filters the cards, so the trigger must not claim "All Carriers"
  // (TRZ-524 review).
  const unknownSelected = filtering && !selected;
  const matching = useMemo(
    () => carriers.filter((carrier) => matchesCarrierSearch(carrier, search)),
    [carriers, search],
  );

  const changeSearch = (next: string) => {
    setSearch(next);
    const first = carriers.find((carrier) => matchesCarrierSearch(carrier, next));
    setHighlighted(next.trim() ? (first?.id ?? '') : 'all');
  };

  const choose = (next: string) => {
    onValueChange(next);
    setOpen(false);
    changeSearch('');
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-label="Filter by carrier"
          className={cn('w-48 justify-between font-normal', className)}
          data-test="carrier-filter-select"
        >
          <span className={cn('truncate', !filtering && 'text-muted-foreground')} data-test="carrier-filter-label">
            {selected ? selected.carrier_name : unknownSelected ? 'Unknown carrier' : 'All Carriers'}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-0" align="start">
        <Command shouldFilter={false} value={highlighted} onValueChange={setHighlighted}>
          <div className="flex items-center border-b px-3">
            <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
            <input
              placeholder="Search carriers by name or code..."
              aria-label="Search carriers"
              value={search}
              onChange={(e) => changeSearch(e.target.value)}
              className="flex h-10 w-full bg-transparent py-2 text-sm outline-none placeholder:text-muted-foreground"
            />
          </div>
          <CommandList className="max-h-72">
            <CommandGroup>
              {/* Hidden while searching, so Enter chooses the first match rather than clearing the filter. */}
              {!search.trim() && (
                <CommandItem value="all" onSelect={() => choose('all')} className="cursor-pointer">
                  <Check className={cn('mr-2 h-4 w-4', !filtering ? 'opacity-100' : 'opacity-0')} />
                  All Carriers
                </CommandItem>
              )}
              {matching.map((carrier) => (
                <CommandItem
                  key={carrier.id}
                  value={carrier.id}
                  onSelect={() => choose(carrier.id)}
                  className="cursor-pointer"
                >
                  <Check className={cn('mr-2 h-4 w-4', carrier.id === value ? 'opacity-100' : 'opacity-0')} />
                  <Truck className="mr-2 h-3 w-3" />
                  <span className="truncate">{carrier.carrier_name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
            {matching.length === 0 && (
              <div className="py-4 text-center text-sm text-muted-foreground">No carriers found</div>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
