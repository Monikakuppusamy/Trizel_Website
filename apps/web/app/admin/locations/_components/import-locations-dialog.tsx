'use client';

import { useState, useTransition } from 'react';
import Papa from 'papaparse';

import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import { FileUp, Download, AlertCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';

import { importLocationsAction, importUnlocodeBatchAction as importUnlocodeAction } from '../_lib/server/location-actions';
import { parseUnlocodeCSV } from '../_lib/utils/unlocode-parser';

export function ImportLocationsDialog() {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [importType, setImportType] = useState<'standard' | 'unlocode'>('standard');

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
    }
  };

  const handleImport = () => {
    if (!file) {
      toast.error('Please select a file');
      return;
    }

    if (importType === 'unlocode') {
      // Handle UNLOCODE format
      const reader = new FileReader();
      reader.onload = async (event) => {
        const text = event.target?.result as string;
        
        startTransition(async () => {
          try {
            const result = await (importUnlocodeAction as any)({
              csvContent: text
            });

            if (result.success) {
              const message = `Imported: ${result.data?.countries_imported || 0} countries, ${result.data?.locations_imported || 0} new locations, ${result.data?.locations_updated || 0} updated locations`;
              toast.success(message);

              if (result.data?.errors && result.data.errors.length > 0) {
                console.warn('Import errors:', result.data.errors);
                toast.warning(`Import completed with ${result.data.errors.length} errors. Check console for details.`);
              }
              
              setOpen(false);
              setFile(null);
              // Refresh the page to show new data
              window.location.reload();
            } else {
              toast.error(result.error || 'Failed to import UNLOCODE data');
            }
          } catch (error) {
            console.error('Import error:', error);
            toast.error('Failed to import UNLOCODE file');
          }
        });
      };
      reader.readAsText(file);
    } else {
      // Handle standard CSV format
      Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: (results) => {
          startTransition(async () => {
            try {
              // Transform the parsed data to match the expected schema
              const locations = results.data.map((row: any) => ({
                location_code: String(row.location_code || ''),
                description: String(row.description || ''),
                location_type: String(row.location_type || ''),
                city_name: String(row.city_name || ''),
                state_province: row.state_province ? String(row.state_province) : undefined,
                country_code: String(row.country_code || ''),
                latitude: row.latitude ? String(row.latitude) : undefined,
                longitude: row.longitude ? String(row.longitude) : undefined,
                is_active: row.is_active ? String(row.is_active) : undefined,
              }));

              const result = await importLocationsAction({
                locations,
              });
              
              if (result.success) {
                toast.success(`Successfully imported ${result.count} locations`);
                setOpen(false);
                setFile(null);
                // Refresh the page to show new data
                window.location.reload();
              } else {
                toast.error(result.error || 'Failed to import locations');
              }
            } catch (_error) {
              toast.error('Failed to parse CSV file');
            }
          });
        },
        error: (error) => {
          toast.error(`CSV parsing error: ${error.message}`);
        },
      });
    }
  };

  const downloadTemplate = () => {
    const template = [
      {
        location_code: 'CNSHA',
        description: 'Shanghai Port',
        location_type: 'PORT',
        city_name: 'Shanghai',
        state_province: '',
        country_code: 'CN',  // 2-letter ISO code
        latitude: '31.2304',
        longitude: '121.4737',
        is_active: 'TRUE',
      },
      {
        location_code: 'USLAX',
        description: 'Los Angeles Port',
        location_type: 'PORT',
        city_name: 'Los Angeles',
        state_province: 'CA',
        country_code: 'US',  // 2-letter ISO code
        latitude: '33.7361',
        longitude: '-118.2921',
        is_active: 'TRUE',
      },
      {
        location_code: 'SGSIN',
        description: 'Singapore Changi Airport',
        location_type: 'AIRPORT',
        city_name: 'Singapore',
        state_province: '',
        country_code: 'SG',  // 2-letter ISO code
        latitude: '1.3644',
        longitude: '103.9915',
        is_active: 'TRUE',
      },
    ];

    const csv = Papa.unparse(template);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', 'locations_template.csv');
    link.style.visibility = 'hidden';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <FileUp className="mr-2 h-4 w-4" />
          Import
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle>Import Locations</DialogTitle>
          <DialogDescription>
            Upload a CSV file to import multiple locations at once. Supports both standard CSV and UN/LOCODE format.
          </DialogDescription>
        </DialogHeader>
        
        <div className="space-y-4 py-4">
          <div className="space-y-2">
            <Label>Import Format</Label>
            <RadioGroup value={importType} onValueChange={(value) => setImportType(value as 'standard' | 'unlocode')}>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="standard" id="standard" />
                <Label htmlFor="standard" className="font-normal cursor-pointer">
                  Standard CSV (Simple format with headers)
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="unlocode" id="unlocode" />
                <Label htmlFor="unlocode" className="font-normal cursor-pointer">
                  UN/LOCODE CSV (Official UN format)
                </Label>
              </div>
            </RadioGroup>
          </div>

          <div className="space-y-2">
            <Label htmlFor="file">CSV File</Label>
            <Input
              id="file"
              type="file"
              accept=".csv"
              onChange={handleFileChange}
              disabled={isPending}
            />
            {importType === 'standard' ? (
              <p className="text-sm text-muted-foreground">
                The CSV should include: location_code, description, location_type, 
                city_name, state_province, country_code, latitude, longitude, is_active
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                Upload a UN/LOCODE CSV file (e.g., 2024-2-UNLOCODE-CodeListPart1.csv).
                The file will be parsed according to UN/EDIFACT standards.
              </p>
            )}
          </div>
          
          {importType === 'standard' && (
            <div className="flex items-center gap-2">
              <Button
                variant="link"
                size="sm"
                onClick={downloadTemplate}
                className="p-0 h-auto"
              >
                <Download className="mr-2 h-4 w-4" />
                Download Template
              </Button>
            </div>
          )}
          
          {importType === 'unlocode' && (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                <strong>UN/LOCODE Format:</strong> The system will automatically parse country headers, 
                location codes, coordinates (DDMM format), and function codes to determine location types.
                Countries will use 2-letter ISO codes (US, CN, DE, etc.).
              </AlertDescription>
            </Alert>
          )}
          
          <div className="rounded-lg border p-3 bg-muted/50">
            <h4 className="text-sm font-medium mb-2">Valid Location Types:</h4>
            <p className="text-sm text-muted-foreground">
              PORT, AIRPORT, RAIL, CITY, BORDER, DEPOT, WAREHOUSE, FACTORY
            </p>
            {importType === 'unlocode' && (
              <p className="text-sm text-muted-foreground mt-1">
                <strong>Auto-detected from function codes:</strong> Position 1=Port, 4=Airport, 2=Rail, 8=Border
              </p>
            )}
          </div>
        </div>
        
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleImport} disabled={!file || isPending}>
            {isPending ? 'Importing...' : 'Import Locations'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}