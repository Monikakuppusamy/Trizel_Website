'use client';

import { useState, useCallback, useEffect, useRef } from 'react';
import { Check, Globe, Search, X } from 'lucide-react';
import { cn } from '@kit/ui/cn';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

const MAX_SELECTIONS = 50;

interface Country {
  country_code: string;
  country_name: string;
}

interface CountryTagMultiSelectProps {
  values: string[];
  onChange: (values: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  label?: string;
}

export function CountryTagMultiSelect({
  values,
  onChange,
  placeholder = 'Search and add countries...',
  disabled = false,
  className,
  label,
}: CountryTagMultiSelectProps) {
  const [search, setSearch] = useState('');
  const [countries, setCountries] = useState<Country[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const supabase = useSupabase();

  // Load all countries once
  useEffect(() => {
    supabase
      .from('countries')
      .select('country_code, country_name')
      .order('country_name')
      .then(({ data }) => {
        if (data) setCountries(data);
      });
  }, [supabase]);

  // Close dropdown when clicking outside
  useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const filteredCountries = countries.filter(
    (c) =>
      c.country_name.toLowerCase().includes(search.toLowerCase()) ||
      c.country_code.toLowerCase().includes(search.toLowerCase()),
  );

  const addCountry = useCallback(
    (code: string) => {
      if (values.length >= MAX_SELECTIONS) return;
      if (!values.includes(code)) {
        onChange([...values, code]);
      }
    },
    [values, onChange],
  );

  const removeCountry = useCallback(
    (code: string) => {
      onChange(values.filter((v) => v !== code));
    },
    [values, onChange],
  );

  const getCountryName = useCallback(
    (code: string) => {
      return countries.find((c) => c.country_code === code)?.country_name ?? code;
    },
    [countries],
  );

  const atLimit = values.length >= MAX_SELECTIONS;

  return (
    <div className={cn('space-y-2', className)} ref={containerRef}>
      {label && (
        <label className="text-sm font-medium text-foreground">{label}</label>
      )}

      {values.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {values.map((code) => (
            <Badge
              key={code}
              variant="secondary"
              className="gap-1 pl-2 pr-1 py-0.5 text-xs"
            >
              <Globe className="h-3 w-3 shrink-0" />
              {code} — {getCountryName(code)}
              {!disabled && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    removeCountry(code);
                  }}
                  className="ml-0.5 rounded-full p-0.5 hover:bg-muted"
                >
                  <X className="h-3 w-3" />
                </button>
              )}
            </Badge>
          ))}
        </div>
      )}

      <div className="relative">
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setShowDropdown(true);
            }}
            onFocus={() => setShowDropdown(true)}
            placeholder={atLimit ? `Maximum ${MAX_SELECTIONS} reached` : placeholder}
            disabled={disabled || atLimit}
            className="pl-9 text-sm"
          />
        </div>

        {showDropdown && search.length > 0 && (
          <div className="absolute z-50 mt-1 w-full rounded-md border bg-popover shadow-md max-h-60 overflow-y-auto">
            {filteredCountries.length === 0 && (
              <div className="py-4 text-center text-sm text-muted-foreground">
                No countries found
              </div>
            )}

            {filteredCountries.slice(0, 50).map((country) => {
              const isSelected = values.includes(country.country_code);
              return (
                <button
                  key={country.country_code}
                  type="button"
                  disabled={isSelected}
                  className={cn(
                    'flex w-full items-center gap-2 px-3 py-2 text-left text-sm hover:bg-accent transition-colors',
                    isSelected && 'opacity-50 cursor-not-allowed bg-muted'
                  )}
                  onClick={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    if (!isSelected) {
                      addCountry(country.country_code);
                    }
                  }}
                >
                  <Check
                    className={cn(
                      'h-4 w-4 shrink-0',
                      isSelected ? 'opacity-100 text-primary' : 'opacity-0',
                    )}
                  />
                  <span>
                    {country.country_code} — {country.country_name}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {values.length > 0 && (
        <p className="text-xs text-muted-foreground">
          {values.length}/{MAX_SELECTIONS} selected
        </p>
      )}
    </div>
  );
}
