'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Upload, Info, Zap, Clock, Loader2 } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';

import { RateCardPreview } from './rate-card-preview';
import { parseCSVContent, groupRateCardData, fetchChargeCodeSegmentMap } from '../_lib/rate-card-upload';
import { startRateCardUploadAction } from '../_lib/server/fast-upload-actions';
import type { UploadOutcome } from '../_lib/server/rate-card-upload-run';
import { RateCardUploadOutcome } from './rate-card-upload-outcome';
import {
  validateRateCardData,
  validateRateCardFormats,
  ValidationResult,
  ParsedRateCardForValidation
} from '../_lib/rate-card-validation';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

interface VendorRateCardUploadImprovedProps {
  accountSlug: string;
  isVendor: boolean;
  accountType?: 'lsp' | 'shipper';
}

type UploadMode = 'fast' | 'reliable';

export function VendorRateCardUploadImproved({
  accountSlug,
  isVendor,
  accountType
}: VendorRateCardUploadImprovedProps) {
  const router = useRouter();
  const supabase = useSupabase();
  const [isUploading, setIsUploading] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  // TRZ-356: after an upload that did not build every card, raised notices (RC-24: summed duplicate charge lines,
  // exchange-rate misses) or stopped before it finished, the preview is replaced by the per-card outcome, with Resume.
  const [uploadOutcome, setUploadOutcome] = useState<UploadOutcome | null>(null);
  const [stoppedUpload, setStoppedUpload] = useState<{ uploadId: string; message: string } | null>(null);
  // The file itself: it is kept with the upload (TRZ-356).
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [showPreview, setShowPreview] = useState(false);
  const [parsedData, setParsedData] = useState<any[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [uploadMode, setUploadMode] = useState<UploadMode>('fast');
  const [validationResult, setValidationResult] = useState<ValidationResult | undefined>();

  const handleFileUpload = useCallback(async (file: File) => {
    try {
      setIsValidating(true);

      // Read file content
      const content = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve(e.target?.result as string);
        reader.onerror = reject;
        reader.readAsText(file);
      });

      // Parse the CSV content
      const rows = parseCSVContent(content);

      // Check if any rows were parsed
      if (rows.length === 0) {
        toast.error('No data found in the file. Please check the file format.');
        setIsValidating(false);
        return;
      }

      const chargeCodeSegmentMap = await fetchChargeCodeSegmentMap(supabase);
      const parsed = groupRateCardData(rows, chargeCodeSegmentMap);

      // Check if any rate cards were extracted
      if (parsed.length === 0) {
        toast.error(
          'Could not extract rate card data. Please ensure your CSV has the required columns: ' +
          'Port of Loading, Port of Discharge, Container Type, Valid From, Valid To'
        );
        setIsValidating(false);
        return;
      }

      // First, do quick format validation (no database queries)
      const formatValidation = validateRateCardFormats(parsed as ParsedRateCardForValidation[]);

      // If there are format errors, show preview with errors immediately
      if (formatValidation.hasBlockingErrors) {
        setValidationResult(formatValidation);
        setSelectedFile(file);
        setFileName(file.name);
        setParsedData(parsed);
        setShowPreview(true);
        setIsValidating(false);
        toast.error(`Found ${formatValidation.errors.length} format errors. Please review and fix.`);
        return;
      }

      // If format is OK, do full database validation
      toast.loading('Validating data against database...', { id: 'validation' });

      let finalValidation = formatValidation;

      try {
        const fullValidation = await validateRateCardData(
          parsed as ParsedRateCardForValidation[],
          supabase
        );
        finalValidation = fullValidation;
        toast.dismiss('validation');

        if (fullValidation.errors.length > 0) {
          toast.error(`Found ${fullValidation.errors.length} validation errors.`);
        } else if (fullValidation.warnings.length > 0) {
          toast.warning(`Found ${fullValidation.warnings.length} warnings. Review before upload.`);
        } else {
          toast.success('Validation passed! Ready to upload.');
        }
      } catch (validationError) {
        toast.dismiss('validation');
        console.error('Validation error:', validationError);
        toast.info('Using format validation only.');
      }

      // Store for later use
      setValidationResult(finalValidation);
      setSelectedFile(file);
      setFileName(file.name);
      setParsedData(parsed);
      setShowPreview(true);
    } catch (error: any) {
      toast.error('Failed to parse the file. Please check the format and try again.');
    } finally {
      setIsValidating(false);
    }
  }, [supabase]);

  const handleConfirmUpload = useCallback(async (options?: {
    needsReview?: boolean;
    validationWarnings?: Array<{ rowIndex: number; field: string; value: string; message: string }>;
    // Map keyed by `${chargeCode}|${uom}|${currency}` → selected Trizel
    // charge code UUIDs. Populated by the RateCardPreview PCT applies-to
    // selector. Applied to every matching ParsedCharge before the upload
    // action runs so rate_card_charges.base_charge_code_ids is populated.
    pctSelections?: Record<string, string[]>;
  }) => {
    setIsUploading(true);

    try {
      // Enrich parsed rate cards with the PCT applies-to selections from
      // the preview. Same (chargeCode, uom, currency) percentage charges
      // across lanes share one selection — unpack here so every matching
      // ParsedCharge gets its baseChargeCodeIds set.
      const enrichedParsedData = options?.pctSelections
        ? parsedData.map((rc: any) => ({
            ...rc,
            lanes: (rc.lanes ?? []).map((lane: any) => ({
              ...lane,
              charges: (lane.charges ?? []).map((charge: any) => {
                if (charge.uom !== 'PCT') return charge;
                const key = `${charge.chargeCode ?? ''}|${charge.uom ?? ''}|${charge.currency ?? ''}`;
                const bases = options.pctSelections![key];
                if (!bases || bases.length === 0) return charge;
                return { ...charge, baseChargeCodeIds: bases };
              }),
            })),
          }))
        : parsedData;

      if (!selectedFile) {
        throw new Error('Choose the file again before uploading.');
      }

      const result = await startRateCardUploadAction({
        file: selectedFile,
        parsedRateCards: enrichedParsedData,
        accountSlug,
        needsReview: options?.needsReview,
        validationWarnings: options?.validationWarnings,
      });

      if (!result.success) {
        if (result.uploadId) {
          // Saved, but stopped before every card was built: show it with Resume.
          setStoppedUpload({ uploadId: result.uploadId, message: result.message });
          setIsUploading(false);
          return;
        }
        throw new Error(result.message);
      }

      const { outcome } = result;
      if (outcome.status === 'completed' && outcome.warnings.length === 0) {
        toast.success(`All ${outcome.total} rate card${outcome.total !== 1 ? 's' : ''} uploaded.`);
        const isPartnerUpload = window.location.pathname.includes('/partners/');
        router.push(isPartnerUpload ? `/home/${accountSlug}/partners/rate-cards` : `/home/${accountSlug}/rate-cards`);
        return;
      }

      // Not every card was built, or there are notices to confirm: show the outcome card by card.
      setUploadOutcome(outcome);
      setIsUploading(false);
    } catch (error: any) {
      toast.error(error.message || 'Failed to upload rate cards. Please try again.');
      setIsUploading(false);
    }
  }, [accountSlug, parsedData, router, selectedFile]);

  const handleContinueAfterWarnings = useCallback(() => {
    const isPartnerUpload = window.location.pathname.includes('/partners/');
    const redirectPath = isPartnerUpload
      ? `/home/${accountSlug}/partners/rate-cards`
      : `/home/${accountSlug}/rate-cards`;
    router.push(redirectPath);
  }, [accountSlug, router]);

  const handleCancelPreview = useCallback(() => {
    setShowPreview(false);
    setParsedData([]);
    setFileName('');
    setValidationResult(undefined);
  }, []);

  const downloadTemplate = () => {
    const a = document.createElement('a');
    a.href = '/templates/rate_card_template.csv';
    a.download = 'rate_card_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // The per-card outcome (TRZ-356): not every card built, notices to confirm, or the upload stopped part-way.
  if (uploadOutcome || stoppedUpload) {
    return (
      <RateCardUploadOutcome
        outcome={uploadOutcome}
        stopped={stoppedUpload}
        onContinue={handleContinueAfterWarnings}
        onUploadAnother={() => {
          setUploadOutcome(null);
          setStoppedUpload(null);
          handleCancelPreview();
        }}
      />
    );
  }

  // Show preview if file has been parsed
  if (showPreview && parsedData.length > 0) {
    return (
      <>
        <Alert className="mb-4">
          <Zap className="h-4 w-4" />
          <AlertTitle>Every card is recorded</AlertTitle>
          <AlertDescription>
            The file and each card are saved before any card is built. You will see which cards were built and
            which were not; an upload that stops part-way can be resumed without building any card twice.
          </AlertDescription>
        </Alert>
        <RateCardPreview
          parsedData={parsedData}
          onConfirm={handleConfirmUpload}
          onCancel={handleCancelPreview}
          onParsedDataChange={setParsedData}
          isSubmitting={isUploading}
          vendorName={accountType === 'lsp' ? 'LSP' : 'Vendor'}
          validationResult={validationResult}
        />
      </>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Upload Rate Card</h1>
        <p className="text-muted-foreground mt-2">
          Upload your freight rates using our template or your own format
        </p>
      </div>

      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>Upload Information</AlertTitle>
        <AlertDescription className="space-y-2">
          <p>• The file is kept with the upload, and every card&apos;s result is recorded</p>
          <p>• If an upload stops part-way, resume it: no card is built twice</p>
          {accountType !== 'lsp' && (
            <p>• Rate cards will be in draft status for your review before submission</p>
          )}
        </AlertDescription>
      </Alert>

      <Tabs defaultValue="upload" className="space-y-6">
        <TabsList>
          <TabsTrigger value="upload">Upload File</TabsTrigger>
          <TabsTrigger value="template">Download Template</TabsTrigger>
        </TabsList>

        <TabsContent value="upload">
          <Card>
            <CardHeader>
              <CardTitle>Upload Rate Card File</CardTitle>
              <CardDescription>
                Upload your rate card in Excel (.xlsx) or CSV format
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="border-2 border-dashed rounded-lg p-8 text-center">
                {isValidating ? (
                  <>
                    <Loader2 className="mx-auto h-12 w-12 text-primary mb-4 animate-spin" />
                    <h3 className="text-lg font-medium mb-2">
                      Validating your data...
                    </h3>
                    <p className="text-sm text-muted-foreground mb-4">
                      Checking port codes, carriers, currencies, and incoterms
                    </p>
                  </>
                ) : (
                  <>
                    <Upload className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                    <h3 className="text-lg font-medium mb-2">
                      Drag and drop your file here, or click to browse
                    </h3>
                    <p className="text-sm text-muted-foreground mb-4">
                      Supported formats: .xlsx, .xls, .csv
                    </p>
                    <input
                      type="file"
                      accept=".xlsx,.xls,.csv"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) handleFileUpload(file);
                      }}
                      className="hidden"
                      id="file-upload"
                      disabled={isUploading || isValidating}
                    />
                    <label htmlFor="file-upload">
                      <Button asChild disabled={isUploading || isValidating}>
                        <span>Select File</span>
                      </Button>
                    </label>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="template">
          <Card>
            <CardHeader>
              <CardTitle>Rate Card Template</CardTitle>
              <CardDescription>
                Download our template to ensure your rate card is in the correct format
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="bg-muted rounded-lg p-4">
                <h4 className="font-medium mb-2">Template includes:</h4>
                <ul className="text-sm space-y-1 text-muted-foreground">
                  <li>• Origin and destination locations with port codes</li>
                  <li>• Service types and container types</li>
                  <li>• All charge components (base rate, surcharges, fees)</li>
                  <li>• Currency and validity periods</li>
                  <li>• Transit time and notes fields</li>
                </ul>
              </div>
              
              <Button onClick={downloadTemplate} className="w-full">
                <Download className="mr-2 h-4 w-4" />
                Download CSV Template
              </Button>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}