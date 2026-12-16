'use client';

import { useEffect, useRef, useState } from 'react';
import { Search, X } from 'lucide-react';
import { Input } from '@kit/ui/input';
import { Button } from '@kit/ui/button';

interface ShipmentSearchBarProps {
  value: string;
  onSearchChange: (value: string) => void;
  placeholder?: string;
}

export function ShipmentSearchBar({
  value,
  onSearchChange,
  placeholder = 'Search by PO #, shipment #, or container...',
}: ShipmentSearchBarProps) {
  const [inputValue, setInputValue] = useState(value);
  const isFirstRender = useRef(true);

  // Sync if parent resets search externally
  useEffect(() => {
    setInputValue(value);
  }, [value]);

  // 300ms debounce — skip on first render to prevent initial flash
  useEffect(() => {
    if (isFirstRender.current) {
      isFirstRender.current = false;
      return;
    }

    const timer = setTimeout(() => {
      onSearchChange(inputValue);
    }, 300);
    return () => clearTimeout(timer);
  }, [inputValue, onSearchChange]);

  return (
    <div className="relative flex-1">
      <Search className="text-muted-foreground absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
      <Input
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
        placeholder={placeholder}
        className="pl-9 pr-9"
        data-test="shipment-search-input"
      />
      {inputValue && (
        <Button
          variant="ghost"
          size="sm"
          className="absolute right-1 top-1/2 h-6 w-6 -translate-y-1/2 p-0"
          onClick={() => {
            setInputValue('');
            onSearchChange('');
          }}
          data-test="shipment-search-clear"
        >
          <X className="h-3 w-3" />
        </Button>
      )}
    </div>
  );
}
