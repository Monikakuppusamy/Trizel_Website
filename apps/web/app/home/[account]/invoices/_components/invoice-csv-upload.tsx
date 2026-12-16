'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Papa from 'papaparse';
import { format } from 'date-fns';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Progress } from '@kit/ui/progress';
import { Badge } from '@kit/ui/badge';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@kit/ui/dialog';
import { 
  Upload, 
  FileSpreadsheet, 
  AlertCircle, 
  CheckCircle2,
  Download,
  X,
  Eye
} from 'lucide-react';

import { uploadInvoicesCsvAction } from '../_lib/server/csv-upload-actions';

interface InvoiceCsvRow {
  invoice_number: string;
  bol_number: string;
  carrier_name: string;
  invoice_date: string;
  status: string;
  currency_code: string;
  origin_location: string;
  port_of_loading: string;
  port_of_discharge: string;
  delivery_location: string;
  line_number: string;
  charge_code: string;
  charge_name: string;
  description: string;
  quantity: string;
  unit_rate: string;
  total_amount: string;
  unit_of_measurement: string;
  segment: string;
}

interface GroupedInvoice {
  invoice_number: string;
  bol_number: string;
  carrier_name: string;
  invoice_date: string;
  status: string;
  currency_code: string;
  total_amount: number;
  line_count: number;
  lines: InvoiceCsvRow[];
}

