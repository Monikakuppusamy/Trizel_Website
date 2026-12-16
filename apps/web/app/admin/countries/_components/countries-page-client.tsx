'use client';

import { useState } from 'react';

import { useRouter, useSearchParams } from 'next/navigation';

import { Plus, Upload, Download } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { toast } from '@kit/ui/sonner';

import { CountriesTable } from './countries-table';
import { CreateCountryDialog } from './create-country-dialog';
import { ImportCountriesDialog } from './import-countries-dialog';
import { exportCountries } from '../_lib/server/country-actions';
import type { GetCountriesResult } from '../_lib/server/country-actions';

interface CountriesPageClientProps {
  initialData: GetCountriesResult;
}

export function CountriesPageClient({ initialData }: CountriesPageClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [searchValue, setSearchValue] = useState(searchParams.get('search') || '');

  const handleSearch = (value: string) => {
    setSearchValue(value);
    const params = new URLSearchParams(searchParams.toString());
    if (value) {
      params.set('search', value);
      params.set('page', '1'); // Reset to first page on search
    } else {
      params.delete('search');
    }
    router.push(`/admin/countries?${params.toString()}`);
  };

  const handlePageChange = (page: number) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set('page', page.toString());
    router.push(`/admin/countries?${params.toString()}`);
  };

  const handleExport = async () => {
    try {
      const data = await exportCountries();

      if (data.length === 0) {
        toast.info('No countries to export');
        return;
      }

      // Create CSV content
      const headers = ['country_code', 'country_name'];
      const csvContent = [
        headers.join(','),
        ...data.map(row =>
          headers.map(header => {
            const value = row[header as keyof typeof row] || '';
            // Escape quotes and wrap in quotes if contains comma
            const escaped = String(value).replace(/"/g, '""');
            return escaped.includes(',') ? `"${escaped}"` : escaped;
          }).join(',')
        )
      ].join('\n');

      // Download the file
      const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `countries_export_${new Date().toISOString().split('T')[0]}.csv`;
      link.click();
      URL.revokeObjectURL(link.href);

      toast.success('Countries exported successfully');
    } catch (error) {
      toast.error('Failed to export countries');
      console.error('Export error:', error);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex-1 max-w-sm">
          <Input
            placeholder="Search by code or name..."
            value={searchValue}
            onChange={(e) => handleSearch(e.target.value)}
            data-test="countries-search-input"
          />
        </div>

        <div className="flex gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleExport}
            data-test="countries-export-button"
          >
            <Download className="mr-2 h-4 w-4" />
            Export
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setIsImportOpen(true)}
            data-test="countries-import-button"
          >
            <Upload className="mr-2 h-4 w-4" />
            Import
          </Button>

          <Button
            size="sm"
            onClick={() => setIsCreateOpen(true)}
            data-test="countries-add-button"
          >
            <Plus className="mr-2 h-4 w-4" />
            Add Country
          </Button>
        </div>
      </div>

      {/* Countries Table */}
      <CountriesTable
        countries={initialData.countries}
        totalCount={initialData.totalCount}
        page={initialData.page}
        pageSize={initialData.pageSize}
        totalPages={initialData.totalPages}
        onPageChange={handlePageChange}
      />

      {/* Dialogs */}
      <CreateCountryDialog
        open={isCreateOpen}
        onOpenChange={setIsCreateOpen}
      />

      <ImportCountriesDialog
        open={isImportOpen}
        onOpenChange={setIsImportOpen}
      />
    </div>
  );
}
