'use client';

import { Download } from 'lucide-react';

import { Button } from '@kit/ui/button';

interface DownloadTemplateButtonProps {
  accountSlug: string;
}

export function DownloadTemplateButton({ accountSlug }: DownloadTemplateButtonProps) {
  return (
    <Button asChild variant="outline" size="sm">
      <a
        href={`/home/${accountSlug}/purchase-orders/download-template`}
        download
        data-test="download-template-btn"
      >
        <Download className="mr-2 h-4 w-4" />
        Download Template
      </a>
    </Button>
  );
}
