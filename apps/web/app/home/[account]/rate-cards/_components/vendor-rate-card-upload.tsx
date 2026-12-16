'use client';

import { useState, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { Download, FileText, Upload, AlertCircle, Info, Loader2, ShieldCheck } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Progress } from '@kit/ui/progress';
import { Trans } from '@kit/ui/trans';
import { toast } from '@kit/ui/sonner';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

import { ExcelUploadWrapper } from './excel-upload-wrapper';
import { RateCardPreview } from './rate-card-preview';
import { parseCSVContent, groupRateCardData, fetchChargeCodeSegmentMap } from '../_lib/rate-card-upload';
import {
  validateRateCardData,
  validateRateCardFormats,
  ValidationResult,
  ParsedRateCardForValidation
} from '../_lib/rate-card-validation';

interface VendorRateCardUploadProps {
  accountSlug: string;
  isVendor: boolean;
  accountType?: 'lsp' | 'shipper';
}

interface UploadProgress {
  isUploading: boolean;
  current: number;
  total: number;
  status: 'idle' | 'uploading' | 'processing' | 'complete' | 'error';
  message?: string;
  successCount: number;
  failedCount: number;
}

// Combined preview state to ensure atomic updates
interface PreviewState {
  show: boolean;
  parsedData: any[];
  fileContent: string;
  fileName: string;
  validationResult: ValidationResult | undefined;
}

