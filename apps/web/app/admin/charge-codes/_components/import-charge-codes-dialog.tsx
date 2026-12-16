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

import { bulkImportChargeCodesAction } from '../_lib/charge-codes-actions';

interface ChargeCodeRow {
  charge_code: number;
  charge_name: string;
  description: string;
  segment: string;
  category: string;
}

export function ImportChargeCodesDialog() {
  const [open, setOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const [previewData, setPreviewData] = useState<ChargeCodeRow[]>([]);
  const [fileName, setFileName] = useState<string>('');

  const downloadTemplate = () => {
    const template = [
      {
        charge_code: 1001,
        charge_name: 'Cargo Rehandling',
        description: 'Ocean Freight - Basic',
        segment: 'Ocean',
        category: 'Freight'
      },
      {
        charge_code: 1002,
        charge_name: 'Fuel Surcharge',
        description: 'Ocean Freight - Fuel Surcharge',
        segment: 'Ocean',
        category: 'Surcharge'
      },
      {
        charge_code: 2001,
        charge_name: 'Air Freight',
        description: 'Air Freight - Basic',
        segment: 'Air',
        category: 'Freight'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(template);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Charge Codes Template');
    XLSX.writeFile(wb, 'charge-codes-template.xlsx');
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
        const transformedData: ChargeCodeRow[] = jsonData.map((row, index) => {
          const chargeCode = parseInt(String(row.charge_code || row['Charge Code'] || row['charge_code']));
          const chargeName = String(row.charge_name || row['Charge Name'] || row['chargeName'] || '').trim();
          const description = String(row.description || row['Description'] || row['description'] || '').trim();
          const segment = String(row.segment || row['Segment'] || row['segment'] || '').trim();
          const category = String(row.category || row['Category'] || row['category'] || '').trim();

          if (isNaN(chargeCode) || chargeCode <= 0) {
            throw new Error(`Invalid charge code at row ${index + 2}: ${row.charge_code}`);
          }
          if (!chargeName) {
            throw new Error(`Missing charge name at row ${index + 2}`);
          }
          if (!description) {
            throw new Error(`Missing description at row ${index + 2}`);
          }
          if (!segment) {
            throw new Error(`Missing segment at row ${index + 2}`);
          }
          if (!category) {
            throw new Error(`Missing category at row ${index + 2}`);
          }

          return {
            charge_code: chargeCode,
            charge_name: chargeName,
            description,
            segment,
            category,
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
        const result = await bulkImportChargeCodesAction({ chargeCodes: previewData });
        toast.success(result.message || 'Charge codes imported successfully');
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
          <DialogTitle>Import Charge Codes</DialogTitle>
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
              <strong>Required columns:</strong> charge_code, charge_name, description, segment, category
              <br />
              <strong>Supported formats:</strong> CSV, Excel (.xlsx, .xls)
              <br />
              <strong>Note:</strong> Duplicate charge codes will be skipped automatically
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
                        <th className="text-left p-2 border-b">Charge Code</th>
                        <th className="text-left p-2 border-b">Charge Name</th>
                        <th className="text-left p-2 border-b">Description</th>
                        <th className="text-left p-2 border-b">Segment</th>
                        <th className="text-left p-2 border-b">Category</th>
                      </tr>
                    </thead>
                    <tbody>
                      {previewData.slice(0, 100).map((row, index) => (
                        <tr key={index} className="border-b">
                          <td className="p-2">{row.charge_code}</td>
                          <td className="p-2">{row.charge_name}</td>
                          <td className="p-2">{row.description}</td>
                          <td className="p-2">{row.segment}</td>
                          <td className="p-2">{row.category}</td>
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
            {pending ? 'Importing...' : `Import ${previewData.length} Charge Codes`}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
} 