export function InvoiceCsvUpload({ accountId }: { accountId: string }) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [parsedData, setParsedData] = useState<InvoiceCsvRow[]>([]);
  const [groupedInvoices, setGroupedInvoices] = useState<GroupedInvoice[]>([]);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [validationErrors, setValidationErrors] = useState<string[]>([]);
  const [previewInvoice, setPreviewInvoice] = useState<GroupedInvoice | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (!selectedFile) return;

    if (!selectedFile.name.endsWith('.csv')) {
      toast.error('Please upload a CSV file');
      return;
    }

    setFile(selectedFile);
    setValidationErrors([]);
    setParsedData([]);
    setGroupedInvoices([]);

    // Parse CSV
    Papa.parse(selectedFile, {
      header: true,
      skipEmptyLines: true,
      complete: (results) => {
        const data = results.data as InvoiceCsvRow[];
        const errors: string[] = [];

        // Validate data
        data.forEach((row, index) => {
          if (!row.invoice_number) {
            errors.push(`Row ${index + 2}: Missing invoice number`);
          }
          if (!row.carrier_name) {
            errors.push(`Row ${index + 2}: Missing carrier name`);
          }
          if (!row.invoice_date) {
            errors.push(`Row ${index + 2}: Missing invoice date`);
          }
          if (!row.total_amount || isNaN(parseFloat(row.total_amount))) {
            errors.push(`Row ${index + 2}: Invalid total amount`);
          }
        });

        if (errors.length > 0) {
          setValidationErrors(errors);
          return;
        }

        setParsedData(data);

        // Group by invoice number
        const grouped = data.reduce((acc, row) => {
          const existing = acc.find(inv => inv.invoice_number === row.invoice_number);
          
          if (existing) {
            existing.lines.push(row);
            existing.line_count++;
          } else {
            acc.push({
              invoice_number: row.invoice_number,
              bol_number: row.bol_number,
              carrier_name: row.carrier_name,
              invoice_date: row.invoice_date,
              status: row.status || 'received',
              currency_code: row.currency_code || 'USD',
              total_amount: 0,
              line_count: 1,
              lines: [row]
            });
          }
          
          return acc;
        }, [] as GroupedInvoice[]);

        // Calculate totals
        grouped.forEach(invoice => {
          invoice.total_amount = invoice.lines.reduce((sum, line) => 
            sum + parseFloat(line.total_amount || '0'), 0
          );
        });

        setGroupedInvoices(grouped);
      },
      error: (error) => {
        toast.error(`Failed to parse CSV: ${error.message}`);
      }
    });
  };

  const handleUpload = async () => {
    if (!file || parsedData.length === 0) {
      toast.error('No data to upload');
      return;
    }

    startTransition(async () => {
      try {
        setUploadProgress(10);
        
        const result = await uploadInvoicesCsvAction({
          accountId,
          invoices: parsedData,
        });

        setUploadProgress(100);

        if (result.success) {
          toast.success(`Successfully uploaded ${result.data?.uploadedCount} invoices`);
          
          // Close dialog and refresh
          setTimeout(() => {
            setIsOpen(false);
            router.refresh();
          }, 1000);
        } else {
          toast.error(result.error || 'Upload failed');
        }
      } catch (error) {
        toast.error('An error occurred during upload');
      } finally {
        setUploadProgress(0);
      }
    });
  };

  const downloadTemplate = () => {
    const template = `invoice_number,bol_number,carrier_name,invoice_date,status,currency_code,origin_location,port_of_loading,port_of_discharge,delivery_location,line_number,charge_code,charge_name,description,quantity,unit_rate,total_amount,unit_of_measurement,segment
INV-SAMPLE-001,BOL-001,Carrier Name,2025-01-15,received,USD,CNSHA,CNSHA,USLAX,USLAX,1,2001,Ocean Freight,Ocean Freight Description,1,1000.00,1000.00,TEU,PTP
INV-SAMPLE-001,BOL-001,Carrier Name,2025-01-15,received,USD,CNSHA,CNSHA,USLAX,USLAX,2,3001,THC,Terminal Handling Charge,1,250.00,250.00,TEU,DEST`;

    const blob = new Blob([template], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'invoice-upload-template.csv';
    a.click();
    window.URL.revokeObjectURL(url);
  };

  return (
    <>
      <Button onClick={() => setIsOpen(true)} variant="outline">
        <Upload className="h-4 w-4 mr-2" />
        Upload CSV
      </Button>

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Upload Invoices from CSV</DialogTitle>
            <DialogDescription>
              Upload multiple invoices at once using a CSV file
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4">
            {/* File Upload */}
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">Select CSV File</CardTitle>
                <CardDescription>
                  Choose a CSV file containing invoice data
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <div className="flex items-center gap-4">
                  <input
                    type="file"
                    accept=".csv"
                    onChange={handleFileChange}
                    className="file:mr-4 file:py-2 file:px-4 file:rounded-full file:border-0 file:text-sm file:font-semibold file:bg-primary file:text-primary-foreground hover:file:bg-primary/90"
                  />
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={downloadTemplate}
                  >
                    <Download className="h-4 w-4 mr-2" />
                    Download Template
                  </Button>
                </div>

                {file && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <FileSpreadsheet className="h-4 w-4" />
                    {file.name}
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        setFile(null);
                        setParsedData([]);
                        setGroupedInvoices([]);
                        setValidationErrors([]);
                      }}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Validation Errors */}
            {validationErrors.length > 0 && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>Validation Errors</AlertTitle>
                <AlertDescription>
                  <ul className="list-disc list-inside mt-2 space-y-1">
                    {validationErrors.slice(0, 5).map((error, index) => (
                      <li key={index} className="text-sm">{error}</li>
                    ))}
                    {validationErrors.length > 5 && (
                      <li className="text-sm">
                        ...and {validationErrors.length - 5} more errors
                      </li>
                    )}
                  </ul>
                </AlertDescription>
              </Alert>
            )}

            {/* Preview */}
            {groupedInvoices.length > 0 && (
              <Card>
                <CardHeader>
                  <CardTitle className="text-lg">Preview</CardTitle>
                  <CardDescription>
                    Found {groupedInvoices.length} invoices with {parsedData.length} line items
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <div className="overflow-x-auto">
                    <Table>
                      <TableHeader>
                        <TableRow>
                          <TableHead>Invoice #</TableHead>
                          <TableHead>BOL #</TableHead>
                          <TableHead>Carrier</TableHead>
                          <TableHead>Date</TableHead>
                          <TableHead>Lines</TableHead>
                          <TableHead>Total</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead></TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {groupedInvoices.slice(0, 5).map((invoice) => (
                          <TableRow key={invoice.invoice_number}>
                            <TableCell className="font-medium">
                              {invoice.invoice_number}
                            </TableCell>
                            <TableCell>{invoice.bol_number}</TableCell>
                            <TableCell>{invoice.carrier_name}</TableCell>
                            <TableCell>
                              {format(new Date(invoice.invoice_date), 'MMM dd, yyyy')}
                            </TableCell>
                            <TableCell>{invoice.line_count}</TableCell>
                            <TableCell>
                              {invoice.currency_code} {invoice.total_amount.toFixed(2)}
                            </TableCell>
                            <TableCell>
                              <Badge variant="secondary">{invoice.status}</Badge>
                            </TableCell>
                            <TableCell>
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => setPreviewInvoice(invoice)}
                              >
                                <Eye className="h-4 w-4" />
                              </Button>
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                  
                  {groupedInvoices.length > 5 && (
                    <p className="text-sm text-muted-foreground mt-2">
                      ...and {groupedInvoices.length - 5} more invoices
                    </p>
                  )}
                </CardContent>
              </Card>
            )}

            {/* Upload Progress */}
            {uploadProgress > 0 && (
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span>Uploading invoices...</span>
                  <span>{uploadProgress}%</span>
                </div>
                <Progress value={uploadProgress} />
              </div>
            )}
          </div>

          <DialogFooter>
            <Button
              variant="outline"
              onClick={() => setIsOpen(false)}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              onClick={handleUpload}
              disabled={isPending || groupedInvoices.length === 0}
            >
              {isPending ? 'Uploading...' : `Upload ${groupedInvoices.length} Invoices`}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Line Items Preview Dialog */}
      <Dialog open={!!previewInvoice} onOpenChange={() => setPreviewInvoice(null)}>
        <DialogContent className="max-w-3xl">
          <DialogHeader>
            <DialogTitle>Invoice Line Items Preview</DialogTitle>
            <DialogDescription>
              {previewInvoice?.invoice_number} - {previewInvoice?.carrier_name}
            </DialogDescription>
          </DialogHeader>
          
          {previewInvoice && (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Line</TableHead>
                    <TableHead>Charge</TableHead>
                    <TableHead>Description</TableHead>
                    <TableHead>Qty</TableHead>
                    <TableHead>Rate</TableHead>
                    <TableHead>Amount</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {previewInvoice.lines.map((line, index) => (
                    <TableRow key={index}>
                      <TableCell>{line.line_number}</TableCell>
                      <TableCell>{line.charge_name}</TableCell>
                      <TableCell className="max-w-[200px] truncate">
                        {line.description}
                      </TableCell>
                      <TableCell>{line.quantity}</TableCell>
                      <TableCell>{line.unit_rate}</TableCell>
                      <TableCell>{line.total_amount}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}