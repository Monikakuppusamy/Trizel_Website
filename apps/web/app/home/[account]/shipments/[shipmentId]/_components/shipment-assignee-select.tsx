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
import type { ShipmentAssignableOption } from '../_lib/server/shipment-comment-actions';

interface ShipmentAssigneeSelectProps {
  options: ShipmentAssignableOption[];
  value: { kind: 'user' | 'account'; id: string } | null;
  onChange: (value: { kind: 'user' | 'account'; id: string } | null) => void;
}

function encode(option: ShipmentAssignableOption): string {
  return `${option.kind}:${option.id}`;
}

/**
 * Single-select, searchable assignee combobox for shipment comments. Options
 * are grouped into the account's own Team Members and its LSP/vendor
 * partners (see getShipmentAssignableUsersAction) — mirrors the invoice task
 * system's assignee grouping.
 */
export function ShipmentAssigneeSelect({
  options,
  value,
  onChange,
}: ShipmentAssigneeSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const filtered = options.filter((o) =>
    o.name.toLowerCase().includes(search.toLowerCase()),
  );
  const team = filtered.filter((o) => o.group === 'team');
  const lsp = filtered.filter((o) => o.group === 'lsp');

  const selected = value
    ? options.find((o) => o.kind === value.kind && o.id === value.id)
    : undefined;

  const handleSelect = (option: ShipmentAssignableOption | null) => {
    onChange(option ? { kind: option.kind, id: option.id } : null);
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
          data-test="comment-assignee-select"
        >
          <span
            className={cn('truncate', !selected && 'text-muted-foreground')}
          >
            {selected ? selected.name : 'Unassigned'}
          </span>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[280px] p-0" align="start">
        <Command shouldFilter={false}>
          <CommandInput
            placeholder="Search people..."
            value={search}
            onValueChange={setSearch}
            data-test="comment-assignee-search"
          />
          {/*
            CommandList, not ScrollArea. ScrollArea's Root only had a max-height,
            and its Viewport is h-full — a percentage height against an
            indefinite height resolves to auto, so the viewport grew to the full
            list and never scrolled while Root's overflow-hidden clipped it. The
            list rendered and could not be scrolled or selected from.
          */}
          <CommandList className="max-h-[280px]">
            <CommandEmpty>No match found.</CommandEmpty>
            <CommandGroup>
              <CommandItem value="__unassigned__" onSelect={() => handleSelect(null)}>
                <Check
                  className={cn('mr-2 h-4 w-4', !value ? 'opacity-100' : 'opacity-0')}
                />
                Unassigned
              </CommandItem>
            </CommandGroup>
            {team.length > 0 && (
              <CommandGroup heading="Team Members">
                {team.map((option) => (
                  <CommandItem
                    key={encode(option)}
                    value={encode(option)}
                    onSelect={() => handleSelect(option)}
                  >
                    <Check
                      className={cn(
                        'mr-2 h-4 w-4',
                        value?.kind === option.kind && value.id === option.id
                          ? 'opacity-100'
                          : 'opacity-0',
                      )}
                    />
                    <span className="truncate">{option.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
            {lsp.length > 0 && (
              <CommandGroup heading="LSP Partners">
                {lsp.map((option) => (
                  <CommandItem
                    key={encode(option)}
                    value={encode(option)}
                    onSelect={() => handleSelect(option)}
                  >
                    <Check
                      className={cn(
                        'mr-2 h-4 w-4',
                        value?.kind === option.kind && value.id === option.id
                          ? 'opacity-100'
                          : 'opacity-0',
                      )}
                    />
                    <span className="truncate">{option.name}</span>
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
