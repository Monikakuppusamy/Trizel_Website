'use client';

import { useState } from 'react';

import { Plus, Search } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';

import type { Currency } from '../_lib/server/currency-actions';
import { AddCurrencyDialog } from './add-currency-dialog';
import { CurrenciesTable } from './currencies-table';

interface CurrenciesPageClientProps {
  currencies: Currency[];
}

export function CurrenciesPageClient({
  currencies,
}: CurrenciesPageClientProps) {
  const [search, setSearch] = useState('');
  const [isAddOpen, setIsAddOpen] = useState(false);

  const filtered = currencies.filter(
    (c) =>
      c.currency_code.toLowerCase().includes(search.toLowerCase()) ||
      (c.description ?? '').toLowerCase().includes(search.toLowerCase()),
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm">
          <Search className="text-muted-foreground absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2" />
          <Input
            placeholder="Search currencies..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
            data-test="currency-search-input"
          />
        </div>

        <Button onClick={() => setIsAddOpen(true)} data-test="add-currency-button">
          <Plus className="mr-2 h-4 w-4" />
          Add Currency
        </Button>
      </div>

      <CurrenciesTable currencies={filtered} />

      <AddCurrencyDialog open={isAddOpen} onOpenChange={setIsAddOpen} />
    </div>
  );
}
