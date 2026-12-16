'use client';

import { useState, useMemo } from 'react';
import { Check, ChevronsUpDown, X } from 'lucide-react';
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
import { cn } from '@kit/ui/cn';
import type { Carrier } from '../_lib/types';

interface CarrierMultiSelectProps {
  carriers: Carrier[];
  selectedCarrierIds: string[];
  onSelectionChange: (carrierIds: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function CarrierMultiSelect({
  carriers,
  selectedCarrierIds,
  onSelectionChange,
  placeholder = "Select carriers",
  disabled = false,
}: CarrierMultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');


  // Filter carriers based on search
  const filteredCarriers = useMemo(() => {
    return carriers.filter((carrier) => {
      if (!carrier || !carrier.id || carrier.id.trim() === '') return false;
      
      if (searchValue) {
        const search = searchValue.toLowerCase();
        return carrier.carrier_name.toLowerCase().includes(search);
      }
      
      return true;
    });
  }, [carriers, searchValue]);

  const selectedCarriers = carriers.filter(carrier => 
    selectedCarrierIds.includes(carrier.id)
  );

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
          <Command>
            <CommandInput 
              placeholder="Search carriers..." 
              value={searchValue}
              onValueChange={setSearchValue}
            />
            <CommandList>
              <CommandEmpty>No carriers found.</CommandEmpty>
              <CommandGroup>
                {filteredCarriers.map((carrier) => (
                  <CommandItem
                    key={carrier.id}
                    value={carrier.carrier_name}
                    onSelect={(currentValue) => {
                      toggleCarrier(carrier.id);
                    }}
                    className="cursor-pointer"
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        selectedCarrierIds.includes(carrier.id) ? "opacity-100" : "opacity-0"
                      )}
                    />
                    {carrier.carrier_name}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {selectedCarriers.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {selectedCarriers.map((carrier) => (
            <Badge key={carrier.id} variant="secondary" className="pr-1">
              {carrier.carrier_name}
              <Button
                variant="ghost"
                size="icon"
                className="h-4 w-4 ml-1 hover:bg-transparent"
                onClick={() => removeCarrier(carrier.id)}
                disabled={disabled}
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