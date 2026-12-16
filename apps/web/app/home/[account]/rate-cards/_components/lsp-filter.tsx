'use client';

import { useState, useEffect } from 'react';
import { Check, ChevronsUpDown, Building2 } from 'lucide-react';
import { cn } from '@kit/ui/cn';
import { Button } from '@kit/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
} from '@kit/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { Badge } from '@kit/ui/badge';
import { ScrollArea } from '@kit/ui/scroll-area';

interface LSPOption {
  id: string;
  name: string;
  picture_url?: string;
  rate_card_count?: number;
}

interface LSPFilterProps {
  lspOptions: LSPOption[];
  selectedLSPs: string[];
  onLSPChange: (lspIds: string[]) => void;
  className?: string;
}

export function LSPFilter({
  lspOptions,
  selectedLSPs,
  onLSPChange,
  className
}: LSPFilterProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');

  // Filter LSP options based on search
  const filteredOptions = lspOptions.filter(lsp =>
    lsp.name.toLowerCase().includes(searchValue.toLowerCase())
  );

  const handleSelect = (lspId: string) => {
    if (selectedLSPs.includes(lspId)) {
      onLSPChange(selectedLSPs.filter(id => id !== lspId));
    } else {
      onLSPChange([...selectedLSPs, lspId]);
    }
  };

  const handleClearAll = () => {
    onLSPChange([]);
  };

  const selectedCount = selectedLSPs.length;
  const totalCount = lspOptions.length;

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn("justify-between", className)}
        >
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4" />
            <span>
              {selectedCount === 0
                ? "All LSPs"
                : selectedCount === 1
                ? lspOptions.find(lsp => lsp.id === selectedLSPs[0])?.name || "1 LSP"
                : `${selectedCount} LSPs`}
            </span>
          </div>
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[300px] p-0">
        <Command>
          <CommandInput 
            placeholder="Search LSPs..." 
            value={searchValue}
            onValueChange={setSearchValue}
          />
          <ScrollArea className="h-[300px]">
            <CommandEmpty>No LSP found.</CommandEmpty>
            <CommandGroup>
              {selectedCount > 0 && (
                <CommandItem
                  value="clear-all"
                  onSelect={handleClearAll}
                  className="justify-between"
                >
                  <span className="text-muted-foreground">Clear selection</span>
                  <Badge variant="outline" className="text-xs">
                    {selectedCount} selected
                  </Badge>
                </CommandItem>
              )}
              {filteredOptions.map((lsp) => (
                <CommandItem
                  key={lsp.id}
                  value={lsp.id}
                  onSelect={() => handleSelect(lsp.id)}
                  className="justify-between"
                >
                  <div className="flex items-center gap-2">
                    <div
                      className={cn(
                        "mr-2 h-4 w-4 rounded-sm border border-primary",
                        selectedLSPs.includes(lsp.id)
                          ? "bg-primary text-primary-foreground"
                          : "opacity-50 [&_svg]:invisible"
                      )}
                    >
                      <Check className={cn("h-4 w-4")} />
                    </div>
                    {lsp.picture_url && (
                      <img
                        src={lsp.picture_url}
                        alt={lsp.name}
                        className="h-6 w-6 rounded-full object-cover"
                      />
                    )}
                    <span>{lsp.name}</span>
                  </div>
                  {lsp.rate_card_count && (
                    <Badge variant="secondary" className="text-xs">
                      {lsp.rate_card_count}
                    </Badge>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </ScrollArea>
        </Command>
      </PopoverContent>
    </Popover>
  );
}