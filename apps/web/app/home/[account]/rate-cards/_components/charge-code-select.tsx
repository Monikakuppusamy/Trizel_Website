'use client';

import { useState, useMemo } from 'react';
import { Check, ChevronsUpDown, Search } from 'lucide-react';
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
import { cn } from '@kit/ui/cn';
import type { ChargeCode } from '../_lib/types';

interface ExistingCharge {
  chargeCodeId: string;
  uom?: string;
  chargeName?: string;
}

interface ChargeCodeSelectProps {
  chargeCodes: ChargeCode[];
  selectedChargeCodeId?: string;
  existingCharges: ExistingCharge[];
  currentUom?: string;
  onSelect: (chargeCode: ChargeCode | null) => void;
  placeholder?: string;
  disabled?: boolean;
}

export function ChargeCodeSelect({
  chargeCodes,
  selectedChargeCodeId,
  existingCharges,
  currentUom,
  onSelect,
  placeholder = "Select charge code",
  disabled = false,
}: ChargeCodeSelectProps) {
  const [open, setOpen] = useState(false);
  const [searchValue, setSearchValue] = useState('');

  // Find if this is the "Other" charge code
  const isOtherChargeCode = (chargeCode: ChargeCode) => {
    return chargeCode.charge_code === 9999 || String(chargeCode.charge_code) === '9999';
  };

  // Filter out already used charge codes and apply search
  const availableChargeCodes = useMemo(() => {
    return chargeCodes.filter((code) => {
      // Skip invalid entries
      if (!code || !code.id) return false;
      
      // Include the currently selected code even if it's in the existing list
      if (code.id === selectedChargeCodeId) return true;
      
      // Check if this charge code + UOM combination is already used
      const isUsed = existingCharges.some(existing => {
        // For "Other" charges, check by charge name
        if (isOtherChargeCode(code) && existing.chargeCodeId === code.id) {
          // "Other" charges are always available (differentiated by name)
          return false;
        }
        
        // For standard charges, check by charge code ID + UOM
        return existing.chargeCodeId === code.id && 
               existing.uom === (currentUom || 'per unit');
      });
      
      if (isUsed) return false;
      
      // Apply search filter
      if (searchValue) {
        const search = searchValue.toLowerCase();
        const codeStr = (code.charge_code || '').toString().toLowerCase();
        const nameStr = (code.charge_name || '').toString().toLowerCase();
        return codeStr.includes(search) || nameStr.includes(search);
      }
      
      return true;
    });
  }, [chargeCodes, existingCharges, selectedChargeCodeId, searchValue, currentUom]);

  const selectedChargeCode = chargeCodes.find(code => code.id === selectedChargeCodeId);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          role="combobox"
          aria-expanded={open}
          className="w-full justify-between"
          disabled={disabled}
        >
          {selectedChargeCode ? (
            <span className="truncate">
              {selectedChargeCode.charge_code || 'Unknown'} - {selectedChargeCode.charge_name || 'No name'}
              {isOtherChargeCode(selectedChargeCode) && (
                <span className="text-xs text-muted-foreground ml-1">(Custom)</span>
              )}
            </span>
          ) : (
            <span className="text-muted-foreground">{placeholder}</span>
          )}
          <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[400px] p-0">
        <Command>
          <div className="flex items-center border-b px-3">
            <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
            <input
              className="flex h-11 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
              placeholder="Search charge codes..."
              value={searchValue}
              onChange={(e) => setSearchValue(e.target.value)}
            />
          </div>
          <CommandList>
            {availableChargeCodes.length === 0 ? (
              <div className="py-6 text-center text-sm">
                {searchValue ? 'No charge codes found.' : 'All charge codes are already in use for the selected UOM.'}
              </div>
            ) : (
              <CommandGroup>
                {availableChargeCodes.map((code) => (
                  <CommandItem
                    key={code.id}
                    value={code.id}
                    onSelect={() => {
                      if (code.id === selectedChargeCodeId) {
                        onSelect(null);
                      } else {
                        onSelect(code);
                      }
                      setOpen(false);
                      setSearchValue('');
                    }}
                  >
                    <Check
                      className={cn(
                        "mr-2 h-4 w-4",
                        selectedChargeCodeId === code.id ? "opacity-100" : "opacity-0"
                      )}
                    />
                    <div className="flex-1">
                      <div className="font-medium">
                        {code.charge_code || 'Unknown Code'}
                        {isOtherChargeCode(code) && (
                          <span className="text-xs text-muted-foreground ml-1">(Custom - Use charge name)</span>
                        )}
                      </div>
                      <div className="text-sm text-muted-foreground">{code.charge_name || 'No name'}</div>
                      <div className="text-xs text-muted-foreground">
                        Segment: {code.segment || 'N/A'}
                      </div>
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