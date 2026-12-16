'use client';

import { useState, useTransition, useRef } from 'react';

import { Upload, FileText, AlertCircle, CheckCircle2 } from 'lucide-react';

import { Alert, AlertDescription } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { toast } from '@kit/ui/sonner';

import { importCountriesAction } from '../_lib/server/country-actions';

interface ImportCountriesDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface ParsedCountry {
  country_code: string;
  country_name: string;
}

export function ImportCountriesDialog({
  open,
  onOpenChange,
}: ImportCountriesDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [parsedData, setParsedData] = useState<ParsedCountry[]>([]);
  const [parseError, setParseError] = useState<string | null>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileSelect = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setFileName(file.name);
    setParseError(null);

    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const text = e.target?.result as string;
        const lines = text.split('\n').filter((line) => line.trim());

        if (lines.length < 2) {
          setParseError('CSV file must have a header row and at least one data row');
          setParsedData([]);
          return;
        }

        // Parse header
        const headerLine = lines[0];
        if (!headerLine) {
          setParseError('CSV file is empty');
          setParsedData([]);
          return;
        }
        const headers = headerLine.split(',').map((h) => h.trim().toLowerCase());
        const codeIndex = headers.findIndex((h) => h === 'country_code' || h === 'code');
        const nameIndex = headers.findIndex((h) => h === 'country_name' || h === 'name');

        if (codeIndex === -1 || nameIndex === -1) {
          setParseError('CSV must have "country_code" and "country_name" columns');
          setParsedData([]);
          return;
        }

        // Parse data rows
        const countries: ParsedCountry[] = [];
        for (let i = 1; i < lines.length; i++) {
          const line = lines[i];
          if (!line) continue;
          const values = line.split(',').map((v) => v.trim().replace(/^"|"$/g, ''));
          const code = values[codeIndex];
          const name = values[nameIndex];

          if (code && name && code.length >= 2 && code.length <= 3) {
            countries.push({
              country_code: code.toUpperCase(),
              country_name: name,
            });
          }
        }

        if (countries.length === 0) {
          setParseError('No valid countries found in CSV');
          setParsedData([]);
          return;
        }

        setParsedData(countries);
      } catch (error) {
        setParseError('Failed to parse CSV file');
        setParsedData([]);
      }
    };

    reader.readAsText(file);
  };

  const handleImport = () => {
    if (parsedData.length === 0) return;

    startTransition(async () => {
      const result = await importCountriesAction({ countries: parsedData });

      if (result.success) {
        const message = result.skipped && result.skipped > 0
          ? `Imported ${result.count} countries. ${result.skipped} skipped (already exist).`
          : `Imported ${result.count} countries successfully.`;
        toast.success(message);
        handleClose();
      } else {
        toast.error(result.error || 'Failed to import countries');
      }
    });
  };

  const handleClose = () => {
    setParsedData([]);
    setParseError(null);
    setFileName(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Import Countries</DialogTitle>
          <DialogDescription>
            Upload a CSV file with country codes and names. The file should have
            columns: <code>country_code</code> and <code>country_name</code>.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* File Upload Area */}
          <div
            className="border-2 border-dashed rounded-lg p-6 text-center cursor-pointer hover:border-primary transition-colors"
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".csv"
              className="hidden"
              onChange={handleFileSelect}
              data-test="import-countries-file-input"
            />
            {fileName ? (
              <div className="flex items-center justify-center gap-2">
                <FileText className="h-5 w-5 text-primary" />
                <span className="text-sm font-medium">{fileName}</span>
              </div>
            ) : (
              <div className="space-y-2">
                <Upload className="h-8 w-8 mx-auto text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Click to upload or drag and drop
                </p>
                <p className="text-xs text-muted-foreground">CSV files only</p>
              </div>
            )}
          </div>

          {/* Error Alert */}
          {parseError && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{parseError}</AlertDescription>
            </Alert>
          )}

          {/* Success Preview */}
          {parsedData.length > 0 && (
            <Alert>
              <CheckCircle2 className="h-4 w-4 text-green-600" />
              <AlertDescription>
                Found {parsedData.length} valid countries to import.
              </AlertDescription>
            </Alert>
          )}

          {/* Preview Table */}
          {parsedData.length > 0 && (
            <div className="max-h-48 overflow-y-auto border rounded-md">
              <table className="w-full text-sm">
                <thead className="bg-muted sticky top-0">
                  <tr>
                    <th className="px-3 py-2 text-left">Code</th>
                    <th className="px-3 py-2 text-left">Name</th>
                  </tr>
                </thead>
                <tbody>
                  {parsedData.slice(0, 10).map((country, index) => (
                    <tr key={index} className="border-t">
                      <td className="px-3 py-2 font-mono">{country.country_code}</td>
                      <td className="px-3 py-2">{country.country_name}</td>
                    </tr>
                  ))}
                  {parsedData.length > 10 && (
                    <tr className="border-t">
                      <td colSpan={2} className="px-3 py-2 text-center text-muted-foreground">
                        ... and {parsedData.length - 10} more
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* CSV Template Info */}
          <div className="text-xs text-muted-foreground bg-muted p-3 rounded-md">
            <p className="font-medium mb-1">CSV Format Example:</p>
            <code className="block">
              country_code,country_name<br />
              USA,United States<br />
              GBR,United Kingdom<br />
              DEU,Germany
            </code>
          </div>
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={handleClose}
            disabled={isPending}
            data-test="import-countries-cancel-button"
          >
            Cancel
          </Button>
          <Button
            onClick={handleImport}
            disabled={isPending || parsedData.length === 0}
            data-test="import-countries-submit-button"
          >
            {isPending ? 'Importing...' : `Import ${parsedData.length} Countries`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
