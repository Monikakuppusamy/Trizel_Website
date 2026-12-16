'use client';

import { useState, useTransition } from 'react';
import { Upload, Download, FileText } from 'lucide-react';
import * as XLSX from 'xlsx';

import { Button } from '@kit/ui/button';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@kit/ui/dialog';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { toast } from '@kit/ui/sonner';
import { bulkImportCarriersAction } from '../_lib/carriers-actions';

interface CarrierRow {
  carrier_code: string;
  carrier_name: string;
  description?: string;
}

export function ImportCarriersDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [previewData, setPreviewData] = useState<CarrierRow[]>([]);
  const [fileName, setFileName] = useState<string>('');

  const downloadTemplate = () => {
    const template = [
      {
        carrier_code: 'MAEU',
        carrier_name: 'Maersk Line',
        description: 'Global container shipping company',
      },
      {
        carrier_code: 'EMC',
        carrier_name: 'Evergreen Marine',
        description: 'Taiwanese container transportation and shipping company',
      },
      {
        carrier_code: 'ONE',
        carrier_name: 'Ocean Network Express',
        description: 'Japanese container shipping company',
      },
    ];
    const ws = XLSX.utils.json_to_sheet(template);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Carriers Template');
    XLSX.writeFile(wb, 'carriers-template.xlsx');
  };

  const handleFileUpload = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setFileName(file.name);
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const data = new Uint8Array(e.target?.result as ArrayBuffer);
        const workbook = XLSX.read(data, { type: 'array' });
        const sheetName = workbook.SheetNames[0];
        if (!sheetName) {
          throw new Error('No sheets found in the Excel file');
        }
        const worksheet = workbook.Sheets[sheetName];
        if (!worksheet) {
          throw new Error('Worksheet not found');
        }
        const jsonData = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet);
        // Validate and transform data
        const seenCodes = new Set<string>();
        const transformedData: CarrierRow[] = jsonData.map((row, index) => {
          const carrierCode = String(row.carrier_code || row['Carrier Code'] || row['carrier_code'] || '').trim();
          const carrierName = String(row.carrier_name || row['Carrier Name'] || row['carrierName'] || '').trim();
          const description = String(row.description || row['Description'] || row['description'] || '').trim();
          if (!carrierCode) {
            throw new Error(`Missing carrier code at row ${index + 2}`);
          }
          if (!carrierName) {
            throw new Error(`Missing carrier name at row ${index + 2}`);
          }
          if (seenCodes.has(carrierCode)) {
            throw new Error(`Duplicate carrier code '${carrierCode}' at row ${index + 2}`);
          }
          seenCodes.add(carrierCode);
          return {
            carrier_code: carrierCode,
            carrier_name: carrierName,
            description,
          };
        });
        setPreviewData(transformedData);
      } catch (error) {
        toast.error(`Error reading file: ${error instanceof Error ? error.message : 'Unknown error'}`);
        setPreviewData([]);
        setFileName('');
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const handleImport = () => {
    if (previewData.length === 0) {
      toast.error('No data to import');
      return;
    }
    startTransition(async () => {
      try {
        // Process in batches to avoid payload size limits
        const BATCH_SIZE = 5000; // Send 5000 records at a time
        const totalBatches = Math.ceil(previewData.length / BATCH_SIZE);
        let totalImported = 0;
        let totalSkipped = 0;
        let currentToastId: string | number | undefined;
        
        for (let i = 0; i < previewData.length; i += BATCH_SIZE) {
          const batch = previewData.slice(i, i + BATCH_SIZE);
          const batchNumber = Math.floor(i / BATCH_SIZE) + 1;
          
          // Dismiss previous toast and show new progress
          if (currentToastId) {
            toast.dismiss(currentToastId);
          }
          currentToastId = toast.loading(`Processing batch ${batchNumber} of ${totalBatches}...`);
          
          try {
            const result = await bulkImportCarriersAction({ carriers: batch });
            // Parse the message to get counts
            const importMatch = result.message?.match(/imported (\d+)/);
            const skipMatch = result.message?.match(/(\d+) duplicates/);
            if (importMatch?.[1]) totalImported += parseInt(importMatch[1]);
            if (skipMatch?.[1]) totalSkipped += parseInt(skipMatch[1]);
          } catch (batchError) {
            // Dismiss loading toast before showing error
            if (currentToastId) {
              toast.dismiss(currentToastId);
              currentToastId = undefined;
            }
            toast.error(`Batch ${batchNumber} failed: ${batchError instanceof Error ? batchError.message : 'Unknown error'}`);
          }
        }
        
        // Dismiss final loading toast
        if (currentToastId) {
          toast.dismiss(currentToastId);
        }
        
        // Show final result
        let message = `Successfully imported ${totalImported} carriers`;
        if (totalSkipped > 0) {
          message += ` (${totalSkipped} duplicates skipped)`;
        }
        toast.success(message);
        
        setOpen(false);
        setPreviewData([]);
        setFileName('');
      } catch (error) {
        toast.error(`Import failed: ${error instanceof Error ? error.message : 'Unknown error'}`);
      }
    });
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Upload className="h-4 w-4 mr-2" />
          Import CSV/Excel
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl w-full sm:max-w-2xl md:max-w-3xl lg:max-w-4xl max-h-[90vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>Import Carriers</DialogTitle>
        </DialogHeader>
        <div className="space-y-6 flex-1 flex flex-col overflow-hidden">
          {/* Template Download */}
          <div className="flex items-center justify-between p-4 border rounded-lg">
            <div className="flex items-center space-x-2">
              <FileText className="h-5 w-5 text-blue-500" />
              <div>
                <p className="font-medium">Download Template</p>
                <p className="text-sm text-muted-foreground">
                  Get a sample Excel file with the correct format
                </p>
              </div>
            </div>
            <Button variant="outline" onClick={downloadTemplate}>
              <Download className="h-4 w-4 mr-2" />
              Download Template
            </Button>
          </div>
          {/* File Upload */}
          <div className="space-y-2">
            <Label htmlFor="file-upload">Upload CSV or Excel File</Label>
            <Input
              id="file-upload"
              type="file"
              accept=".csv,.xlsx,.xls"
              onChange={handleFileUpload}
            />
            {fileName && (
              <p className="text-sm text-muted-foreground">
                Selected: {fileName}
              </p>
            )}
          </div>
          {/* File Format Info */}
          <Alert>
            <AlertDescription>
              <strong>Required columns:</strong> carrier_code, carrier_name, description (optional)
              <br />
              <strong>Supported formats:</strong> CSV, Excel (.xlsx, .xls)
              <br />
              <strong>Note:</strong> Duplicate carrier codes in the file will be rejected. Multiple carriers can have the same name as long as their codes are different.
            </AlertDescription>
          </Alert>
          {/* Preview Data */}
          {previewData.length > 0 && (
            <div className="space-y-2 flex-1 flex flex-col min-h-0">
              <h3 className="font-medium">Preview ({previewData.length} rows)</h3>
              <div className="border rounded-lg overflow-hidden flex-1 min-h-0">
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-muted">
                      <tr>
                        <th className="text-left p-2 border-b">Carrier Code</th>
                        <th className="text-left p-2 border-b">Carrier Name</th>
                        <th className="text-left p-2 border-b">Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewData.slice(0, 100).map((row, index) => (
                        <tr key={index} className="border-b">
                          <td className="p-2">{row.carrier_code}</td>
                          <td className="p-2">{row.carrier_name}</td>
                          <td className="p-2">{row.description}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {previewData.length > 100 && (
                  <div className="p-2 text-sm text-muted-foreground bg-muted">
                    ... and {previewData.length - 100} more rows
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
        {/* Action Buttons pinned to bottom */}
        <div className="flex justify-end space-x-2 pt-4 border-t bg-background sticky bottom-0 left-0 right-0 z-10">
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button 
            onClick={handleImport} 
            disabled={pending || previewData.length === 0}
          >
            {pending ? 'Importing...' : `Import ${previewData.length} Carriers`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
} 