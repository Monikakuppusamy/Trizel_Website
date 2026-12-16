'use client';

import { useState } from 'react';
import Papa from 'papaparse';

import { Button } from '@kit/ui/button';
import { toast } from '@kit/ui/sonner';
import { Download } from 'lucide-react';

import { exportLocations } from '../_lib/server/location-actions';

export function ExportLocationsButton() {
  const [isExporting, setIsExporting] = useState(false);

  const handleExport = async () => {
    setIsExporting(true);
    
    try {
      const locations = await exportLocations();
      
      if (locations.length === 0) {
        toast.error('No locations to export');
        return;
      }
      
      const csv = Papa.unparse(locations);
      const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      
      const fileName = `locations_export_${new Date().toISOString().split('T')[0]}.csv`;
      
      link.setAttribute('href', url);
      link.setAttribute('download', fileName);
      link.style.visibility = 'hidden';
      
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      
      toast.success(`Exported ${locations.length} locations`);
    } catch (_error) {
      toast.error('Failed to export locations');
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Button
      variant="outline"
      onClick={handleExport}
      disabled={isExporting}
    >
      <Download className="mr-2 h-4 w-4" />
      {isExporting ? 'Exporting...' : 'Export'}
    </Button>
  );
}