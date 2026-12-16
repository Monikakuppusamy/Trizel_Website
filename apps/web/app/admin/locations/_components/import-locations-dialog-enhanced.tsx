'use client';

import { useState, useTransition, useCallback } from 'react';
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
import { FileUp, Download, AlertCircle, CheckCircle, XCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { Progress } from '@kit/ui/progress';
import { ScrollArea } from '@kit/ui/scroll-area';
import { Badge } from '@kit/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';

import {
  importLocationsAction,
  importUnlocodeBatchAction,
  getExistingCountryCodes,
  createMissingCountriesAction,
} from '../_lib/server/location-actions';
import { 
  parseUnlocodeCSV, 
  validateCountryCodes,
  type UnlocodeLocation,
  type ParseError,
  type UnlocodeCountry 
} from '../_lib/utils/unlocode-parser';

interface ImportProgress {
  stage: 'idle' | 'parsing' | 'validating' | 'importing' | 'complete';
  progress: number;
  message: string;
}

interface ImportSummary {
  totalLocations: number;
  validLocations: number;
  invalidLocations: number;
  missingCountries: string[];
  parseErrors: ParseError[];
  imported: number;
  updated: number;
  failed: number;
  importErrors: Array<{ unlocode: string; error: string }>;
}

const BATCH_SIZE = 500;

export function ImportLocationsDialogEnhanced() {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();
  const [file, setFile] = useState<File | null>(null);
  const [importType, setImportType] = useState<'standard' | 'unlocode'>('standard');
  
  // Progress tracking
  const [progress, setProgress] = useState<ImportProgress>({
    stage: 'idle',
    progress: 0,
    message: ''
  });
  
  // Parsed data
  const [parsedData, setParsedData] = useState<{
    locations: UnlocodeLocation[];
    countries: UnlocodeCountry[];
    errors: ParseError[];
  } | null>(null);
  
  // Validation results
  const [validationResults, setValidationResults] = useState<{
    validLocations: UnlocodeLocation[];
    invalidLocations: UnlocodeLocation[];
    missingCountries: string[];
  } | null>(null);
  
  // Import summary
  const [importSummary, setImportSummary] = useState<ImportSummary | null>(null);
  
  // Show preview
  const [showPreview, setShowPreview] = useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      setFile(selectedFile);
      setParsedData(null);
      setValidationResults(null);
      setImportSummary(null);
      setShowPreview(false);
      setProgress({ stage: 'idle', progress: 0, message: '' });
    }
  };

  const parseUnlocodeFile = useCallback(async () => {
    if (!file) return;
    
    setProgress({ stage: 'parsing', progress: 0, message: 'Reading file...' });
    
    const reader = new FileReader();
    reader.onload = async (event) => {
      const text = event.target?.result as string;
      
      // Parse with progress callback
      const parseResult = parseUnlocodeCSV(text, (progress, message) => {
        setProgress({ stage: 'parsing', progress: progress * 0.7, message });
      });
      
      setParsedData(parseResult);
      
      // Now validate country codes
      setProgress({ stage: 'validating', progress: 70, message: 'Validating country codes...' });
      
      try {
        // Get existing country codes from database
        const existingCodes = await getExistingCountryCodes();
        
        // Validate locations
        const validation = validateCountryCodes(parseResult.locations, existingCodes);
        setValidationResults(validation);
        
        setProgress({ 
          stage: 'idle', 
          progress: 100, 
          message: `Found ${parseResult.locations.length} locations` 
        });
        setShowPreview(true);
      } catch (error) {
        toast.error('Failed to validate country codes');
        setProgress({ stage: 'idle', progress: 0, message: '' });
      }
    };
    
    reader.readAsText(file);
  }, [file]);

  const handleImport = async () => {
    if (!validationResults || !parsedData) {
      toast.error('No data to import');
      return;
    }

    setProgress({ stage: 'importing', progress: 0, message: 'Starting import...' });
    setImportSummary(null);

    // Import ALL locations (valid + previously invalid) after creating missing countries
    const allLocations = parsedData.locations;
    const totalBatches = Math.ceil(allLocations.length / BATCH_SIZE);

    let totalImported = 0;
    let totalUpdated = 0;
    let totalFailed = 0;
    const importErrors: Array<{ unlocode: string; error: string }> = [];

    startTransition(async () => {
      try {
        // First, create any missing countries from the parsed CSV data
        if (validationResults.missingCountries.length > 0 && parsedData.countries.length > 0) {
          setProgress({
            stage: 'importing',
            progress: 2,
            message: `Creating ${validationResults.missingCountries.length} missing countries...`
          });

          const result = await createMissingCountriesAction({
            countries: parsedData.countries.map(c => ({
              code: c.code,
              name: c.name,
            })),
          });

          if (!result.success) {
            toast.error(`Failed to create countries: ${result.error}`);
            setProgress({ stage: 'idle', progress: 0, message: '' });
            return;
          }

          setProgress({
            stage: 'importing',
            progress: 5,
            message: `Created ${result.created} countries. Starting location import...`
          });
        }

        const locationsToImport = allLocations;

        // Import locations in batches
        for (let i = 0; i < locationsToImport.length; i += BATCH_SIZE) {
          const batch = locationsToImport.slice(i, i + BATCH_SIZE);
          const batchNumber = Math.floor(i / BATCH_SIZE) + 1;
          const progressPercent = 10 + (batchNumber / totalBatches) * 85;
          
          setProgress({
            stage: 'importing',
            progress: progressPercent,
            message: `Processing batch ${batchNumber} of ${totalBatches}...`
          });

          try {
            const result = await importUnlocodeBatchAction({
              locations: batch.map(loc => ({
                unlocode: loc.unlocode,
                country_code: loc.country_code,
                location_name: loc.location_name,
                city_name: loc.location_name_clean,
                state_province: loc.subdivision,
                location_type: loc.location_type,
                latitude: loc.latitude,
                longitude: loc.longitude,
                is_active: loc.is_active
              }))
            });

            if (result.success) {
              totalImported += result.imported || 0;
              totalUpdated += result.updated || 0;
              totalFailed += result.failed || 0;
              
              if (result.errors) {
                importErrors.push(...result.errors);
              }
            } else {
              // Log batch error but continue
              importErrors.push({
                unlocode: `Batch ${batchNumber}`,
                error: result.error || 'Unknown error'
              });
              totalFailed += batch.length;
            }
          } catch (error) {
            console.error(`Batch ${batchNumber} error:`, error);
            importErrors.push({
              unlocode: `Batch ${batchNumber}`,
              error: error instanceof Error ? error.message : 'Unknown error'
            });
            totalFailed += batch.length;
          }
        }

        // Set final summary
        const summary: ImportSummary = {
          totalLocations: parsedData.locations.length,
          validLocations: validationResults.validLocations.length,
          invalidLocations: validationResults.invalidLocations.length,
          missingCountries: validationResults.missingCountries,
          parseErrors: parsedData.errors,
          imported: totalImported,
          updated: totalUpdated,
          failed: totalFailed,
          importErrors
        };

        setImportSummary(summary);
        setProgress({ 
          stage: 'complete', 
          progress: 100, 
          message: 'Import complete!' 
        });

        // Show success/warning toast
        if (totalFailed === 0 && importErrors.length === 0) {
          toast.success(`Successfully imported ${totalImported} and updated ${totalUpdated} locations`);
        } else {
          toast.warning(`Import completed with some issues. Imported: ${totalImported}, Updated: ${totalUpdated}, Failed: ${totalFailed}`);
        }

      } catch (error) {
        console.error('Import error:', error);
        toast.error('Failed to import locations');
        setProgress({ stage: 'idle', progress: 0, message: '' });
      }
    });
  };

  const downloadErrorReport = () => {
    if (!importSummary) return;

    const errors = [
      ...importSummary.parseErrors.map(e => ({
        line: e.line,
        type: 'Parse Error',
        error: e.error,
        data: e.data
      })),
      ...importSummary.importErrors.map(e => ({
        unlocode: e.unlocode,
        type: 'Import Error',
        error: e.error
      }))
    ];

    const csv = Papa.unparse(errors);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    
    link.setAttribute('href', url);
    link.setAttribute('download', `location_import_errors_${new Date().toISOString()}.csv`);
    link.style.visibility = 'hidden';
    
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const downloadTemplate = () => {
    const template = [
      {
        location_code: 'CNSHA',
        description: 'Shanghai Port',
        location_type: 'PORT',
        city_name: 'Shanghai',
        state_province: '',
        country_code: 'CN',
        latitude: '31.2304',
        longitude: '121.4737',
        is_active: 'TRUE',
      }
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
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Import Locations</DialogTitle>
          <DialogDescription>
            Upload a CSV file to import multiple locations. Supports standard CSV and UN/LOCODE format.
          </DialogDescription>
        </DialogHeader>
        
        <div className="flex-1 overflow-y-auto space-y-4 py-4">
          {/* Import Type Selection */}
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

          {/* File Upload */}
          <div className="space-y-2">
            <Label htmlFor="file">CSV File</Label>
            <Input
              id="file"
              type="file"
              accept=".csv"
              onChange={handleFileChange}
              disabled={isPending}
            />
          </div>

          {/* Progress Bar */}
          {progress.stage !== 'idle' && (
            <div className="space-y-2">
              <div className="flex justify-between text-sm">
                <span>{progress.message}</span>
                <span>{Math.round(progress.progress)}%</span>
              </div>
              <Progress value={progress.progress} />
            </div>
          )}

          {/* Parse & Validate Button (for UNLOCODE) */}
          {importType === 'unlocode' && file && !showPreview && (
            <Button 
              onClick={parseUnlocodeFile} 
              disabled={isPending || progress.stage !== 'idle'}
              className="w-full"
            >
              Parse & Validate File
            </Button>
          )}

          {/* Validation Results */}
          {validationResults && showPreview && (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                <div className="space-y-2">
                  <div className="flex items-center gap-4">
                    <Badge variant="default">
                      <CheckCircle className="h-3 w-3 mr-1" />
                      {validationResults.validLocations.length} existing countries
                    </Badge>
                    {validationResults.invalidLocations.length > 0 && (
                      <Badge variant="secondary">
                        <AlertCircle className="h-3 w-3 mr-1" />
                        {validationResults.invalidLocations.length} new countries
                      </Badge>
                    )}
                  </div>
                  {validationResults.missingCountries.length > 0 && (
                    <div>
                      <strong>{validationResults.missingCountries.length} new countries:</strong> {validationResults.missingCountries.join(', ')}
                      <p className="text-sm mt-1">These countries will be auto-created during import.</p>
                    </div>
                  )}
                  {parsedData?.errors && parsedData.errors.length > 0 && (
                    <div>
                      <strong>Parse errors:</strong> {parsedData.errors.length} lines could not be parsed
                    </div>
                  )}
                </div>
              </AlertDescription>
            </Alert>
          )}

          {/* Preview Tabs */}
          {showPreview && parsedData && (
            <Tabs defaultValue="locations" className="w-full">
              <TabsList className="grid w-full grid-cols-3">
                <TabsTrigger value="locations">Locations ({parsedData.locations.length})</TabsTrigger>
                <TabsTrigger value="countries">Countries ({parsedData.countries.length})</TabsTrigger>
                <TabsTrigger value="errors">Errors ({parsedData.errors.length})</TabsTrigger>
              </TabsList>
              
              <TabsContent value="locations" className="space-y-2">
                <ScrollArea className="h-[200px] w-full border rounded">
                  <table className="w-full text-sm">
                    <thead className="bg-muted sticky top-0">
                      <tr>
                        <th className="text-left p-2">UNLOCODE</th>
                        <th className="text-left p-2">Name</th>
                        <th className="text-left p-2">Type</th>
                        <th className="text-left p-2">Country</th>
                        <th className="text-left p-2">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsedData.locations.slice(0, 100).map((loc, idx) => (
                        <tr key={idx} className="border-t">
                          <td className="p-2 font-mono">{loc.unlocode}</td>
                          <td className="p-2">{loc.location_name}</td>
                          <td className="p-2">
                            <Badge variant="outline" className="text-xs">
                              {loc.location_type}
                            </Badge>
                          </td>
                          <td className="p-2">{loc.country_code}</td>
                          <td className="p-2">
                            <Badge variant={loc.is_active ? "default" : "secondary"} className="text-xs">
                              {loc.is_active ? 'Active' : 'Inactive'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {parsedData.locations.length > 100 && (
                    <div className="p-2 text-center text-sm text-muted-foreground">
                      ... and {parsedData.locations.length - 100} more locations
                    </div>
                  )}
                </ScrollArea>
              </TabsContent>
              
              <TabsContent value="countries" className="space-y-2">
                <ScrollArea className="h-[200px] w-full border rounded">
                  <table className="w-full text-sm">
                    <thead className="bg-muted sticky top-0">
                      <tr>
                        <th className="text-left p-2">Code</th>
                        <th className="text-left p-2">Name</th>
                      </tr>
                    </thead>
                    <tbody>
                      {parsedData.countries.map((country, idx) => (
                        <tr key={idx} className="border-t">
                          <td className="p-2 font-mono">{country.code}</td>
                          <td className="p-2">{country.name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ScrollArea>
              </TabsContent>
              
              <TabsContent value="errors" className="space-y-2">
                <ScrollArea className="h-[200px] w-full border rounded">
                  {parsedData.errors.length === 0 ? (
                    <div className="p-4 text-center text-muted-foreground">
                      No parse errors found
                    </div>
                  ) : (
                    <table className="w-full text-sm">
                      <thead className="bg-muted sticky top-0">
                        <tr>
                          <th className="text-left p-2">Line</th>
                          <th className="text-left p-2">Error</th>
                          <th className="text-left p-2">Data</th>
                        </tr>
                      </thead>
                      <tbody>
                        {parsedData.errors.slice(0, 100).map((error, idx) => (
                          <tr key={idx} className="border-t">
                            <td className="p-2">{error.line}</td>
                            <td className="p-2 text-red-600">{error.error}</td>
                            <td className="p-2 text-xs font-mono">{error.data}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </ScrollArea>
              </TabsContent>
            </Tabs>
          )}

          {/* Import Summary */}
          {importSummary && (
            <Alert>
              <CheckCircle className="h-4 w-4" />
              <AlertDescription>
                <div className="space-y-2">
                  <strong>Import Complete!</strong>
                  <div className="grid grid-cols-3 gap-2 mt-2">
                    <div>
                      <Badge variant="default" className="w-full justify-center">
                        {importSummary.imported} Imported
                      </Badge>
                    </div>
                    <div>
                      <Badge variant="secondary" className="w-full justify-center">
                        {importSummary.updated} Updated
                      </Badge>
                    </div>
                    <div>
                      <Badge variant="destructive" className="w-full justify-center">
                        {importSummary.failed} Failed
                      </Badge>
                    </div>
                  </div>
                  {importSummary.importErrors.length > 0 && (
                    <Button 
                      variant="link" 
                      size="sm" 
                      onClick={downloadErrorReport}
                      className="p-0 h-auto"
                    >
                      <Download className="mr-2 h-3 w-3" />
                      Download error report
                    </Button>
                  )}
                </div>
              </AlertDescription>
            </Alert>
          )}

          {/* Template Download (for standard format) */}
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
        </div>
        
        <DialogFooter>
          <Button variant="outline" onClick={() => {
            setOpen(false);
            // Reset state
            setFile(null);
            setParsedData(null);
            setValidationResults(null);
            setImportSummary(null);
            setProgress({ stage: 'idle', progress: 0, message: '' });
          }}>
            {importSummary ? 'Close' : 'Cancel'}
          </Button>
          {validationResults && !importSummary && parsedData && (
            <Button
              onClick={handleImport}
              disabled={isPending || parsedData.locations.length === 0}
            >
              {isPending ? 'Importing...' : `Import ${parsedData.locations.length} Locations`}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}