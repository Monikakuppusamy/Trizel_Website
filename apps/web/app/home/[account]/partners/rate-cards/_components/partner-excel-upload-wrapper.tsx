'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Upload, AlertCircle, CheckCircle } from 'lucide-react';
import { Alert, AlertDescription } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { toast } from '@kit/ui/sonner';
import { uploadPartnerRateCardAction } from '../_lib/server/partner-upload-actions';

interface PartnerExcelUploadWrapperProps {
  accountSlug: string;
  accountId: string;
  partnerRelationshipId: string;
}

export function PartnerExcelUploadWrapper({ 
  accountSlug,
  accountId,
  partnerRelationshipId 
}: PartnerExcelUploadWrapperProps) {
  const router = useRouter();
  const [uploading, setUploading] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [errors, setErrors] = useState<string[]>([]);
  const [successCount, setSuccessCount] = useState(0);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const selectedFile = e.target.files?.[0];
    if (selectedFile) {
      if (selectedFile.type === 'text/csv' || 
          selectedFile.type === 'application/vnd.ms-excel' ||
          selectedFile.type === 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet') {
        setFile(selectedFile);
        setErrors([]);
      } else {
        toast.error('Please select a CSV or Excel file');
      }
    }
  };

  const handleUpload = async () => {
    if (!file) {
      toast.error('Please select a file to upload');
      return;
    }

    setUploading(true);
    setErrors([]);
    setSuccessCount(0);

    try {
      // Read file content
      const fileContent = await file.text();
      
      // Upload rate cards with partner relationship
      const result = await uploadPartnerRateCardAction({
        fileContent,
        fileName: file.name,
        accountSlug,
        accountId,
        partnerRelationshipId,
      });

      if (result.success) {
        setSuccessCount(result.data?.successCount || 0);
        toast.success(`Successfully imported ${result.data?.successCount || 0} rate cards`);
        
        // Redirect after successful upload
        setTimeout(() => {
          router.push(`/home/${accountSlug}/partners/rate-cards`);
        }, 2000);
      } else {
        setErrors(result.errors || ['Upload failed']);
        toast.error('Failed to import rate cards');
      }
    } catch (error) {
      console.error('Upload error:', error);
      setErrors(['An unexpected error occurred during upload']);
      toast.error('Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadTemplate = () => {
    // Download CSV template
    const csvContent = `rate_card_name,carrier_name,service_type,currency,origin_location,port_of_loading,port_of_discharge,delivery_location,charge_code,charge_name,amount,segment,transit_time_days,description,lane_valid_from,lane_valid_to
Partner Rate Card Example,ANLU,Ocean Freight,USD,CNSHA,CNSHA,AUMEL,AUMEL,2001,Basic Ocean Freight,1200.00,PTP,15,Sample description,2025-01-01,2025-12-31`;
    
    const blob = new Blob([csvContent], { type: 'text/csv' });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'partner_rate_card_template.csv';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>
            <Upload className="inline-block mr-2 h-5 w-5" />
            Bulk Import Rate Cards
          </CardTitle>
          <CardDescription>
            Upload an Excel or CSV file to import multiple rate cards at once
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div>
              <p className="text-sm text-muted-foreground mb-4">
                Download our template to ensure your data is formatted correctly
              </p>
              <Button variant="outline" onClick={handleDownloadTemplate}>
                Download CSV Template
              </Button>
            </div>

            <div className="border-2 border-dashed border-gray-300 rounded-lg p-6">
              <div className="text-center">
                <Upload className="mx-auto h-12 w-12 text-gray-400" />
                <div className="mt-4">
                  <label htmlFor="file-upload" className="cursor-pointer">
                    <span className="mt-2 block text-sm font-medium text-gray-900">
                      Click to upload or drag and drop
                    </span>
                    <input
                      id="file-upload"
                      name="file-upload"
                      type="file"
                      className="sr-only"
                      accept=".csv,.xlsx,.xls"
                      onChange={handleFileChange}
                      disabled={uploading}
                    />
                  </label>
                  <p className="mt-1 text-xs text-gray-500">CSV or Excel files up to 10MB</p>
                </div>
                {file && (
                  <div className="mt-4">
                    <p className="text-sm font-medium">Selected file: {file.name}</p>
                  </div>
                )}
              </div>
            </div>

            {errors.length > 0 && (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  <div className="space-y-1">
                    {errors.map((error, index) => (
                      <div key={index}>{error}</div>
                    ))}
                  </div>
                </AlertDescription>
              </Alert>
            )}

            {successCount > 0 && (
              <Alert>
                <CheckCircle className="h-4 w-4" />
                <AlertDescription>
                  Successfully imported {successCount} rate cards
                </AlertDescription>
              </Alert>
            )}

            <div className="flex justify-end gap-2">
              <Button
                variant="outline"
                onClick={() => router.push(`/home/${accountSlug}/partners/rate-cards`)}
                disabled={uploading}
              >
                Cancel
              </Button>
              <Button 
                onClick={handleUpload}
                disabled={!file || uploading}
              >
                {uploading ? 'Uploading...' : 'Import Rate Cards'}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}