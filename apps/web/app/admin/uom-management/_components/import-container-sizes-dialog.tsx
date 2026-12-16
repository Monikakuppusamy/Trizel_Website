'use client';

import { Button } from '@kit/ui/button';
import { Upload } from 'lucide-react';

export function ImportContainerSizesDialog() {
  return (
    <Button variant="outline">
      <Upload className="mr-2 h-4 w-4" />
      Import
    </Button>
  );
}