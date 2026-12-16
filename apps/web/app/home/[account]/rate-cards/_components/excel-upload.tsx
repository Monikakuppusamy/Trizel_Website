'use client';

import { useState, useRef } from 'react';
import { Upload, FileSpreadsheet, AlertCircle, CheckCircle, X, Download } from 'lucide-react';
import * as XLSX from 'xlsx';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Badge } from '@kit/ui/badge';
import { Progress } from '@kit/ui/progress';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';

import { bulkImportRateCards, getAccountIdBySlug } from '../_lib/server/rate-card-actions';
import type { BulkImportRow } from '../_lib/types';

interface ExcelUploadProps {
  accountSlug: string;
  onUploadComplete?: () => void;
  userIsSuperAdmin?: boolean;
}

interface RateCardRow {
  rate_card_name: string;
  carrier_name: string;
  service_type: string;
  currency: string;
  origin_location: string;
  port_of_loading: string;
  port_of_discharge: string;
  delivery_location: string;
  charge_code: string;
  charge_name: string;
  amount: number;
  segment: string;
  transit_time_days?: number;
  description?: string;
  errors?: string[];
}

interface ValidationResult {
  isValid: boolean;
  errors: string[];
  warnings: string[];
  data: RateCardRow[];
}

export function ExcelUpload({ accountSlug, onUploadComplete, userIsSuperAdmin = false }: ExcelUploadProps) {
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [validationResult, setValidationResult] = useState<ValidationResult | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const validateRateCardData = (data: any[]): ValidationResult => {
    const errors: string[] = [];
    const warnings: string[] = [];
    const validatedData: RateCardRow[] = [];

    // Required columns
    const requiredColumns = [
      'rate_card_name',
      'carrier_name', 
      'service_type',
      'currency',
      'origin_location',
      'port_of_loading',
      'port_of_discharge',
      'delivery_location',
      'charge_code',
      'charge_name',
      'amount',
      'segment'
    ];

    // Check if we have data
    if (!data || data.length === 0) {
      errors.push('No data found in the file');
      return { isValid: false, errors, warnings, data: [] };
    }

    // Check if required columns exist
    const firstRow = data[0];
    const columns = Object.keys(firstRow);
    const missingColumns = requiredColumns.filter(col => !columns.includes(col));
    
    if (missingColumns.length > 0) {
      errors.push(`Missing required columns: ${missingColumns.join(', ')}`);
    }

    // Validate each row
    data.forEach((row, index) => {
      const rowNumber = index + 2; // +2 because Excel is 1-indexed and we skip header
      const rowErrors: string[] = [];

      // Check required fields
      requiredColumns.forEach(col => {
        if (!row[col] || String(row[col]).trim() === '') {
          rowErrors.push(`${col} is required`);
        }
      });

      // Validate specific fields
      if (row.amount && (isNaN(Number(row.amount)) || Number(row.amount) <= 0)) {
        rowErrors.push('Amount must be a positive number');
      }

      if (row.segment && !['ORG', 'PTP', 'DEST', 'MGMT'].includes(row.segment)) {
        rowErrors.push(`Invalid charge segment "${row.segment}". Must be Origin (ORG), Port-to-Port (PTP), Destination (DEST), or Management (MGMT).`);
      }

      if (row.transit_time_days && (isNaN(Number(row.transit_time_days)) || Number(row.transit_time_days) <= 0)) {
        rowErrors.push('Transit time must be a positive number');
      }

      // Add row to validated data with errors
      validatedData.push({
        ...row,
        amount: Number(row.amount) || 0,
        transit_time_days: row.transit_time_days ? Number(row.transit_time_days) : undefined,
        errors: rowErrors.length > 0 ? rowErrors.map(err => `Row ${rowNumber}: ${err}`) : undefined
      });

      // Add to global errors
      if (rowErrors.length > 0) {
        errors.push(...rowErrors.map(err => `Row ${rowNumber}: ${err}`));
      }
    });

    return {
      isValid: errors.length === 0,
      errors,
      warnings,
      data: validatedData
    };
  };

  const processFile = async (file: File) => {
    setIsProcessing(true);
    setUploadProgress(20);

    try {
      const buffer = await file.arrayBuffer();
      setUploadProgress(40);

      const workbook = XLSX.read(buffer, { type: 'buffer' });
      const sheetName = workbook.SheetNames[0];
      
      if (!sheetName) {
        throw new Error('No worksheets found in the file');
      }
      
      const worksheet = workbook.Sheets[sheetName];
      
      if (!worksheet) {
        throw new Error('Failed to read worksheet data');
      }
      
      setUploadProgress(60);

      // Convert to JSON with header row
      const jsonData = XLSX.utils.sheet_to_json(worksheet, {
        header: 1,
        defval: ''
      }) as any[][];

      // Get headers and data
      const headers = (jsonData[0] || []) as string[];
      const dataRows = jsonData.slice(1);

      // Convert to objects
      const data = dataRows.map((row: any[]) => {
        const obj: any = {};
        headers.forEach((header, index) => {
          obj[header.toLowerCase().replace(/ /g, '_')] = row[index] || '';
        });
        return obj;
      });

      setUploadProgress(80);

      // Validate the data
      const validation = validateRateCardData(data);
      setValidationResult(validation);

      setUploadProgress(100);
    } catch (error) {
      console.error('Error processing file:', error);
      setValidationResult({
        isValid: false,
        errors: ['Failed to process file. Please ensure it is a valid Excel/CSV file.'],
        warnings: [],
        data: []
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleFileSelect = (files: FileList | null) => {
    if (files && files[0]) {
      processFile(files[0]);
    }
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = e.dataTransfer.files;
    handleFileSelect(files);
  };

  const handleImport = async () => {
    if (!validationResult?.isValid || !validationResult.data) return;

    setIsUploading(true);
    try {
      // Get account ID
      const accountId = await getAccountIdBySlug(accountSlug);
      
      // Convert the validated data to the format expected by the server action
      const importRows: BulkImportRow[] = validationResult.data.map(row => ({
        rate_card_name: row.rate_card_name,
        carrier_name: row.carrier_name,
        service_type: row.service_type,
        currency: row.currency,
        origin_location: row.origin_location,
        port_of_loading: row.port_of_loading,
        port_of_discharge: row.port_of_discharge,
        delivery_location: row.delivery_location,
        charge_code: row.charge_code,
        charge_name: row.charge_name,
        amount: row.amount,
        segment: row.segment,
        transit_time_days: row.transit_time_days,
        description: row.description,
      }));

      // Call the server action
      const result = await bulkImportRateCards(accountId, importRows, userIsSuperAdmin);
      
      if (result.success) {
        alert(`Successfully imported ${result.imported} rate cards!`);
        if (result.errors.length > 0) {
          alert(`Import completed with ${result.errors.length} warnings.`);
        }
        setValidationResult(null);
        onUploadComplete?.();
      } else {
        const errorMessage = result.error || 'Failed to import rate cards';
        const errorDetails = result.errors.length > 0 ? `\n\nErrors:\n${result.errors.join('\n')}` : '';
        alert(`${errorMessage}${errorDetails}`);
      }
    } catch (error) {
      console.error('Error importing rate cards:', error);
      alert('Failed to import rate cards. Please try again.');
    } finally {
      setIsUploading(false);
    }
  };

  const downloadTemplate = (format: 'excel' | 'csv' = 'excel') => {
    // Create a sample template with updated charge codes
    const templateData = [
      {
        rate_card_name: 'ANLU China to Australia 2025',
        carrier_name: 'Ocean Freight Inc.',
        service_type: 'Ocean Freight',
        currency: 'USD',
        origin_location: 'CNSHA',
        port_of_loading: 'CNSHA',
        port_of_discharge: 'AUSYD',
        delivery_location: 'AUSYD',
        charge_code: '2003',
        charge_name: 'Ocean Freight - 20GP',
        amount: 1200,
        segment: 'PTP',
        transit_time_days: 18,
        description: 'Standard ocean freight service'
      },
      {
        rate_card_name: 'ANLU China to Australia 2025',
        carrier_name: 'Ocean Freight Inc.',
        service_type: 'Ocean Freight', 
        currency: 'USD',
        origin_location: 'CNSHA',
        port_of_loading: 'CNSHA',
        port_of_discharge: 'AUSYD',
        delivery_location: 'AUSYD',
        charge_code: '2023',
        charge_name: 'Destination Terminal Handling Charge',
        amount: 275,
        segment: 'PTP',
        transit_time_days: 18,
        description: 'Terminal handling charges at destination'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Rate Cards Template');
    
    if (format === 'csv') {
      XLSX.writeFile(wb, 'rate_cards_template.csv', { bookType: 'csv' });
    } else {
      XLSX.writeFile(wb, 'rate_cards_template.xlsx');
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5" />
            Upload Rate Card
          </CardTitle>
          <CardDescription>
            Upload an Excel or CSV file to import multiple rate cards at once
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex justify-between items-center">
            <p className="text-sm text-muted-foreground">
              Download our template to ensure your data is formatted correctly
            </p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => downloadTemplate('excel')}>
                <Download className="mr-2 h-4 w-4" />
                Excel Template
              </Button>
              <Button variant="outline" onClick={() => downloadTemplate('csv')}>
                <Download className="mr-2 h-4 w-4" />
                CSV Template
              </Button>
            </div>
          </div>

          <div
            className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
              isDragOver 
                ? 'border-primary bg-primary/5' 
                : 'border-muted-foreground/25 hover:border-primary/50'
            }`}
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
          >
            <input
              ref={fileInputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={(e) => handleFileSelect(e.target.files)}
              className="hidden"
            />
            <Upload className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
            {isDragOver ? (
              <p className="text-lg">Drop the file here...</p>
            ) : (
              <div>
                <p className="text-lg mb-2">Drag & drop a file here, or click to select</p>
                <p className="text-sm text-muted-foreground">
                  Supports .xlsx, .xls, and .csv files
                </p>
              </div>
            )}
          </div>

          {isProcessing && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-sm">Processing file...</span>
                <span className="text-sm">{uploadProgress}%</span>
              </div>
              <Progress value={uploadProgress} />
            </div>
          )}
        </CardContent>
      </Card>

      {validationResult && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {validationResult.isValid ? (
                <CheckCircle className="h-5 w-5 text-green-500" />
              ) : (
                <AlertCircle className="h-5 w-5 text-red-500" />
              )}
              Validation Results
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex gap-4">
              <Badge variant={validationResult.isValid ? 'default' : 'destructive'}>
                {validationResult.data.length} rows processed
              </Badge>
              {validationResult.errors.length > 0 && (
                <Badge variant="destructive">
                  {validationResult.errors.length} errors
                </Badge>
              )}
              {validationResult.warnings.length > 0 && (
                <Badge variant="secondary">
                  {validationResult.warnings.length} warnings
                </Badge>
              )}
            </div>

            {validationResult.errors.length > 0 && (
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  <div className="space-y-1">
                    <p className="font-medium">Errors found:</p>
                    <ul className="text-sm space-y-1">
                      {validationResult.errors.slice(0, 10).map((error, index) => (
                        <li key={index}>• {error}</li>
                      ))}
                      {validationResult.errors.length > 10 && (
                        <li>• ...and {validationResult.errors.length - 10} more errors</li>
                      )}
                    </ul>
                  </div>
                </AlertDescription>
              </Alert>
            )}

            {validationResult.data.length > 0 && (
              <div className="space-y-2">
                <h4 className="font-medium">Preview (first 5 rows):</h4>
                <div className="border rounded-md">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Rate Card Name</TableHead>
                        <TableHead>Carrier</TableHead>
                        <TableHead>Service Type</TableHead>
                        <TableHead>Origin</TableHead>
                        <TableHead>Destination</TableHead>
                        <TableHead>Charge</TableHead>
                        <TableHead>Amount</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {validationResult.data.slice(0, 5).map((row, index) => (
                        <TableRow key={index}>
                          <TableCell className="font-medium">{row.rate_card_name}</TableCell>
                          <TableCell>{row.carrier_name}</TableCell>
                          <TableCell>{row.service_type}</TableCell>
                          <TableCell>{row.origin_location}</TableCell>
                          <TableCell>{row.delivery_location}</TableCell>
                          <TableCell>{row.charge_name}</TableCell>
                          <TableCell>{row.amount}</TableCell>
                          <TableCell>
                            {row.errors ? (
                              <Badge variant="destructive">Error</Badge>
                            ) : (
                              <Badge variant="default">Valid</Badge>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              </div>
            )}

            <div className="flex justify-between">
              <Button 
                variant="outline" 
                onClick={() => setValidationResult(null)}
              >
                <X className="mr-2 h-4 w-4" />
                Clear
              </Button>
              
              {validationResult.isValid && (
                <Button 
                  onClick={handleImport}
                  disabled={isUploading}
                >
                  {isUploading ? 'Importing...' : `Import ${validationResult.data.length} Rate Cards`}
                </Button>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}