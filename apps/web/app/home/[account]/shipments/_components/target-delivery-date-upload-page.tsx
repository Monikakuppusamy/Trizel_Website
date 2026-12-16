'use client';

import { useCallback, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle,
  Copy,
  FileSpreadsheet,
  FileUp,
  Loader2,
  MinusCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { StatCard } from '@kit/ui/stat-card';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';

import {
  confirmTargetDeliveryUploadAction,
  parseTargetDeliveryUploadAction,
} from '../_lib/server/target-delivery-date-actions';

// ----------------------------------------------------------------
// Types (mirror target-delivery-date-upload.ts server types)
// ----------------------------------------------------------------

interface ParsedRow {
  rowNumber: number;
  shipmentNumber: string;
  shipmentId: string | null;
  status: 'update' | 'no_change' | 'unmatched' | 'duplicate' | 'error';
  errorReason?: string;
  oldValue: string | null;
  newValue: string | null;
}

interface ParseResult {
  success: boolean;
  fileName: string;
  totalRows: number;
  rows: ParsedRow[];
  summary: {
    updateCount: number;
    noChangeCount: number;
    unmatchedCount: number;
    duplicateCount: number;
    errorCount: number;
  };
}

interface ConfirmResult {
  success: boolean;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  errors: { shipmentNumber: string; reason: string }[];
}

interface TargetDeliveryDateUploadPageProps {
  accountId: string;
  accountSlug: string;
}

const SAMPLE_CSV = 'HBL,Target Delivery Date\nHBL123456,2026-09-15\n';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const STATUS_BADGE: Record<
  ParsedRow['status'],
  { label: string; variant: 'default' | 'secondary' | 'destructive' | 'outline' }
> = {
  update: { label: 'Update', variant: 'default' },
  no_change: { label: 'No Change', variant: 'outline' },
  unmatched: { label: 'Unmatched', variant: 'secondary' },
  duplicate: { label: 'Duplicate', variant: 'destructive' },
  error: { label: 'Error', variant: 'destructive' },
};

export function TargetDeliveryDateUploadPage({
  accountId,
  accountSlug,
}: TargetDeliveryDateUploadPageProps) {
  const router = useRouter();

  const [flowState, setFlowState] = useState<'empty' | 'preview'>('empty');
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [currentFile, setCurrentFile] = useState<{ name: string; size: number } | null>(null);

  const [isParsing, startParsing] = useTransition();
  const [isConfirming, startConfirming] = useTransition();

  const fileInputRef = useRef<HTMLInputElement>(null);

  const importableCount = useMemo(
    () => parseResult?.rows.filter((r) => r.status === 'update').length ?? 0,
    [parseResult],
  );

  // ----------------------------------------------------------------
  // Sample template download (static — no server round trip needed)
  // ----------------------------------------------------------------

  const handleDownloadSample = useCallback(() => {
    const blob = new Blob([SAMPLE_CSV], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'trizel-target-delivery-dates-sample.csv';
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, []);

  // ----------------------------------------------------------------
  // File handling
  // ----------------------------------------------------------------

  const parseFileContent = useCallback(
    (file: File, fileContent: string | null) => {
      if (!fileContent) {
        toast.error('Failed to read file');
        setCurrentFile(null);
        return;
      }

      startParsing(async () => {
        try {
          const result = await parseTargetDeliveryUploadAction({
            accountId,
            fileContent,
            fileName: file.name,
          });

          if (!result.success) {
            if (result.error === 'invalid_headers') {
              toast.error(
                `Invalid headers. Expected columns matching: ${result.expected?.join(', ')}. Got: ${result.actual?.join(', ')}`,
              );
            } else {
              toast.error(result.error ?? 'Failed to parse file');
            }
            setCurrentFile(null);
            return;
          }

          setParseResult(result as ParseResult);
          setFlowState('preview');
        } catch {
          toast.error('Failed to parse file. Please try again.');
          setCurrentFile(null);
        }
      });
    },
    [accountId],
  );

  const processFile = useCallback(
    (file: File) => {
      if (!file.name.endsWith('.csv') && !file.name.endsWith('.xlsx')) {
        toast.error('Please upload a CSV or XLSX file (.csv, .xlsx)');
        return;
      }

      setCurrentFile({ name: file.name, size: file.size });

      if (file.name.endsWith('.xlsx')) {
        file
          .arrayBuffer()
          .then((buffer) => {
            const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
            const sheetName = workbook.SheetNames[0];

            if (!sheetName) {
              toast.error('No worksheets found in the file');
              setCurrentFile(null);
              return;
            }

            const worksheet = workbook.Sheets[sheetName];

            if (!worksheet) {
              toast.error('No worksheets found in the file');
              setCurrentFile(null);
              return;
            }

            const csv = XLSX.utils.sheet_to_csv(worksheet, { dateNF: 'yyyy-mm-dd' });
            parseFileContent(file, csv);
          })
          .catch(() => {
            toast.error('Failed to read file');
            setCurrentFile(null);
          });
        return;
      }

      const reader = new FileReader();
      reader.onload = (e) => {
        parseFileContent(file, e.target?.result as string | null);
      };
      reader.readAsText(file);
    },
    [parseFileContent],
  );

  const handleFileChange = useCallback(
    (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      if (file) processFile(file);
      e.target.value = '';
    },
    [processFile],
  );

  const handleDrop = useCallback(
    (e: React.DragEvent) => {
      e.preventDefault();
      setIsDragOver(false);
      const file = e.dataTransfer.files?.[0];
      if (file) processFile(file);
    },
    [processFile],
  );

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  }, []);

  const handleDragLeave = useCallback(() => {
    setIsDragOver(false);
  }, []);

  // ----------------------------------------------------------------
  // Confirm update
  // ----------------------------------------------------------------

  const handleConfirm = useCallback(() => {
    if (!parseResult) return;

    const rowsToUpdate = parseResult.rows
      .filter((r) => r.status === 'update' && r.shipmentId && r.newValue)
      .map((r) => ({
        shipmentId: r.shipmentId as string,
        shipmentNumber: r.shipmentNumber,
        oldValue: r.oldValue,
        newValue: r.newValue as string,
      }));

    if (rowsToUpdate.length === 0) return;

    startConfirming(async () => {
      try {
        const result = (await confirmTargetDeliveryUploadAction({
          accountId,
          rows: rowsToUpdate,
        })) as ConfirmResult;

        if (result.errorCount > 0) {
          toast.warning(
            `Updated ${result.updatedCount} shipment${result.updatedCount === 1 ? '' : 's'} — ${result.errorCount} row${result.errorCount === 1 ? '' : 's'} failed`,
          );
        } else {
          toast.success(
            `Target delivery date updated for ${result.updatedCount} shipment${result.updatedCount === 1 ? '' : 's'}`,
          );
        }

        router.push(`/home/${accountSlug}/shipments`);
      } catch {
        toast.error('Update failed. Please try again.');
      }
    });
  }, [accountId, accountSlug, parseResult, router]);

  const handleReset = useCallback(() => {
    setFlowState('empty');
    setParseResult(null);
    setCurrentFile(null);
  }, []);

  // ----------------------------------------------------------------
  // Render: EMPTY state
  // ----------------------------------------------------------------

  if (flowState === 'empty') {
    return (
      <div className="space-y-6" data-test="target-delivery-upload-page">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              <Trans i18nKey="teams:shipments.targetDeliveryUpload.headings.page" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="flex items-center justify-between rounded-lg border p-4">
              <div>
                <p className="text-sm font-medium">Sample File</p>
                <p className="text-muted-foreground text-xs">
                  Two columns: HBL, Target Delivery Date (YYYY-MM-DD)
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownloadSample}
                data-test="download-sample-btn"
              >
                <Copy className="mr-2 h-4 w-4" />
                Download Sample
              </Button>
            </div>

            <div
              className={`relative cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors ${
                isDragOver
                  ? 'border-primary bg-primary/5'
                  : 'border-muted-foreground/30 hover:border-muted-foreground/50'
              } ${isParsing ? 'pointer-events-none opacity-60' : ''}`}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={() => !isParsing && fileInputRef.current?.click()}
              data-test="target-delivery-upload-zone"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.xlsx"
                className="hidden"
                onChange={handleFileChange}
              />
              <div className="flex flex-col items-center gap-3">
                {isParsing ? (
                  <Loader2 className="text-primary h-10 w-10 animate-spin" />
                ) : (
                  <FileUp className="text-muted-foreground h-10 w-10" />
                )}
                <div>
                  <p className="text-sm font-medium">
                    {isParsing ? (
                      'Parsing file…'
                    ) : (
                      <Trans i18nKey="teams:shipments.targetDeliveryUpload.headings.dropzone" />
                    )}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {isParsing ? 'Please wait' : 'Drag & drop CSV/XLSX or click to browse'}
                  </p>
                </div>
              </div>
            </div>

            <p className="text-muted-foreground text-xs">
              <Trans i18nKey="teams:shipments.targetDeliveryUpload.helper.dropzone" />
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              <Trans i18nKey="teams:shipments.targetDeliveryUpload.headings.columns" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="pb-2 text-left font-medium">Column</th>
                  <th className="pb-2 text-left font-medium">Required</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b">
                  <td className="py-1.5 font-mono text-xs">HBL</td>
                  <td className="py-1.5">
                    <Badge variant="destructive" className="text-xs">
                      Required
                    </Badge>
                  </td>
                </tr>
                <tr>
                  <td className="py-1.5 font-mono text-xs">Target Delivery Date</td>
                  <td className="py-1.5">
                    <Badge variant="destructive" className="text-xs">
                      Required
                    </Badge>
                  </td>
                </tr>
              </tbody>
            </table>
            <p className="text-muted-foreground text-xs">
              <Trans i18nKey="teams:shipments.targetDeliveryUpload.helper.columns" />
            </p>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ----------------------------------------------------------------
  // Render: PREVIEW state
  // ----------------------------------------------------------------

  if (flowState === 'preview' && parseResult) {
    return (
      <div className="space-y-4" data-test="target-delivery-upload-page">
        <div>
          <p className="text-sm font-medium">{currentFile?.name}</p>
          <p className="text-muted-foreground text-xs">
            {currentFile ? formatBytes(currentFile.size) : ''} &middot;{' '}
            {parseResult.totalRows} {parseResult.totalRows === 1 ? 'row' : 'rows'}
          </p>
        </div>

        <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-5">
          <StatCard
            titleI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.totalRows"
            value={parseResult.totalRows}
            icon={<FileSpreadsheet className="text-muted-foreground h-4 w-4" />}
            descriptionI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.totalRowsDescription"
            dataTest="preview-stat-total-rows"
          />
          <StatCard
            titleI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.toUpdate"
            value={parseResult.summary.updateCount}
            valueClassName="text-green-600 dark:text-green-400"
            icon={<CheckCircle className="h-4 w-4 text-green-600" />}
            descriptionI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.toUpdateDescription"
            dataTest="preview-stat-to-update"
          />
          <StatCard
            titleI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.noChange"
            value={parseResult.summary.noChangeCount}
            icon={<MinusCircle className="text-muted-foreground h-4 w-4" />}
            descriptionI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.noChangeDescription"
            dataTest="preview-stat-no-change"
          />
          <StatCard
            titleI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.unmatched"
            value={parseResult.summary.unmatchedCount}
            valueClassName="text-amber-600 dark:text-amber-400"
            icon={<AlertCircle className="h-4 w-4 text-amber-600" />}
            descriptionI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.unmatchedDescription"
            dataTest="preview-stat-unmatched"
          />
          <StatCard
            titleI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.errors"
            value={parseResult.summary.duplicateCount + parseResult.summary.errorCount}
            valueClassName="text-destructive"
            icon={<AlertCircle className="text-destructive h-4 w-4" />}
            descriptionI18nKey="teams:shipments.targetDeliveryUpload.preview.stats.errorsDescription"
            dataTest="preview-stat-errors"
          />
        </div>

        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-test="target-delivery-preview-table">
                <thead>
                  <tr className="border-b bg-muted/50">
                    <th className="px-3 py-2 text-left font-medium">Row</th>
                    <th className="px-3 py-2 text-left font-medium">HBL</th>
                    <th className="px-3 py-2 text-left font-medium">Current Target Date</th>
                    <th className="px-3 py-2 text-left font-medium">New Target Date</th>
                    <th className="px-3 py-2 text-left font-medium">Status</th>
                    <th className="px-3 py-2 text-left font-medium">Notes</th>
                  </tr>
                </thead>
                <tbody>
                  {parseResult.rows.map((row) => {
                    const badge = STATUS_BADGE[row.status];
                    return (
                      <tr
                        key={row.rowNumber}
                        data-test={`preview-row-${row.rowNumber}`}
                        className={`border-b last:border-0 ${
                          row.status === 'error' || row.status === 'duplicate'
                            ? 'bg-destructive/5'
                            : row.status === 'update'
                              ? 'bg-blue-500/5'
                              : ''
                        }`}
                      >
                        <td className="px-3 py-2 align-top text-xs">{row.rowNumber}</td>
                        <td className="px-3 py-2 align-top font-mono text-xs">
                          {row.shipmentNumber || '—'}
                        </td>
                        <td className="px-3 py-2 align-top text-xs">{row.oldValue ?? '—'}</td>
                        <td className="px-3 py-2 align-top text-xs font-medium">
                          {row.newValue ?? '—'}
                        </td>
                        <td className="px-3 py-2 align-top">
                          <Badge variant={badge.variant}>{badge.label}</Badge>
                        </td>
                        <td className="px-3 py-2 align-top text-xs">
                          {row.errorReason ? (
                            <span className="text-destructive">{row.errorReason}</span>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        <div
          className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:-mx-4"
          data-test="target-delivery-upload-action-bar-sticky"
        >
          <Button variant="outline" onClick={handleReset}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirm}
            disabled={importableCount === 0 || isConfirming}
            data-test="confirm-target-delivery-update-btn"
          >
            {isConfirming ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Updating...
              </>
            ) : (
              `Confirm Update (${importableCount})`
            )}
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
