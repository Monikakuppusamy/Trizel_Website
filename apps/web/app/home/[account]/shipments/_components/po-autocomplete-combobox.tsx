'use client';

import { useEffect, useState } from 'react';

import { Check, ChevronsUpDown, Loader2 } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@kit/ui/command';
import { cn } from '@kit/ui/cn';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { toast } from '@kit/ui/sonner';
import { useDebounce } from '@kit/ui/use-debounce';

import { searchPurchaseOrdersAction } from '../../purchase-orders/_lib/server/po-actions';
import type { PoSearchResult } from '../../purchase-orders/_lib/po-schemas';

interface PoAutocompleteComboboxProps {
  accountId: string;
  value: string; // current po_number text
  selectedPoId: string | null; // UUID if user picked a PO from list, null if free-text
  onValueChange: (poNumber: string, poId: string | null) => void;
  disabled?: boolean;
  // Phase 46 D-12 — when true, empty state hides the free-text fallback so the mapping/resolution view requires a real PO selection.
  mappingMode?: boolean;
}

export function PoAutocompleteCombobox({
  accountId,
  value,
  selectedPoId,
  onValueChange,
  disabled,
  mappingMode = false,
}: PoAutocompleteComboboxProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<PoSearchResult[]>([]);
  const [isLoading, setIsLoading] = useState(false);

const debouncedSearch = useDebounce(search, 300);
const shouldSearch = debouncedSearch.length >= 2;

// Show empty when search is too short — computed during render, no effect needed
const displayedResults = shouldSearch ? results : [];

useEffect(() => {
  if (!shouldSearch) return;

  let cancelled = false;

  Promise.resolve()
    .then(() => { if (!cancelled) setIsLoading(true); })
    .then(() => searchPurchaseOrdersAction({ accountId, query: debouncedSearch }))
    .then((data) => {
      if (!cancelled) setResults(data ?? []);
    })
    .catch((err) => {
      if (cancelled) return;
      // Phase 46 D-12 / UAT Test 5 — silent empty state in mappingMode (UX contract);
      // log for observability instead of toasting. Non-mapping callers (e.g. create-shipment-dialog)
      // keep the original toast.
      if (mappingMode) {
        // eslint-disable-next-line no-console
        console.error('PoAutocompleteCombobox: search failed in mappingMode', err);
      } else {
        toast.error('Could not load POs. Your typed value will be saved.');
      }
      setResults([]);
    })
    .finally(() => {
      if (!cancelled) setIsLoading(false);
    });

  return () => { cancelled = true; };
}, [shouldSearch, debouncedSearch, accountId, mappingMode]);
    
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn('w-full justify-between', !value && 'text-muted-foreground')}
          disabled={disabled}
          data-test="po-autocomplete-combobox"
        >
          <span className="truncate">{value || 'Search PO number...'}</span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search PO number..."
            value={search}
            onValueChange={setSearch}
          />
          {search.length > 0 && search.length < 2 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Type at least 2 characters to search
            </p>
          ) : isLoading ? (
            <div className="flex items-center justify-center py-6">
              <Loader2 className="h-4 w-4 animate-spin" />
            </div>
          ) : (
            <CommandList>
              <CommandEmpty>
                <div className="flex flex-col items-center gap-2 py-2">
                  <span className="text-sm text-muted-foreground">No active POs found</span>
                  {!mappingMode && search.length >= 2 && (
                    <button
                      type="button"
                      className="text-sm underline-offset-4 hover:underline"
                      onClick={() => {
                        onValueChange(search, null);
                        setOpen(false);
                      }}
                    >
                      Use &apos;{search}&apos; as free text
                    </button>
                  )}
                </div>
              </CommandEmpty>
              <CommandGroup>
                {displayedResults.map((result) => (
                  <CommandItem
                    key={result.id}
                    value={result.id}
                    onSelect={() => {
                      onValueChange(result.po_number, result.id);
                      setOpen(false);
                    }}
                  >
                    <Check
                      className={cn(
                        'mr-2 h-4 w-4',
                        selectedPoId === result.id ? 'opacity-100' : 'opacity-0',
                      )}
                    />
                    {result.po_number} —{' '}
                    {result.store_name ?? result.country ?? 'Unknown'}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
