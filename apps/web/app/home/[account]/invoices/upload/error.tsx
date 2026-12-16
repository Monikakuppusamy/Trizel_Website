'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowLeft } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { PageBody, PageHeader } from '@kit/ui/page';

interface ErrorProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function UploadError({ error, reset }: ErrorProps) {
  useEffect(() => {
    // Log error to monitoring service
    console.error('Upload page error:', error);
  }, [error]);

  return (
    <>
      <PageHeader
        title="Upload Error"
        description="Something went wrong with the upload page"
      />

      <PageBody>
        <div className="max-w-2xl mx-auto space-y-6">
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Upload Page Error</AlertTitle>
            <AlertDescription>
              {error.message || 'An unexpected error occurred while loading the upload page.'}
            </AlertDescription>
          </Alert>

          <div className="flex gap-4">
            <Button onClick={reset}>Try Again</Button>
            <Button variant="outline" asChild>
              <Link href="../invoices">
                <ArrowLeft className="h-4 w-4 mr-2" />
                Back to Invoices
              </Link>
            </Button>
          </div>
        </div>
      </PageBody>
    </>
  );
}
