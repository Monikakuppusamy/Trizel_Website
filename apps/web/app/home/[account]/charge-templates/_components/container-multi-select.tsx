'use client';

import { useState, useCallback } from 'react';
import { Check, ChevronsUpDown, Package, X } from 'lucide-react';
import { cn } from '@kit/ui/cn';
import { Button } from '@kit/ui/button';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '@kit/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { Badge } from '@kit/ui/badge';
import { Checkbox } from '@kit/ui/checkbox';

interface ContainerType {
  id: string;
  container_type: string;
}

interface ContainerSize {
  id: string;
  size_code: string;
  container_size: string;
}

interface ContainerMultiSelectProps {
  containerTypes: ContainerType[];
  containerSizes: ContainerSize[];
  selectedTypeIds: string[];
  selectedSizeIds: string[];
  onTypeChange: (typeIds: string[]) => void;
  onSizeChange: (sizeIds: string[]) => void;
  disabled?: boolean;
  className?: string;
}

export function ContainerMultiSelect({
  containerTypes,
  containerSizes,
  selectedTypeIds,
  selectedSizeIds,
  onTypeChange,
  onSizeChange,
  disabled = false,
  className,
}: ContainerMultiSelectProps) {
  const [open, setOpen] = useState(false);

  const toggleType = useCallback((typeId: string) => {
    if (selectedTypeIds.includes(typeId)) {
      onTypeChange(selectedTypeIds.filter(id => id !== typeId));
    } else {
      onTypeChange([...selectedTypeIds, typeId]);
    }
  }, [selectedTypeIds, onTypeChange]);

  const toggleSize = useCallback((sizeId: string) => {
    if (selectedSizeIds.includes(sizeId)) {
      onSizeChange(selectedSizeIds.filter(id => id !== sizeId));
    } else {
      onSizeChange([...selectedSizeIds, sizeId]);
    }
  }, [selectedSizeIds, onSizeChange]);

  const clearAll = useCallback(() => {
    onTypeChange([]);
    onSizeChange([]);
  }, [onTypeChange, onSizeChange]);

  const selectedCount = selectedTypeIds.length + selectedSizeIds.length;
  const selectedTypeNames = containerTypes
    .filter(t => selectedTypeIds.includes(t.id))
    .map(t => t.container_type.toUpperCase());
  const selectedSizeNames = containerSizes
    .filter(s => selectedSizeIds.includes(s.id))
    .map(s => s.size_code);

  // Group sizes by type name pattern (if available in size_code or container_size)
  const getDisplaySummary = () => {
    if (selectedCount === 0) return null;

    const parts: string[] = [];
    if (selectedTypeNames.length > 0) {
      parts.push(selectedTypeNames.length <= 2
        ? selectedTypeNames.join(', ')
        : `${selectedTypeNames.length} types`);
    }
    if (selectedSizeNames.length > 0) {
      parts.push(selectedSizeNames.length <= 3
        ? selectedSizeNames.join(', ')
        : `${selectedSizeNames.length} sizes`);
    }
    return parts.join(' | ');
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className={cn(
            "w-full justify-between min-h-[44px]",
            selectedCount === 0 && "text-muted-foreground",
            className
          )}
          disabled={disabled}
        >
          <div className="flex items-center gap-2 flex-1 min-w-0">
            <Package className="h-4 w-4 shrink-0" />
            {selectedCount > 0 ? (
              <div className="flex items-center gap-2 flex-wrap">
                <span className="truncate">{getDisplaySummary()}</span>
                <Badge variant="secondary" className="shrink-0">
                  {selectedCount}
                </Badge>
              </div>
            ) : (
              <span>Select containers (optional)</span>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {selectedCount > 0 && (
              <X
                className="h-4 w-4 opacity-50 hover:opacity-100"
                onClick={(e) => {
                  e.stopPropagation();
                  clearAll();
                }}
              />
            )}
            <ChevronsUpDown className="h-4 w-4 opacity-50" />
          </div>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[350px] p-0" align="start">
        <Command>
          <CommandInput placeholder="Search containers..." />
          <CommandList className="max-h-[300px]">
            <CommandEmpty>No containers found.</CommandEmpty>

            {containerTypes.length > 0 && (
              <CommandGroup heading="Container Types">
                {containerTypes.map((type) => (
                  <CommandItem
                    key={type.id}
                    value={type.container_type}
                    onSelect={() => toggleType(type.id)}
                    className="flex items-center gap-2 py-2"
                  >
                    <Checkbox
                      checked={selectedTypeIds.includes(type.id)}
                      className="pointer-events-none"
                    />
                    <span className="font-medium uppercase">
                      {type.container_type}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}

            {containerTypes.length > 0 && containerSizes.length > 0 && (
              <CommandSeparator />
            )}

            {containerSizes.length > 0 && (
              <CommandGroup heading="Container Sizes">
                {containerSizes.map((size) => (
                  <CommandItem
                    key={size.id}
                    value={`${size.size_code} ${size.container_size}`}
                    onSelect={() => toggleSize(size.id)}
                    className="flex items-center gap-2 py-2"
                  >
                    <Checkbox
                      checked={selectedSizeIds.includes(size.id)}
                      className="pointer-events-none"
                    />
                    <span className="font-medium">{size.size_code}</span>
                    <span className="text-muted-foreground text-sm">
                      {size.container_size}
                    </span>
                  </CommandItem>
                ))}
              </CommandGroup>
            )}
          </CommandList>

          {selectedCount > 0 && (
            <div className="border-t p-2">
              <Button
                variant="ghost"
                size="sm"
                className="w-full text-xs"
                onClick={clearAll}
              >
                Clear all selections
              </Button>
            </div>
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
}
