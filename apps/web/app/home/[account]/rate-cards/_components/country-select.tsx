'use client';

import { useState, useEffect, useCallback } from 'react';
import { Check, ChevronsUpDown, Globe, X } from 'lucide-react';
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
import { getCountries } from '../_lib/server/location-search-actions';

interface Country {
  id: string;
  country_code: string;
  country_name: string;
}

interface CountrySelectProps {
  value?: string;
  onChange: (value: string | null) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  allowClear?: boolean;
}

export function CountrySelect({
  value,
  onChange,
  placeholder = "Select country...",
  disabled = false,
  className,
  allowClear = true,
}: CountrySelectProps) {
  const [open, setOpen] = useState(false);
  const [countries, setCountries] = useState<Country[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);

  // Load countries on first open
  useEffect(() => {
    if (open && !hasLoaded) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Loading state for async data fetch
      setIsLoading(true);
      getCountries()
        .then((data) => {
          setCountries(data);
          setHasLoaded(true);
        })
        .catch(console.error)
        .finally(() => setIsLoading(false));
    }
  }, [open, hasLoaded]);

  const selectedCountry = countries.find(c => c.country_code === value);

  const handleSelect = useCallback((country: Country) => {
    onChange(country.country_code);
    setOpen(false);
  }, [onChange]);

  const handleClear = useCallback((e: React.MouseEvent) => {
    e.stopPropagation();
    onChange(null);
  }, [onChange]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            "w-full justify-between",
            !selectedCountry && "text-muted-foreground",
            className
          )}
          disabled={disabled}
        >
          {selectedCountry ? (
            <div className="flex items-center gap-2 truncate">
              <Globe className="h-3 w-3 shrink-0" />
              <span className="font-medium">{selectedCountry.country_code}</span>
              <span className="text-muted-foreground truncate">
                - {selectedCountry.country_name}
              </span>
            </div>
          ) : (
            <span>{placeholder}</span>
          )}
          <div className="flex items-center gap-1">
            {allowClear && selectedCountry && (
              <X
                className="h-4 w-4 shrink-0 opacity-50 hover:opacity-100"
                onClick={handleClear}
              />
            )}
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
          </div>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search countries..." />
          <CommandList>
            {isLoading ? (
              <div className="flex items-center justify-center py-6">
                <span className="text-sm text-muted-foreground">Loading...</span>
              </div>
            ) : countries.length === 0 ? (
              <CommandEmpty>No countries found.</CommandEmpty>
            ) : (
              <CommandGroup>
                {countries.map((country) => (
                  <CommandItem
                    key={country.id}
                    value={`${country.country_code} ${country.country_name}`}
                    onSelect={() => handleSelect(country)}
                    className="flex items-center justify-between py-2"
                  >
                    <div className="flex items-center gap-2">
                      <Check
                        className={cn(
                          "h-4 w-4 shrink-0",
                          value === country.country_code ? "opacity-100" : "opacity-0"
                        )}
                      />
                      <span className="font-medium">{country.country_code}</span>
                      <span className="text-muted-foreground">
                        {country.country_name}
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
  );
}
