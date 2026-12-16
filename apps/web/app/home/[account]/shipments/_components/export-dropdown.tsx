'use client';

import { useTransition } from 'react';
import { Download, FileSpreadsheet, FileText } from 'lucide-react';

import { Button } from '@kit/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';

import { exportShipmentsAction } from '../_lib/server/export-actions';
import type { ShipmentPhaseTab } from '../_lib/server/shipment-queries';

interface ExportDropdownProps {
  accountId: string;
  activeTab: ShipmentPhaseTab;
  search: string;
}

export function ExportDropdown({
  accountId,
  activeTab,
  search,
}: ExportDropdownProps) {
  const [isPending, startTransition] = useTransition();

  const handleExport = (format: 'csv' | 'xlsx') => {
    startTransition(async () => {
      try {
        const result = await exportShipmentsAction({
          accountId,
          format,
          tab: activeTab,
          search,
        });

        // Build a Blob from the returned data and trigger a download
        const blob =
          format === 'csv'
            ? new Blob([result.data], { type: result.mimeType })
            : new Blob(
                [
                  Uint8Array.from(atob(result.data), c => c.charCodeAt(0)),
                ],
                { type: result.mimeType },
              );

        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = result.filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        if (result.truncated) {
          // TRZ-359: the export stopped at its row limit; say so rather than hand over a short file silently.
          toast.warning(
            `Exported the first ${result.rowCount.toLocaleString()} shipments only. Narrow the tab or search to export the rest.`,
          );
        } else {
          toast.success(`Exported ${result.filename}`);
        }
      } catch (err) {
        console.error('Export error:', err);
        toast.error('Failed to export shipments');
      }
    });
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="outline"
          size="sm"
          disabled={isPending}
          data-test="export-dropdown-btn"
        >
          {isPending ? (
            <Spinner className="mr-2 h-4 w-4" />
          ) : (
            <Download className="mr-2 h-4 w-4" />
          )}
          Export
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem
          onClick={() => handleExport('csv')}
          data-test="export-csv-btn"
        >
          <FileText className="mr-2 h-4 w-4" />
          Export as CSV
        </DropdownMenuItem>
        <DropdownMenuItem
          onClick={() => handleExport('xlsx')}
          data-test="export-xlsx-btn"
        >
          <FileSpreadsheet className="mr-2 h-4 w-4" />
          Export as Excel
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
