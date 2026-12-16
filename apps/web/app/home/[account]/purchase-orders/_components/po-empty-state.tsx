'use client';

import { FileSpreadsheet, Upload } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@kit/ui/button';

import { DownloadTemplateButton } from './download-template-button';

interface PoEmptyStateProps {
  accountSlug: string;
  canUpload: boolean;
}

export function PoEmptyState({ accountSlug, canUpload }: PoEmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-12 text-center" data-test="po-empty-state">
      <FileSpreadsheet className="text-muted-foreground mb-4 h-12 w-12" />
      <h3 className="mb-1 text-lg font-semibold">No purchase orders yet</h3>
      <p className="text-muted-foreground text-sm">
        Upload an Excel file using the PO Upload Template to get started.
      </p>
      <div className="mt-4 flex items-center justify-center gap-2">
        <DownloadTemplateButton accountSlug={accountSlug} />
        {canUpload && (
          <Button asChild data-test="empty-state-upload-btn">
            <Link href={`/home/${accountSlug}/purchase-orders/upload`}>
              <Upload className="mr-2 h-4 w-4" />
              Upload PO
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