export function VendorRateCardUpload({ accountSlug, isVendor, accountType }: VendorRateCardUploadProps) {
  const router = useRouter();
  const supabase = useSupabase();
  const [isUploading, setIsUploading] = useState(false);
  const [isValidating, setIsValidating] = useState(false);

  // Combined preview state for atomic updates
  const [previewState, setPreviewState] = useState<PreviewState>({
    show: false,
    parsedData: [],
    fileContent: '',
    fileName: '',
    validationResult: undefined,
  });

  // Upload progress state
  const [uploadProgress, setUploadProgress] = useState<UploadProgress>({
    isUploading: false,
    current: 0,
    total: 0,
    status: 'idle',
    message: undefined,
    successCount: 0,
    failedCount: 0,
  });

  // Per-row issues (failures + warnings) collected from upload results
  const [rowIssues, setRowIssues] = useState<
    Array<{ rateCardName: string; kind: 'error' | 'warning'; message: string }>
  >([]);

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
      const chargeCodeSegmentMap = await fetchChargeCodeSegmentMap(supabase);
      const parsed = groupRateCardData(rows, chargeCodeSegmentMap);

      // First, do quick format validation (no database queries)
      const formatValidation = validateRateCardFormats(parsed as ParsedRateCardForValidation[]);

      // If there are format errors, show preview with errors immediately
      if (formatValidation.hasBlockingErrors) {
        // Set all preview state atomically
        setPreviewState({
          show: true,
          parsedData: parsed,
          fileContent: content,
          fileName: file.name,
          validationResult: formatValidation,
        });
        setIsValidating(false);

        toast.error(`Found ${formatValidation.errors.length} format errors. Please review and fix.`);
        return;
      }

      // If format is OK, do full database validation
      toast.loading('Validating data against database...', { id: 'validation' });

      let finalValidation = formatValidation; // Start with format validation as baseline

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
        // Continue with format validation if full validation fails
        toast.info('Using format validation only (database validation failed).');
      }

      // Set all preview state atomically
      setPreviewState({
        show: true,
        parsedData: parsed,
        fileContent: content,
        fileName: file.name,
        validationResult: finalValidation,
      });
    } catch (error: any) {
      toast.error('Failed to parse the file. Please check the format and try again.');
    } finally {
      setIsValidating(false);
    }
  }, [supabase]);

  const handleConfirmUpload = useCallback(async (options?: { needsReview?: boolean }) => {
    const needsReview = options?.needsReview ?? false;
    const { parsedData, fileName } = previewState;

    setIsUploading(true);

    // Initialize progress tracking
    const BATCH_SIZE = 5;
    const totalBatches = Math.ceil(parsedData.length / BATCH_SIZE);

    setUploadProgress({
      isUploading: true,
      current: 0,
      total: totalBatches,
      status: 'uploading',
      message: needsReview ? 'Starting upload (with review flag)...' : 'Starting upload...',
      successCount: 0,
      failedCount: 0,
    });

    try {
      // Import the appropriate server action based on account type
      let uploadBatchAction;

      if (accountType === 'lsp') {
        // Use LSP-specific upload action
        const { uploadLSPRateCardBatchAction } = await import('../_lib/server/lsp-rate-card-actions');
        uploadBatchAction = uploadLSPRateCardBatchAction;
      } else {
        // Use vendor upload action for shippers
        const { uploadRateCardBatchAction } = await import('../_lib/server/server-actions');
        uploadBatchAction = uploadRateCardBatchAction;
      }

      let totalSuccessful = 0;
      let totalFailed = 0;
      const allResults: any[] = [];
      setRowIssues([]);

      for (let i = 0; i < parsedData.length; i += BATCH_SIZE) {
        const batch = parsedData.slice(i, i + BATCH_SIZE);
        const batchNumber = Math.floor(i / BATCH_SIZE) + 1;

        // Update progress state
        setUploadProgress(prev => ({
          ...prev,
          current: batchNumber,
          status: 'processing',
          message: `Processing batch ${batchNumber} of ${totalBatches}...`,
        }));

        try {
          const result = await uploadBatchAction({
            parsedRateCards: batch,
            fileName: `${fileName}_batch_${batchNumber}`,
            accountSlug,
            submitForApproval: false,  // Keep in draft so vendor can add approvers manually
            needsReview  // Pass the needsReview flag
          });

          if (result.results) {
            totalSuccessful += result.results.successfulUploads || 0;
            totalFailed += result.results.failedUploads || 0;
            allResults.push(...(result.results.createResults || []));
          }

          // Update progress with counts
          setUploadProgress(prev => ({
            ...prev,
            successCount: totalSuccessful,
            failedCount: totalFailed,
          }));

        } catch (batchError) {
          totalFailed += batch.length;

          // Update progress with failure
          setUploadProgress(prev => ({
            ...prev,
            failedCount: prev.failedCount + batch.length,
          }));

          // Log batch error but continue with remaining batches
          console.error(`Batch ${batchNumber} failed:`, batchError);
        }
      }

      // Set final status
      const finalStatus = totalFailed > 0 ? 'error' : 'complete';
      setUploadProgress(prev => ({
        ...prev,
        current: totalBatches,
        status: finalStatus,
        message: totalFailed > 0
          ? `Completed with ${totalFailed} errors`
          : 'Upload complete!',
        successCount: totalSuccessful,
        failedCount: totalFailed,
      }));

      // Show final result notification
      if (totalFailed > 0) {
        toast.warning(
          `Uploaded ${totalSuccessful} of ${parsedData.length} rate cards. ${totalFailed} failed.`
        );
      } else {
        const reviewMessage = needsReview
          ? `Successfully uploaded ${totalSuccessful} rate card${totalSuccessful > 1 ? 's' : ''} with "Needs Review" flag.`
          : `Successfully uploaded ${totalSuccessful} rate card${totalSuccessful > 1 ? 's' : ''}!`;
        toast.success(reviewMessage);

        // Inform user to submit for approval
        setTimeout(() => {
          if (needsReview) {
            toast.info('Your rate cards are flagged for review due to validation warnings. Review and fix any issues before submission.');
          } else {
            toast.info('Your rate cards are in draft status. Please submit them for approval from the rate cards list page.');
          }
        }, 1500);
      }

      // Collect per-row issues (failures + warnings) for display in the UI
      const collectedIssues: Array<{ rateCardName: string; kind: 'error' | 'warning'; message: string }> = [];
      for (const r of allResults) {
        const name = r?.rateCardName ?? 'Unknown rate card';
        if (!r?.success && r?.error) {
          collectedIssues.push({ rateCardName: name, kind: 'error', message: String(r.error) });
        }
        if (Array.isArray(r?.warnings)) {
          for (const w of r.warnings) {
            collectedIssues.push({ rateCardName: name, kind: 'warning', message: String(w) });
          }
        }
      }
      setRowIssues(collectedIssues);

      // Log failures only in development
      if (totalFailed > 0 && allResults.length > 0 && process.env.NODE_ENV === 'development') {
        const failedResults = allResults.filter((r: any) => !r.success);
        console.log('Failed uploads:', failedResults);
      }

      // Redirect back to rate cards page after successful upload
      if (totalSuccessful > 0) {
        setTimeout(() => {
          router.push(`/home/${accountSlug}/rate-cards`);
        }, 2000);
      }
    } catch (error: any) {
      setUploadProgress(prev => ({
        ...prev,
        status: 'error',
        message: error.message || 'Upload failed',
      }));
      toast.error(error.message || 'Failed to upload rate card. Please try again.');
    } finally {
      setIsUploading(false);

      // Reset progress after a delay to allow user to see final state
      setTimeout(() => {
        setUploadProgress({
          isUploading: false,
          current: 0,
          total: 0,
          status: 'idle',
          message: undefined,
          successCount: 0,
          failedCount: 0,
        });
      }, 3000);
    }
  }, [accountSlug, router, previewState, accountType]);

  const handleCancelPreview = useCallback(() => {
    setPreviewState({
      show: false,
      parsedData: [],
      fileContent: '',
      fileName: '',
      validationResult: undefined,
    });
  }, []);

  const downloadTemplate = () => {
    // Download the template file with lane validity columns
    const a = document.createElement('a');
    a.href = '/templates/rate_card_template.csv';
    a.download = 'rate_card_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Calculate progress percentage
  const progressPercentage = uploadProgress.total > 0
    ? Math.round((uploadProgress.current / uploadProgress.total) * 100)
    : 0;

  // Show preview if file has been parsed
  if (previewState.show && previewState.parsedData.length > 0) {
    return (
      <div className="relative">
        {/* Upload Progress Overlay */}
        {uploadProgress.isUploading && (
          <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center" data-test="upload-blocker-overlay">
          <div
            className="w-96 bg-background border rounded-lg shadow-lg p-6"
            data-test="upload-progress-indicator"
          >
            <div className="flex items-center gap-3 mb-3">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <div className="flex-1">
                <p className="font-medium text-sm">
                  {uploadProgress.status === 'complete'
                    ? 'Upload Complete'
                    : uploadProgress.status === 'error'
                    ? 'Upload Finished with Errors'
                    : 'Uploading Rate Cards...'}
                </p>
                <p className="text-xs text-muted-foreground">
                  {uploadProgress.message}
                </p>
              </div>
            </div>

            <Progress value={progressPercentage} className="h-2 mb-2" />

            <div className="flex justify-between text-xs text-muted-foreground">
              <span>Batch {uploadProgress.current} of {uploadProgress.total}</span>
              <span>{progressPercentage}%</span>
            </div>

            {(uploadProgress.successCount > 0 || uploadProgress.failedCount > 0) && (
              <div className="flex gap-4 mt-2 text-xs">
                {uploadProgress.successCount > 0 && (
                  <span className="text-green-600">
                    {uploadProgress.successCount} successful
                  </span>
                )}
                {uploadProgress.failedCount > 0 && (
                  <span className="text-red-600">
                    {uploadProgress.failedCount} failed
                  </span>
                )}
              </div>
            )}

            {rowIssues.length > 0 && (
              <Alert
                variant={rowIssues.some((i) => i.kind === 'error') ? 'destructive' : 'default'}
                className="mt-4"
              >
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>
                  {rowIssues.filter((i) => i.kind === 'error').length} error(s),{' '}
                  {rowIssues.filter((i) => i.kind === 'warning').length} warning(s)
                </AlertTitle>
                <AlertDescription>
                  <ul className="list-disc list-inside text-xs space-y-1 mt-2 max-h-48 overflow-auto">
                    {rowIssues.map((issue, idx) => (
                      <li key={idx}>
                        <span className="font-medium">[{issue.kind}]</span>{' '}
                        <span className="font-medium">{issue.rateCardName}:</span>{' '}
                        {issue.message}
                      </li>
                    ))}
                  </ul>
                </AlertDescription>
              </Alert>
            )}
          </div>
          </div>
        )}

        <RateCardPreview
          parsedData={previewState.parsedData}
          onConfirm={handleConfirmUpload}
          onCancel={handleCancelPreview}
          isSubmitting={isUploading}
          vendorName={accountType === 'lsp' ? 'LSP' : 'Vendor'}
          validationResult={previewState.validationResult}
        />
      </div>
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
        <AlertTitle>Important Information</AlertTitle>
        <AlertDescription className="space-y-2">
          <p>Rate cards uploaded here will be sent for approval to the shipper</p>
          <p>You&apos;ll be notified once your rate card is approved or if changes are requested</p>
          <p>Ensure all rates include the validity period and applicable charges</p>
        </AlertDescription>
      </Alert>

      {/* Validation Info */}
      <Alert variant="default" className="border-blue-200 bg-blue-50">
        <ShieldCheck className="h-4 w-4 text-blue-600" />
        <AlertTitle className="text-blue-800">Automatic Data Validation</AlertTitle>
        <AlertDescription className="text-blue-700 space-y-1">
          <p>Your upload will be validated for:</p>
          <ul className="list-disc list-inside text-sm ml-2">
            <li>Port codes (UN/LOCODE format, e.g., CNSHA, USNYC)</li>
            <li>Carrier codes (against system carriers)</li>
            <li>Currency codes (ISO 4217, e.g., USD, EUR)</li>
            <li>Incoterms (e.g., FOB, CIF, DDP)</li>
          </ul>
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
                  <div className="flex flex-col items-center gap-4">
                    <Loader2 className="h-12 w-12 text-primary animate-spin" />
                    <h3 className="text-lg font-medium">Validating data...</h3>
                    <p className="text-sm text-muted-foreground">
                      Checking port codes, carriers, currencies, and incoterms
                    </p>
                  </div>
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
                      data-test="file-upload-input"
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
                  <li>Origin and destination locations with port codes</li>
                  <li>Service types and container types</li>
                  <li>All charge components (base rate, surcharges, fees)</li>
                  <li>Currency and validity periods (including lane-specific validity)</li>
                  <li>Lane Valid From and Lane Valid To dates for time-bound lane pairs</li>
                  <li>Transit time and notes fields</li>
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

      <Card>
        <CardHeader>
          <CardTitle>Formatting Guidelines</CardTitle>
          <CardDescription>
            Ensure your rate card follows these guidelines for smooth processing
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="space-y-2">
            <h4 className="font-medium">Location Codes</h4>
            <p className="text-sm text-muted-foreground">
              Use standard UN/LOCODE format (e.g., CNSHA for Shanghai, USLAX for Los Angeles)
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-medium">Service Types</h4>
            <p className="text-sm text-muted-foreground">
              FCL (Full Container Load), LCL (Less than Container Load), AIR, etc.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-medium">Container Types</h4>
            <p className="text-sm text-muted-foreground">
              20GP, 40GP, 40HC, 45HC, 20RF, 40RF, etc.
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-medium">Date Format</h4>
            <p className="text-sm text-muted-foreground">
              Use DD/MM/YYYY format for validity dates (e.g., 01/01/2025) or YYYY-MM-DD format (e.g., 2025-01-01)
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="font-medium">Currency Codes</h4>
            <p className="text-sm text-muted-foreground">
              Use ISO 4217 3-letter codes (e.g., USD, EUR, GBP, CNY)
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
