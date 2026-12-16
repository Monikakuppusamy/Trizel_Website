'use client';

import { useState } from 'react';
import { Check, ChevronsUpDown } from 'lucide-react';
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
import { Popover, PopoverContent, PopoverTrigger } from '@kit/ui/popover';
import type { LspFilterOption } from '../_lib/server/shipment-scope';

interface ShipmentLspFilterProps {
  options: LspFilterOption[];
  value: string; // selected vendor_relationship_id, '' = All LSPs
  onChange: (value: string) => void;
}

/**
 * Single-select, searchable LSP filter for the shipment list. Options are the
 * account's vendor relationships (see getLspFilterOptions) — selecting one
 * filters the list to shipments shared with that LSP.
 */
export function ShipmentLspFilter({
  options,
  value,
  onChange,
}: ShipmentLspFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const filteredOptions = options.filter((lsp) =>
    lsp.name.toLowerCase().includes(search.toLowerCase()),
  );
  const selected = options.find((lsp) => lsp.id === value);

  const handleSelect = (id: string) => {
    onChange(id === value ? '' : id);
    setOpen(false);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between font-normal"
          data-test="filter-lsp"
        >
          <span
            className={cn('truncate', !selected && 'text-muted-foreground')}
          >
            {selected ? selected.name : 'All LSPs'}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[280px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search LSPs..."
            value={search}
            onValueChange={setSearch}
            data-test="filter-lsp-search"
          />
          {/* CommandList, not ScrollArea — see shipment-assignee-select.tsx. */}
          <CommandList className="max-h-[260px]">
            <CommandEmpty>No LSP found.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="__all__" onSelect={() => handleSelect('')}>
                <Check
                  className={cn(
                    'mr-2 h-4 w-4',
                    !value ? 'opacity-100' : 'opacity-0',
                  )}
                />
                All LSPs
              </CommandItem>
              {filteredOptions.map((lsp) => (
                <CommandItem
                  key={lsp.id}
                  value={lsp.id}
                  onSelect={() => handleSelect(lsp.id)}
                >
                  <Check
                    className={cn(
                      'mr-2 h-4 w-4',
                      value === lsp.id ? 'opacity-100' : 'opacity-0',
                    )}
                  />
                  <span className="truncate">{lsp.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
