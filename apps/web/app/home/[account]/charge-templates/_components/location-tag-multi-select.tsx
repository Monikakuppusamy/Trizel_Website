'use client';

import { useState, useCallback, useEffect } from 'react';
import { Check, ChevronsUpDown, Loader2, MapPin, X } from 'lucide-react';
import { cn } from '@kit/ui/cn';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@kit/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { useDebounce } from '@kit/ui/use-debounce';
import { searchLocations } from '../../rate-cards/_lib/server/location-search-actions';

const MAX_SELECTIONS = 50;

interface Location {
  id: string;
  location_code: string;
  description: string;
  city_name: string;
  location_type: string;
  country?: {
    country_code: string;
    country_name: string;
  };
}

interface LocationTagMultiSelectProps {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  locationType?: string;
  countryCode?: string;
  className?: string;
  label?: string;
}

export function LocationTagMultiSelect({
  values,
  onChange,
  placeholder = 'Search and add locations...',
  disabled = false,
  locationType,
  countryCode,
  className,
  label,
}: LocationTagMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');
  const [locations, setLocations] = useState<Location[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const debouncedSearch = useDebounce(searchValue, 300);

  const shouldSearch = debouncedSearch && debouncedSearch.length >= 2;

  // Show empty when search is too short — computed during render, no effect needed
  const displayedLocations = shouldSearch ? locations : [];

  useEffect(() => {
    if (!shouldSearch) return;

    let cancelled = false;

    Promise.resolve()
      .then(() => { if (!cancelled) setIsLoading(true); })
      .then(() => searchLocations({ search: debouncedSearch, locationType, countryCode }))
      .then((result) => {
        if (!cancelled) {
          setLocations((result as { locations: Location[] }).locations ?? []);
        }
      })
      .catch(() => {
        if (!cancelled) setLocations([]);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [debouncedSearch, locationType, countryCode]);

  const toggleLocation = useCallback(
    (code: string) => {
      if (values.includes(code)) {
        onChange(values.filter((v) => v !== code));
      } else if (values.length < MAX_SELECTIONS) {
        onChange([...values, code]);
      }
    },
    [values, onChange],
  );

  const removeLocation = useCallback(
    (code: string) => {
      onChange(values.filter((v) => v !== code));
    },
    [values, onChange],
  );

  const atLimit = values.length >= MAX_SELECTIONS;

  return (
    <div className={cn('space-y-2', className)}>
      {label && (
        <label className="text-sm font-medium text-foreground">{label}</label>
      )}

      {/* Follows CarrierMultiSelect pattern exactly */}
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <Button
            variant="outline"
            role="combobox"
            aria-expanded={open}
            className="w-full justify-between text-sm font-normal"
            disabled={disabled || atLimit}
            type="button"
          >
            {values.length > 0 ? (
              <span className="truncate">
                {values.length} location{values.length > 1 ? 's' : ''} selected
              </span>
            ) : (
              <span className="text-muted-foreground">{placeholder}</span>
            )}
            <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[400px] p-0">
          <Command shouldFilter={false}>
            <CommandInput
              placeholder="Type to search locations..."
              value={searchValue}
              onValueChange={setSearchValue}
            />
            <CommandList>
              {isLoading && (
                <div className="flex items-center justify-center py-6">
                  <Loader2 className="h-4 w-4 animate-spin mr-2" />
                  <span className="text-sm text-muted-foreground">Searching...</span>
                </div>
              )}

              {!isLoading && searchValue.length >= 2 && displayedLocations.length === 0 && (
                <CommandEmpty>No locations found.</CommandEmpty>
              )}

              {!isLoading && searchValue.length < 2 && (
                <div className="py-4 text-center text-sm text-muted-foreground">
                  Type at least 2 characters to search
                </div>
              )}

              {displayedLocations.length > 0 && (
                <CommandGroup>
                  {displayedLocations.map((location) => (
                    <CommandItem
                      key={location.id}
                      value={location.location_code}
                      onSelect={() => {
                        toggleLocation(location.location_code);
                      }}
                      className="cursor-pointer"
                    >
                      <Check
                        className={cn(
                          'mr-2 h-4 w-4',
                          values.includes(location.location_code)
                            ? 'opacity-100'
                            : 'opacity-0',
                        )}
                      />
                      <div className="flex flex-col">
                        <span className="text-sm font-medium">
                          {location.location_code}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {location.city_name}
                          {location.country?.country_name
                            ? ` — ${location.country.country_name}`
                            : ''}
                        </span>
                      </div>
                    </CommandItem>
                  ))}
                </CommandGroup>
              )}
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {/* Tags below — same pattern as CarrierMultiSelect */}
      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {values.map((code) => (
            <Badge key={code} variant="secondary" className="pr-1 text-xs">
              <MapPin className="h-3 w-3 mr-1" />
              {code}
              <Button
                variant="ghost"
                size="icon"
                className="h-4 w-4 ml-1 hover:bg-transparent"
                onClick={() => removeLocation(code)}
                disabled={disabled}
                type="button"
              >
                <X className="h-3 w-3" />
              </Button>
            </Badge>
          ))}
          <span className="text-xs text-muted-foreground self-center">
            {values.length}/{MAX_SELECTIONS}
          </span>
        </div>
      )}
    </div>
  );
}
