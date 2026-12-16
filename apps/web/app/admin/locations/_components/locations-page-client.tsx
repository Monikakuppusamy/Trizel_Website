'use client';

import { useState, useEffect, useTransition, useCallback } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Search, Loader2 } from 'lucide-react';
import { Input } from '@kit/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { Button } from '@kit/ui/button';
import { useDebounce } from '@kit/ui/use-debounce';
import { LocationsTable } from './locations-table';
import { CreateLocationDialog } from './create-location-dialog';
import { ImportLocationsDialogEnhanced } from './import-locations-dialog-enhanced';
import { ExportLocationsButton } from './export-locations-button';
import type { GetLocationsResult } from '../_lib/server/location-actions';

interface LocationsPageClientProps {
  initialData: GetLocationsResult;
  countries: any[];
}

export function LocationsPageClient({ initialData, countries }: LocationsPageClientProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  
  // Get initial values from URL or defaults
  const initialPage = parseInt(searchParams.get('page') || '1');
  const initialPageSize = parseInt(searchParams.get('pageSize') || '20');
  const initialSearch = searchParams.get('search') || '';
  
  const [page, setPage] = useState(initialPage);
  const [pageSize, setPageSize] = useState(initialPageSize);
  const [search, setSearch] = useState(initialSearch);
  const [data, setData] = useState(initialData);
  
  const debouncedSearch = useDebounce(search, 300);
  
  // Update URL when parameters change
  const updateURL = useCallback((newPage: number, newPageSize: number, newSearch: string) => {
    const params = new URLSearchParams();
    if (newPage !== 1) params.set('page', newPage.toString());
    if (newPageSize !== 20) params.set('pageSize', newPageSize.toString());
    if (newSearch) params.set('search', newSearch);
    
    const queryString = params.toString();
    const url = queryString ? `?${queryString}` : '';
    
    startTransition(() => {
      router.push(`/admin/locations${url}`, { scroll: false });
    });
  }, [router]);
  
  // Handle search change
  useEffect(() => {
    if (debouncedSearch !== initialSearch) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Resetting page on search change is intentional
      setPage(1); // Reset to first page when searching
      updateURL(1, pageSize, debouncedSearch);
    }
  }, [debouncedSearch, pageSize, initialSearch, updateURL]);
  
  // Handle page size change
  const handlePageSizeChange = (newPageSize: string) => {
    const size = parseInt(newPageSize);
    setPageSize(size);
    setPage(1); // Reset to first page when changing page size
    updateURL(1, size, search);
  };
  
  // Handle page change
  const handlePageChange = (newPage: number) => {
    setPage(newPage);
    updateURL(newPage, pageSize, search);
  };
  
  // Update data when URL changes (server will revalidate with new params)
  useEffect(() => {
    if (initialData) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- Sync state from props is intentional
      setData(initialData);
    }
  }, [initialData]);
  
  const totalPages = data.totalPages;
  const showingFrom = (data.page - 1) * data.pageSize + 1;
  const showingTo = Math.min(data.page * data.pageSize, data.totalCount);
  
  return (
    <div className="space-y-6">
      {/* Header Section */}
      <div className="flex justify-between items-start">
        <div>
          <h2 className="text-xl font-semibold">Locations</h2>
          <p className="text-sm text-muted-foreground">
            Manage locations following UN/LOCODE standards for freight operations
          </p>
        </div>
      </div>

      {/* Search and Controls */}
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-4 flex-1">
          <div className="relative flex-1 max-w-md">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search by location code, city, or description..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="pl-9"
            />
            {isPending && (
              <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin" />
            )}
          </div>
          <Select value={pageSize.toString()} onValueChange={handlePageSizeChange}>
            <SelectTrigger className="w-[130px]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="20">20 per page</SelectItem>
              <SelectItem value="50">50 per page</SelectItem>
              <SelectItem value="100">100 per page</SelectItem>
            </SelectContent>
          </Select>
        </div>
        
        <div className="flex gap-2">
          <ExportLocationsButton />
          <ImportLocationsDialogEnhanced />
          <CreateLocationDialog countries={countries} />
        </div>
      </div>
      
      {/* Results Summary */}
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <div>
          Showing {showingFrom} to {showingTo} of {data.totalCount} locations
        </div>
        {isPending && <span>Loading...</span>}
      </div>
      
      {/* Table */}
      <LocationsTable 
        locations={data.locations} 
        countries={countries}
      />
      
      {/* Pagination Controls */}
      {totalPages > 1 && (
        <div className="border-t pt-6 pb-8">
          <div className="flex items-center justify-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(1)}
              disabled={data.page === 1 || isPending}
            >
              First
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(data.page - 1)}
              disabled={data.page === 1 || isPending}
            >
              Previous
            </Button>
            
            {/* Page numbers */}
            <div className="flex items-center gap-1">
              {Array.from({ length: Math.min(5, totalPages) }, (_, i) => {
                let pageNum;
                if (totalPages <= 5) {
                  pageNum = i + 1;
                } else if (data.page <= 3) {
                  pageNum = i + 1;
                } else if (data.page >= totalPages - 2) {
                  pageNum = totalPages - 4 + i;
                } else {
                  pageNum = data.page - 2 + i;
                }
                
                if (pageNum < 1 || pageNum > totalPages) return null;
                
                return (
                  <Button
                    key={pageNum}
                    variant={pageNum === data.page ? "default" : "outline"}
                    size="sm"
                    onClick={() => handlePageChange(pageNum)}
                    disabled={isPending}
                    className="min-w-[40px]"
                  >
                    {pageNum}
                  </Button>
                );
              })}
            </div>
            
            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(data.page + 1)}
              disabled={data.page === totalPages || isPending}
            >
              Next
            </Button>
            <Button
              variant="outline"
              size="sm"
              onClick={() => handlePageChange(totalPages)}
              disabled={data.page === totalPages || isPending}
            >
              Last
            </Button>
          </div>
          
          {/* Page info */}
          <div className="text-center text-sm text-muted-foreground mt-4">
            Page {data.page} of {totalPages}
          </div>
        </div>
      )}
    </div>
  );
}