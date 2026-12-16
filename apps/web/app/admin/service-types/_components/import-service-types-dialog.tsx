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

import { bulkImportServiceTypesAction } from '../_lib/service-types-actions';

interface ServiceTypeRow {
  service_type: string;
  description?: string;
}

export function ImportServiceTypesDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [previewData, setPreviewData] = useState<ServiceTypeRow[]>([]);
  const [fileName, setFileName] = useState<string>('');

  const downloadTemplate = () => {
    const template = [
      {
        service_type: 'Ocean Freight',
        description: 'Full Container Load and Less than Container Load ocean freight services'
      },
      {
        service_type: 'Air Freight',
        description: 'Air cargo transportation services'
      },
      {
        service_type: 'Rail Freight',
        description: 'Rail transportation services'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(template);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Service Types Template');
    XLSX.writeFile(wb, 'service-types-template.xlsx');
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
        const transformedData: ServiceTypeRow[] = jsonData.map((row, index) => {
          const serviceType = String(row.service_type || row['Service Type'] || row['service_type'] || '').trim();
          const description = String(row.description || row['Description'] || row['description'] || '').trim();

          if (!serviceType) {
            throw new Error(`Missing service type at row ${index + 2}`);
          }

          return {
            service_type: serviceType,
            description: description || undefined,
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
        const result = await bulkImportServiceTypesAction({ serviceTypes: previewData });
        toast.success(result.message || 'Service types imported successfully');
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
          <DialogTitle>Import Service Types</DialogTitle>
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
              <strong>Required columns:</strong> service_type
              <br />
              <strong>Optional columns:</strong> description
              <br />
              <strong>Supported formats:</strong> CSV, Excel (.xlsx, .xls)
              <br />
              <strong>Note:</strong> Duplicate service types will be skipped automatically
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
                        <th className="text-left p-2 border-b">Service Type</th>
                        <th className="text-left p-2 border-b">Description</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewData.slice(0, 100).map((row, index) => (
                        <tr key={index} className="border-b">
                          <td className="p-2">{row.service_type}</td>
                          <td className="p-2">{row.description || '-'}</td>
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
            {pending ? 'Importing...' : `Import ${previewData.length} Service Types`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
} 