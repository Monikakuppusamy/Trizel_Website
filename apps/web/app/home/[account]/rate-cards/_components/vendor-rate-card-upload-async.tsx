'use client';

import { useState, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Upload, Info, CheckCircle, XCircle, Clock } from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Progress } from '@kit/ui/progress';
import { toast } from '@kit/ui/sonner';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

import { RateCardPreview } from './rate-card-preview';
import { parseCSVContent, groupRateCardData, fetchChargeCodeSegmentMap } from '../_lib/rate-card-upload';
import { createUploadJobAction, checkUploadJobStatusAction } from '../_lib/server/upload-job-actions';

interface VendorRateCardUploadAsyncProps {
  accountSlug: string;
  isVendor: boolean;
  accountType?: 'lsp' | 'shipper';
}

export function VendorRateCardUploadAsync({ 
  accountSlug, 
  isVendor, 
  accountType 
}: VendorRateCardUploadAsyncProps) {
  const router = useRouter();
  const supabase = useSupabase();
  const [isUploading, setIsUploading] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const [parsedData, setParsedData] = useState<any[]>([]);
  const [fileName, setFileName] = useState<string>('');
  const [uploadJobId, setUploadJobId] = useState<string | null>(null);
  const [uploadStatus, setUploadStatus] = useState<{
    status: string;
    processed: number;
    total: number;
    successful: number;
    failed: number;
    message: string;
  } | null>(null);

  // Poll for job status
  useEffect(() => {
    if (!uploadJobId || !isUploading) return;

    const pollInterval = setInterval(async () => {
      try {
        const result = await checkUploadJobStatusAction({ jobId: uploadJobId });
        
        setUploadStatus({
          status: result.status,
          processed: result.processed || 0,
          total: result.total || parsedData.length,
          successful: result.successful || 0,
          failed: result.failed || 0,
          message: result.message || 'Processing...',
        });

        // Stop polling if job is completed or failed
        if (result.status === 'completed' || result.status === 'failed') {
          setIsUploading(false);
          clearInterval(pollInterval);

          if (result.status === 'completed') {
            const successCount = result.successful || 0;
            const failCount = result.failed || 0;
            
            if (failCount > 0) {
              toast.warning(
                `Upload completed: ${successCount} successful, ${failCount} failed`
              );
            } else {
              toast.success(
                `Successfully uploaded ${successCount} rate card${successCount !== 1 ? 's' : ''}!`
              );
            }

            // Redirect to rate cards page after a short delay
            setTimeout(() => {
              router.push(`/home/${accountSlug}/rate-cards`);
            }, 2000);
          } else {
            toast.error(`Upload failed: ${result.message}`);
          }
        }
      } catch (error) {
        // Continue polling even if there's an error
      }
    }, 2000); // Poll every 2 seconds

    return () => clearInterval(pollInterval);
  }, [uploadJobId, isUploading, parsedData.length, accountSlug, router]);

  const handleFileUpload = useCallback(async (file: File) => {
    try {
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
      
      // Store for later use
      setFileName(file.name);
      setParsedData(parsed);
      setShowPreview(true);
    } catch (error: any) {
      toast.error('Failed to parse the file. Please check the format and try again.');
    }
  }, []);

  const handleConfirmUpload = useCallback(async () => {
    setIsUploading(true);
    setUploadStatus({
      status: 'starting',
      processed: 0,
      total: parsedData.length,
      successful: 0,
      failed: 0,
      message: 'Starting upload...',
    });
    
    try {
      // Create upload job
      const result = await createUploadJobAction({
        parsedRateCards: parsedData,
        fileName,
        accountSlug,
        accountType,
      });

      if (result.success) {
        setUploadJobId(result.jobId);
        
        // Show initial message
        toast.info(
          'Upload started! Your rate cards are being processed in the background. ' +
          'You can navigate away from this page - the upload will continue.'
        );
        
        setUploadStatus({
          status: 'processing',
          processed: 0,
          total: result.totalRateCards,
          successful: 0,
          failed: 0,
          message: result.message,
        });
      } else {
        throw new Error('Failed to start upload job');
      }
    } catch (error: any) {
      toast.error(error.message || 'Failed to start upload. Please try again.');
      setIsUploading(false);
      setUploadStatus(null);
    }
  }, [accountSlug, fileName, accountType, parsedData]);

  const handleCancelPreview = useCallback(() => {
    setShowPreview(false);
    setParsedData([]);
    setFileName('');
    setUploadStatus(null);
    setUploadJobId(null);
  }, []);

  const downloadTemplate = () => {
    const a = document.createElement('a');
    a.href = '/templates/rate_card_template.csv';
    a.download = 'rate_card_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Show upload progress if uploading
  if (isUploading && uploadStatus) {
    const progressPercentage = uploadStatus.total > 0 
      ? (uploadStatus.processed / uploadStatus.total) * 100 
      : 0;

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Uploading Rate Cards</h1>
          <p className="text-muted-foreground mt-2">
            Your rate cards are being processed. This may take a few minutes.
          </p>
        </div>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5 animate-spin" />
              Upload Progress
            </CardTitle>
            <CardDescription>
              {uploadStatus.message}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <Progress value={progressPercentage} className="w-full" />
            
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="text-center">
                <p className="text-2xl font-bold">{uploadStatus.total}</p>
                <p className="text-sm text-muted-foreground">Total</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-blue-600">{uploadStatus.processed}</p>
                <p className="text-sm text-muted-foreground">Processed</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-green-600">{uploadStatus.successful}</p>
                <p className="text-sm text-muted-foreground">Successful</p>
              </div>
              <div className="text-center">
                <p className="text-2xl font-bold text-red-600">{uploadStatus.failed}</p>
                <p className="text-sm text-muted-foreground">Failed</p>
              </div>
            </div>

            <Alert>
              <Info className="h-4 w-4" />
              <AlertTitle>Processing in Background</AlertTitle>
              <AlertDescription>
                Your rate cards are being uploaded in the background. You can safely navigate 
                away from this page - the upload will continue. Check the rate cards list to 
                see your uploaded cards.
              </AlertDescription>
            </Alert>

            <div className="flex gap-2">
              <Button 
                variant="outline" 
                onClick={() => router.push(`/home/${accountSlug}/rate-cards`)}
              >
                Go to Rate Cards List
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Show preview if file has been parsed
  if (showPreview && parsedData.length > 0) {
    return (
      <RateCardPreview
        parsedData={parsedData}
        onConfirm={handleConfirmUpload}
        onCancel={handleCancelPreview}
        isSubmitting={isUploading}
        vendorName={accountType === 'lsp' ? 'LSP' : 'Vendor'}
      />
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
        <AlertTitle>Improved Upload Process</AlertTitle>
        <AlertDescription className="space-y-2">
          <p>• Rate cards are now processed in the background to prevent timeouts</p>
          <p>• You can navigate away while the upload continues</p>
          <p>• Check the rate cards list to see your uploaded cards</p>
          <p>• Large files with many rate cards are handled efficiently</p>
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
                  disabled={isUploading}
                />
                <label htmlFor="file-upload">
                  <Button asChild disabled={isUploading}>
                    <span>Select File</span>
                  </Button>
                </label>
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