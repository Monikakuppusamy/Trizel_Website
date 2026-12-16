'use client';

import { useMemo, useState } from 'react';
import { Check, ChevronsUpDown, X, Search } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import {
  Command,
  CommandGroup,
  CommandItem,
  CommandList,
} from '@kit/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { cn } from '@kit/ui/cn';
import type { PickerCarrier } from '../_lib/types';

import { matchesCarrierSearch } from '../_lib/carrier-search';

interface CarrierSearchSelectProps {
  /** Every carrier (getCarriers reads the full list, TRZ-524). */
  initialCarriers: PickerCarrier[];
  selectedCarrierIds: string[];
  onSelectionChange: (carrierIds: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
}

/**
 * The rate-card form's carrier picker. TRZ-524: it searches the full carrier list as you type. It used to show the
 * first 50 carriers and, from the second character typed, at most 20 server matches, so a carrier outside both
 * could not be found or chosen.
 */
export function CarrierSearchSelect({
  initialCarriers,
  selectedCarrierIds,
  onSelectionChange,
  placeholder = "Search and select carriers",
  disabled = false,
}: CarrierSearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  // The highlighted row, which Enter toggles. Kept here rather than left to cmdk, which loses it when the highlighted
  // row disappears from the list; a new search highlights its first match.
  const [highlighted, setHighlighted] = useState('');

  const selectedCarriers = initialCarriers.filter(carrier =>
    selectedCarrierIds.includes(carrier.id)
  );

  // Selected carriers first, then the rest; every carrier that matches the search, none cut off.
  const listFor = (search: string) => {
    const matching = initialCarriers.filter(c => matchesCarrierSearch(c, search));
    const selected = matching.filter(c => selectedCarrierIds.includes(c.id));
    const notSelected = matching.filter(c => !selectedCarrierIds.includes(c.id));

    return [...selected, ...notSelected];
  };

  // eslint-disable-next-line react-hooks/exhaustive-deps -- listFor reads only these values
  const displayCarriers = useMemo(() => listFor(searchValue), [initialCarriers, selectedCarrierIds, searchValue]);

  const changeSearch = (next: string) => {
    setSearchValue(next);
    setHighlighted(listFor(next)[0]?.id ?? '');
  };

  const toggleCarrier = (carrierId: string) => {
    if (selectedCarrierIds.includes(carrierId)) {
      onSelectionChange(selectedCarrierIds.filter(id => id !== carrierId));
    } else {
      onSelectionChange([...selectedCarrierIds, carrierId]);
    }
  };

  const removeCarrier = (carrierId: string) => {
    onSelectionChange(selectedCarrierIds.filter(id => id !== carrierId));
  };

  return (
    <div className="space-y-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between"
            disabled={disabled}
            data-test="carrier-search-select-trigger"
          >
            {selectedCarriers.length > 0 ? (
              <span className="truncate">
                {selectedCarriers.length} carrier{selectedCarriers.length > 1 ? 's' : ''} selected
              </span>
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[400px] p-0">
          <Command shouldFilter={false} value={highlighted} onValueChange={setHighlighted}>
            <div className="flex items-center border-b px-3">
              <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
              <input
                placeholder="Search carriers by name or code..."
                aria-label="Search carriers"
                value={searchValue}
                onChange={(e) => changeSearch(e.target.value)}
                className="flex h-11 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
              />
            </div>
            <CommandList>
              {displayCarriers.length === 0 ? (
                <div className="py-6 text-center text-sm">
                  {initialCarriers.length === 0 ? (
                    <span>No carriers available</span>
                  ) : (
                    <span>No carriers found</span>
                  )}
                </div>
              ) : (
                <CommandGroup>
                  <div className="max-h-[300px] overflow-y-auto">
                    {displayCarriers.map((carrier) => (
                      <CommandItem
                        key={carrier.id}
                        value={carrier.id}
                        onSelect={() => toggleCarrier(carrier.id)}
                        className="cursor-pointer"
                      >
                        <Check
                          className={cn(
                            "mr-2 h-4 w-4",
                            selectedCarrierIds.includes(carrier.id) ? "opacity-100" : "opacity-0"
                          )}
                        />
                        <div className="flex-1">
                          <div className="font-medium">{carrier.carrier_code || 'N/A'}</div>
                          <div className="text-xs text-muted-foreground">
                            {carrier.carrier_name}
                          </div>
                        </div>
                      </CommandItem>
                    ))}
                  </div>
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selectedCarriers.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedCarriers.map((carrier) => (
            <Badge key={carrier.id} variant="secondary" className="pr-1">
              {carrier.carrier_code || 'N/A'}
              <Button
                variant="ghost"
                size="icon"
                className="h-4 w-4 ml-1 hover:bg-transparent"
                onClick={() => removeCarrier(carrier.id)}
                disabled={disabled}
                aria-label={`Remove ${carrier.carrier_name}`}
              >
                <X className="h-3 w-3" />
              </Button>
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
