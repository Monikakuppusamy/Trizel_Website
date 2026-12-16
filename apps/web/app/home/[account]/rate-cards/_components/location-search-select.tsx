'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { Check, ChevronsUpDown, Loader2, MapPin } from 'lucide-react';
import { cn } from '@kit/ui/cn';
import { Button } from '@kit/ui/button';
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
import { Badge } from '@kit/ui/badge';
import { useDebounce } from '@kit/ui/use-debounce';
import { searchLocations, getAccountPreferredLocations, getLocationByCode } from '../_lib/server/location-search-actions';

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

interface LocationSearchSelectProps {
  value?: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  locationType?: string; // Filter by location type (e.g., 'PORT' for POL/POD)
  locationTypes?: string[]; // Filter by several types (e.g. ['PORT','AIRPORT']); takes precedence over locationType
  countryCode?: string; // Filter by country code (e.g., 'US', 'CN')
  className?: string;
  required?: boolean;
  accountId?: string; // Account ID to fetch preferred locations
}

export function LocationSearchSelect({
  value,
  onChange,
  placeholder = "Search locations...",
  disabled = false,
  locationType,
  locationTypes,
  countryCode,
  className,
  required = false,
  accountId,
}: LocationSearchSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [locations, setLocations] = useState<Location[]>([]);
  // How many locations match the search in total (TRZ-524), so the list can say when it shows only some of them.
  const [totalCount, setTotalCount] = useState(0);
  const [preferredLocations, setPreferredLocations] = useState<Location[]>([]);
  const [selectedLocation, setSelectedLocation] = useState<Location | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [hasSearched, setHasSearched] = useState(false);
  const [hasLoadedPreferred, setHasLoadedPreferred] = useState(false);
  const abortControllerRef = useRef<AbortController | null>(null);
  
  const debouncedSearch = useDebounce(search, 300);

  // Load initial location if value is provided or changes
  useEffect(() => {
    // If value is cleared, clear the selected location
    if (!value) {
      setSelectedLocation(null);
      return;
    }

    // If value changed to a different code, load the new location
    if (value && (!selectedLocation || selectedLocation.location_code !== value)) {
      // Use exact match by location code (not fuzzy search)
      getLocationByCode(value)
        .then((location) => {
          if (location) {
            setSelectedLocation(location);
          } else {
            // Location not found - clear selection to show placeholder
            setSelectedLocation(null);
          }
        })
        .catch(console.error);
    }
  }, [value]);

  // Load preferred locations for the account
  useEffect(() => {
    if (accountId && !hasLoadedPreferred) {
      getAccountPreferredLocations(accountId)
        .then((locations) => {
          setPreferredLocations(locations);
          setHasLoadedPreferred(true);
        })
        .catch(console.error);
    }
  }, [accountId, hasLoadedPreferred]);

  // Load initial locations when dropdown opens or search changes
  useEffect(() => {
    const fetchLocations = async () => {
      // If no search and we have preferred locations, show them
      if (!debouncedSearch && preferredLocations.length > 0) {
        setLocations(preferredLocations);
        setIsLoading(false);
        return;
      }

      // Cancel previous request
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }

      setIsLoading(true);
      abortControllerRef.current = new AbortController();

      try {
        const { locations: results, totalCount: total } = await searchLocations({
          search: debouncedSearch,
          locationType,
          locationTypes,
          countryCode,
          limit: debouncedSearch ? 50 : 20, // Show 20 initial results, 50 when searching
        });
        
        if (!abortControllerRef.current.signal.aborted) {
          setLocations(results);
          setTotalCount(total);
          setHasSearched(true);
        }
      } catch (error: any) {
        if (error?.name !== 'AbortError') {
          console.error('Error searching locations:', error);
          setLocations([]);
        }
      } finally {
        if (!abortControllerRef.current?.signal.aborted) {
          setIsLoading(false);
        }
      }
    };

    // Only fetch if dropdown is open
    if (open || debouncedSearch) {
      fetchLocations();
    }

    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
    };
    // Note: callers must pass a stable `locationTypes` reference (e.g. a
    // module-level constant) to avoid a re-fetch loop.
  }, [debouncedSearch, locationType, locationTypes, countryCode, open, preferredLocations]);

  const handleSelect = useCallback((location: Location) => {
    setSelectedLocation(location);
    onChange(location.location_code);
    setOpen(false);
    setSearch('');
  }, [onChange]);

  const handleOpenChange = useCallback((open: boolean) => {
    setOpen(open);
    if (!open) {
      setSearch('');
      setHasSearched(false);
    }
  }, []);

  const getLocationTypeColor = (type: string) => {
    switch (type) {
      case 'PORT':
        return 'bg-blue-100 text-blue-800';
      case 'AIRPORT':
        return 'bg-sky-100 text-sky-800';
      case 'RAIL':
        return 'bg-amber-100 text-amber-800';
      case 'CITY':
        return 'bg-green-100 text-green-800';
      case 'BORDER':
        return 'bg-red-100 text-red-800';
      case 'DEPOT':
        return 'bg-purple-100 text-purple-800';
      default:
        return 'bg-muted text-foreground';
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          aria-required={required}
          className={cn(
            "w-full justify-between",
            !selectedLocation && "text-muted-foreground",
            className
          )}
          disabled={disabled}
        >
          {selectedLocation ? (
            <div className="flex items-center gap-2 truncate">
              <MapPin className="h-3 w-3 shrink-0" />
              <span className="font-medium">{selectedLocation.location_code}</span>
              <span className="text-muted-foreground truncate">
                - {selectedLocation.city_name || selectedLocation.description}
              </span>
            </div>
          ) : (
            <span>{placeholder}</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Type to search locations..."
            value={search}
            onValueChange={setSearch}
          />
          <CommandList>
            {isLoading ? (
              <div className="flex items-center justify-center py-6">
                <Loader2 className="h-4 w-4 animate-spin" />
                <span className="ml-2 text-sm text-muted-foreground">Searching...</span>
              </div>
            ) : locations.length === 0 ? (
              <CommandEmpty>
                {debouncedSearch
                  ? "No locations found."
                  : "No locations available."}
              </CommandEmpty>
            ) : (
              <>
                {preferredLocations.length > 0 && !debouncedSearch && (
                  <CommandGroup heading="Preferred Locations">
                    {locations.map((location) => {
                      const isPreferred = preferredLocations.some(
                        p => p.location_code === location.location_code
                      );
                      return (
                        <CommandItem
                          key={location.id}
                          value={location.location_code}
                          onSelect={() => handleSelect(location)}
                          className="flex items-center justify-between py-2"
                        >
                          <div className="flex items-start gap-2 flex-1 min-w-0">
                            <Check
                              className={cn(
                                "mt-0.5 h-4 w-4 shrink-0",
                                selectedLocation?.location_code === location.location_code
                                  ? "opacity-100"
                                  : "opacity-0"
                              )}
                            />
                            <div className="flex flex-col gap-1 min-w-0">
                              <div className="flex items-center gap-2">
                                <span className="font-medium">{location.location_code}</span>
                                <Badge 
                                  variant="secondary" 
                                  className={cn("text-xs", getLocationTypeColor(location.location_type))}
                                >
                                  {location.location_type}
                                </Badge>
                                {isPreferred && (
                                  <Badge variant="outline" className="text-xs">
                                    Preferred
                                  </Badge>
                                )}
                              </div>
                              <div className="text-sm text-muted-foreground truncate">
                                {location.city_name || location.description}
                                {location.country && (
                                  <span className="ml-1">
                                    ({location.country.country_code})
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </CommandItem>
                      );
                    })}
                  </CommandGroup>
                )}
                {debouncedSearch && (
                  <CommandGroup heading="Search Results">
                    {locations.map((location) => (
                      <CommandItem
                        key={location.id}
                        value={location.location_code}
                        onSelect={() => handleSelect(location)}
                        className="flex items-center justify-between py-2"
                      >
                        <div className="flex items-start gap-2 flex-1 min-w-0">
                          <Check
                            className={cn(
                              "mt-0.5 h-4 w-4 shrink-0",
                              selectedLocation?.location_code === location.location_code
                                ? "opacity-100"
                                : "opacity-0"
                            )}
                          />
                          <div className="flex flex-col gap-1 min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-medium">{location.location_code}</span>
                              <Badge 
                                variant="secondary" 
                                className={cn("text-xs", getLocationTypeColor(location.location_type))}
                              >
                                {location.location_type}
                              </Badge>
                            </div>
                            <div className="text-sm text-muted-foreground truncate">
                              {location.city_name || location.description}
                              {location.country && (
                                <span className="ml-1">
                                  ({location.country.country_code})
                                </span>
                              )}
                            </div>
                          </div>
                        </div>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                )}
                {/* TRZ-524: a search shows up to 50 matches; say so when there are more, so none is silently hidden. */}
                {debouncedSearch && totalCount > locations.length && (
                  <div
                    className="border-t px-3 py-2 text-xs text-muted-foreground"
                    data-test="location-search-more-matches"
                  >
                    Showing {locations.length} of {totalCount} matches. Type more to narrow the search.
                  </div>
                )}
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}