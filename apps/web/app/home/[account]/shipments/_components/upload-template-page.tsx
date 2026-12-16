'use client';

import { useCallback, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  AlertCircle,
  CheckCircle,
  ChevronRight,
  FileSpreadsheet,
  FileUp,
  Loader2,
  Plus,
} from 'lucide-react';
import * as XLSX from 'xlsx';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@kit/ui/collapsible';
import { StatCard } from '@kit/ui/stat-card';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';

import {
  downloadTemplateAction,
  parseUploadTemplate,
  confirmTemplateImport,
} from '../_lib/server/upload-actions';
import { TEMPLATE_COLUMNS } from '../_lib/template-columns';
import { PoLinkStatusPill } from './po-link-status-pill';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

interface ParsedChange {
  field: string;
  label: string;
  oldValue: string | null;
  newValue: string;
  isEtaEtd: boolean;
}

interface ParsedRow {
  rowNumber: number;
  poNumber: string;
  shipmentId: string | null;
  status: 'update' | 'create' | 'skip' | 'error' | 'no_po' | 'unmatched';
  errorReason?: string;
  changes: ParsedChange[];
  warnings: string[];
  // Phase 42 / D-09 / D-10: forwarded to confirmTemplateImport for create rows.
  purchaseOrderId?: string | null;
  orderPlacementDate?: string | null;
  createFields?: Record<string, string | null>;
  // Phase 45-04: round-trips the verbatim CSV cell for unmatched rows.
  // Matches server-side ParsedRow.rawPoReference (upload-actions.ts).
  rawPoReference?: string | null;
  // ST-019: HBL + container round-trip to confirm so it can group rows by
  // shipment and write each container to shipment_containers.
  shipmentNumber?: string | null;
  containerNumber?: string | null;
  // §4: containers already on the matched shipment, so the grouped preview can
  // flag which CSV containers are new. Parse→client only (not sent to confirm).
  existingContainers?: string[];
}

interface ParseResult {
  success: boolean;
  fileName: string;
  totalRows: number;
  rows: ParsedRow[];
  summary: {
    updateCount: number;
    createCount: number;
    skipCount: number;
    errorCount: number;
    noPoCount: number;
    unmatchedCount: number;
  };
}

interface ImportResult {
  success: boolean;
  importRef: string;
  updatedCount: number;
  createdCount: number;
  shipmentIds: string[];
}

interface UploadTemplatePageProps {
  accountId: string;
  accountSlug: string;
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// ----------------------------------------------------------------
// §4: HBL grouping for the review/preview.
// The data model is per-HBL (one shipment, many containers, M:N POs) but the
// CSV is one row per (PO + container). These helpers collapse rows that share
// an HBL into one preview line so a multi-container / multi-PO shipment shows
// once, with its containers as a collection. Grouping is display-only — the
// confirm payload stays per-row (confirm de-dupes by HBL itself).
// ----------------------------------------------------------------

interface GroupedPoLink {
  kind: 'matched' | 'nomatch' | 'unmatched' | 'no_po';
  poNumber: string;
  rawPoReference: string | null;
}

interface ShipmentGroup {
  key: string;
  hbl: string | null;
  rowNumbers: number[];
  // Shipment-level outcome (not PO-link status): a new shipment is 'create'
  // even when its PO is unmatched/blank; an existing one touched is 'update'.
  outcome: 'update' | 'create' | 'skip' | 'error';
  errorReason?: string;
  poLinks: GroupedPoLink[];
  containers: { value: string; isNew: boolean }[];
  changes: ParsedChange[];
  createFields?: Record<string, string | null>;
  warnings: string[];
}

function poLinkForRow(row: ParsedRow): GroupedPoLink | null {
  if (row.status === 'no_po') {
    return { kind: 'no_po', poNumber: '', rawPoReference: row.rawPoReference ?? null };
  }
  if (row.status === 'unmatched') {
    return {
      kind: 'unmatched',
      poNumber: row.poNumber,
      rawPoReference: row.rawPoReference ?? row.poNumber,
    };
  }
  if (!row.poNumber) return null;
  if (row.status === 'create') {
    return {
      kind: row.purchaseOrderId ? 'matched' : 'nomatch',
      poNumber: row.poNumber,
      rawPoReference: null,
    };
  }
  // 'update' / 'skip' — matched by HBL, PO carried verbatim.
  return { kind: 'matched', poNumber: row.poNumber, rawPoReference: null };
}

function groupRowsByHbl(rows: ParsedRow[]): ShipmentGroup[] {
  const order: string[] = [];
  const byKey = new Map<string, ShipmentGroup>();
  // Per-group accumulators used to derive the shipment-level outcome in the
  // same single pass (avoids an O(n²) re-scan of rows).
  const acc = new Map<
    string,
    { hasExisting: boolean; hasError: boolean; allSkip: boolean; errorReason?: string }
  >();

  for (const row of rows) {
    const hbl = row.shipmentNumber?.trim() || null;
    // Error rows are row-specific — a blank-PO error can share an HBL with valid
    // rows, so never fold it into that shipment's group (it would mark the whole
    // shipment as an error). Blank-HBL errors have no HBL to group by anyway.
    const key =
      row.status === 'error' ? `__row_${row.rowNumber}` : (hbl ?? `__row_${row.rowNumber}`);

    let group = byKey.get(key);
    if (!group) {
      group = {
        key,
        hbl,
        rowNumbers: [],
        outcome: 'skip',
        poLinks: [],
        containers: [],
        changes: [],
        warnings: [],
      };
      byKey.set(key, group);
      acc.set(key, { hasExisting: false, hasError: false, allSkip: true });
      order.push(key);
    }

    const a = acc.get(key)!;
    if (row.status === 'error') {
      a.hasError = true;
      a.errorReason = a.errorReason ?? row.errorReason;
    }
    if (row.shipmentId) a.hasExisting = true;
    if (row.status !== 'skip') a.allSkip = false;

    group.rowNumbers.push(row.rowNumber);

    // PO link pill (deduped).
    const link = poLinkForRow(row);
    if (
      link &&
      !group.poLinks.some(
        (l) =>
          l.kind === link.kind &&
          l.poNumber === link.poNumber &&
          l.rawPoReference === link.rawPoReference,
      )
    ) {
      group.poLinks.push(link);
    }

    // Containers as a collection, flagged new vs. existing.
    const container = row.containerNumber?.trim();
    if (container && !group.containers.some((c) => c.value === container)) {
      const isNew = !(row.existingContainers ?? []).includes(container);
      group.containers.push({ value: container, isNew });
    }

    // Merge milestone diffs (dedupe by field).
    for (const change of row.changes) {
      if (!group.changes.some((c) => c.field === change.field)) {
        group.changes.push(change);
      }
    }

    // Representative createFields for the create-row field count.
    if (!group.createFields && row.createFields) {
      group.createFields = row.createFields;
    }

    // Merge warnings (dedupe).
    for (const w of row.warnings) {
      if (!group.warnings.includes(w)) group.warnings.push(w);
    }
  }

  // Derive the shipment-level outcome per group from the accumulators.
  for (const key of order) {
    const group = byKey.get(key)!;
    const a = acc.get(key)!;

    if (a.hasError) {
      group.outcome = 'error';
      group.errorReason = a.errorReason;
    } else if (a.hasExisting) {
      group.outcome = a.allSkip ? 'skip' : 'update';
    } else {
      group.outcome = 'create';
    }
  }

  return order.map((key) => byKey.get(key)!);
}

// ----------------------------------------------------------------
// Component
// ----------------------------------------------------------------

export function UploadTemplatePage({ accountId, accountSlug }: UploadTemplatePageProps) {
  const router = useRouter();

  const [flowState, setFlowState] = useState<'empty' | 'preview'>('empty');
  const [parseResult, setParseResult] = useState<ParseResult | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [currentFile, setCurrentFile] = useState<{ name: string; size: number } | null>(null);

  const [isParsing, startParsing] = useTransition();
  const [isConfirming, startConfirming] = useTransition();
  const [isDownloading, startDownloading] = useTransition();

  const fileInputRef = useRef<HTMLInputElement>(null);

  // §4: collapse rows that share an HBL into one preview line. Display-only —
  // the confirm payload below stays per-row.
  const shipmentGroups = useMemo(
    () => (parseResult ? groupRowsByHbl(parseResult.rows) : []),
    [parseResult],
  );

  // §4 (Option 2): shipment-level counts for the summary cards.
  // Update / Create / Skip count distinct shipments (HBL groups); No PO and
  // Unmatched stay PO-link counts (per row) from the parse summary, since one
  // shipment can carry several PO references that each need fixing.
  const groupedCounts = useMemo(() => {
    let shipments = 0;
    let updateShipments = 0;
    let createShipments = 0;
    for (const g of shipmentGroups) {
      if (g.outcome === 'error') continue;
      shipments++;
      if (g.outcome === 'update') updateShipments++;
      else if (g.outcome === 'create') createShipments++;
    }
    return {
      shipments,
      updateShipments,
      createShipments,
      importableShipments: updateShipments + createShipments,
    };
  }, [shipmentGroups]);

  // ----------------------------------------------------------------
  // Download template
  // ----------------------------------------------------------------

  const handleDownloadTemplate = useCallback(() => {
    startDownloading(async () => {
      try {
        const result = await downloadTemplateAction({ accountId });
        if (!result.csv) {
          toast.error('Failed to generate template');
          return;
        }
        const blob = new Blob([result.csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url;
        link.download = 'trizel-shipment-template.csv';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        URL.revokeObjectURL(url);
      } catch {
        toast.error('Failed to download template');
      }
    });
  }, [accountId]);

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
          const result = await parseUploadTemplate({
            accountId,
            fileContent,
            fileName: file.name,
          });

          if (!result.success) {
            if (result.error === 'invalid_headers') {
              toast.error(
                `Invalid template headers. Expected: ${result.expected?.join(', ')}. Got: ${result.actual?.join(', ')}`,
              );
            } else {
              toast.error(result.error ?? 'Failed to parse file');
            }
            setCurrentFile(null);
            return;
          }

          setParseResult(result as ParseResult);
          // Phase 45 / gap fix: confirm imports all rows where status is
          // 'update' (with shipmentId), 'create', 'no_po', or 'unmatched'.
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
        // .xlsx is a binary (ZIP-based) format, not text — reading it with
        // FileReader.readAsText (like a .csv) yields raw ZIP header bytes
        // ("PK...") instead of rows. Parse it as a workbook and convert the
        // relevant sheet to CSV text first, then feed it through the same
        // CSV parser the server action already uses.
        file
          .arrayBuffer()
          .then((buffer) => {
            const workbook = XLSX.read(buffer, { type: 'array', cellDates: true });
            const sheetName = workbook.SheetNames.includes('Template')
              ? 'Template'
              : workbook.SheetNames[0];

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
      // Reset so the same file can be re-uploaded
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
  // Confirm import
  // ----------------------------------------------------------------

  const handleConfirmImport = useCallback(() => {
    if (!parseResult) return;

    // Phase 42 / Task 2.5: build payload to match ConfirmImportSchema.
    // UAT round 2 / gap 5: row selection removed — import all importable rows
    // ('update' with a shipmentId, 'create' regardless).
    const rowsToImport = parseResult.rows
      .filter(
        (r) =>
          (r.status === 'update' && r.shipmentId) ||
          r.status === 'create' ||
          r.status === 'no_po' ||
          r.status === 'unmatched',
      )
      .map((r) => {
        if (r.status === 'no_po' || r.status === 'unmatched') {
          return {
            status: r.status,
            shipmentId: r.shipmentId ?? null,
            poNumber: r.poNumber,
            purchaseOrderId: null,
            orderPlacementDate: r.orderPlacementDate ?? null,
            changes: [],
            createFields: r.createFields ?? {},
            rawPoReference: r.rawPoReference ?? null,
            shipmentNumber: r.shipmentNumber ?? null,
            containerNumber: r.containerNumber ?? null,
          };
        }
        if (r.status === 'create') {
          return {
            status: 'create' as const,
            shipmentId: null,
            poNumber: r.poNumber,
            purchaseOrderId: r.purchaseOrderId ?? null,
            orderPlacementDate: r.orderPlacementDate ?? null,
            changes: [],
            createFields: r.createFields ?? {},
            shipmentNumber: r.shipmentNumber ?? null,
            containerNumber: r.containerNumber ?? null,
          };
        }
        // status === 'update'
        return {
          status: 'update' as const,
          shipmentId: r.shipmentId,
          poNumber: r.poNumber,
          purchaseOrderId: null,
          orderPlacementDate: null,
          changes: r.changes.map((c) => ({
            field: c.field,
            oldValue: c.oldValue,
            newValue: c.newValue,
          })),
          shipmentNumber: r.shipmentNumber ?? null,
          containerNumber: r.containerNumber ?? null,
        };
      });

    if (rowsToImport.length === 0) return;

    startConfirming(async () => {
      try {
        const result = (await confirmTemplateImport({
          accountId,
          accountSlug,
          fileName: currentFile?.name ?? 'upload',
          rows: rowsToImport,
        })) as unknown as ImportResult;

        // UAT round 2: skip the success screen — toast + redirect to the
        // shipments list, matching the PO upload precedent
        // (po-upload-page.tsx:233-247). confirmTemplateImport's server-side
        // revalidatePath() ensures the destination renders fresh data.
        const updated = result.updatedCount ?? 0;
        const created = result.createdCount ?? 0;
        const parts: string[] = [];
        if (updated > 0) {
          parts.push(`${updated} shipment${updated === 1 ? '' : 's'} updated`);
        }
        if (created > 0) {
          parts.push(`${created} shipment${created === 1 ? '' : 's'} created`);
        }
        const summary =
          parts.length > 0 ? parts.join(', ') : 'no rows imported';
        toast.success(`Import complete — ${summary}`);

        router.push(`/home/${accountSlug}/shipments`);
      } catch {
        toast.error('Import failed. Please try again.');
      }
    });
  }, [accountId, accountSlug, currentFile, parseResult, router]);

  // ----------------------------------------------------------------
  // Reset
  // ----------------------------------------------------------------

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
      <div className="space-y-6" data-test="upload-page">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">
              <Trans i18nKey="teams:shipments.upload.headings.page" />
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            {/* Download Template */}
            <div className="flex items-center justify-between rounded-lg border p-4">
              <div>
                <p className="text-sm font-medium">
                  <Trans i18nKey="teams:shipments.upload.headings.downloadTemplate" />
                </p>
                <p className="text-muted-foreground text-xs">
                  <Trans i18nKey="teams:shipments.upload.helper.downloadTemplate" />
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={handleDownloadTemplate}
                disabled={isDownloading}
                data-test="download-template-btn"
              >
                {isDownloading ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <FileUp className="mr-2 h-4 w-4" />
                )}
                Download CSV
              </Button>
            </div>

            {/* Upload Zone */}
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
              data-test="upload-zone"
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
                      <Trans i18nKey="teams:shipments.upload.headings.dropzone" />
                    )}
                  </p>
                  <p className="text-muted-foreground text-xs">
                    {isParsing ? 'Please wait' : 'Drag & drop CSV/XLSX or click to browse'}
                  </p>
                </div>
              </div>
            </div>

            <p className="text-muted-foreground text-xs">
              <Trans i18nKey="teams:shipments.upload.helper.dropzone" />
            </p>
          </CardContent>
        </Card>

        {/* Column reference table */}
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">
              <Trans i18nKey="teams:shipments.upload.headings.templateColumns" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b">
                  <th className="pb-2 text-left font-medium">Column</th>
                  <th className="pb-2 text-left font-medium">Required</th>
                </tr>
              </thead>
              <tbody>
                {/* Driven by TEMPLATE_COLUMNS (single source of truth) so the
                    reference always matches the actual upload template + its
                    required rules. */}
                {TEMPLATE_COLUMNS.map((col) => (
                  <tr key={col.key} className="border-b last:border-0">
                    <td className="py-1.5 font-mono text-xs">{col.label}</td>
                    <td className="py-1.5">
                      {col.required ? (
                        <Badge variant="destructive" className="text-xs">
                          Required
                        </Badge>
                      ) : (
                        <span className="text-muted-foreground text-xs">Optional</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>
    );
  }

  // ----------------------------------------------------------------
  // Render: PREVIEW state
  // ----------------------------------------------------------------

  if (flowState === 'preview' && parseResult) {
    // §4: confirm-button count is now per-shipment (grouped), matching the
    // grouped preview. The confirm payload itself stays per-row.
    const importableCount = groupedCounts.importableShipments;

    return (
      <div className="space-y-4" data-test="upload-page">
        {/* File info — Phase 42 UAT round 2 / gap 4: top-right Cancel removed
            (Cancel still available in the sticky bottom action bar). */}
        <div>
          <p className="text-sm font-medium">{currentFile?.name}</p>
          <p className="text-muted-foreground text-xs">
            {currentFile ? formatBytes(currentFile.size) : ''} &middot;{' '}
            {parseResult.totalRows} {parseResult.totalRows === 1 ? 'row' : 'rows'}{' '}
            &rarr; {groupedCounts.shipments}{' '}
            {groupedCounts.shipments === 1 ? 'shipment' : 'shipments'}
          </p>
        </div>

        {/* StatCards. PO is mandatory on upload, so there's no "No PO" bucket;
            Unmatched (PO present but not on file) is still counted. */}
        <div className="grid gap-4 md:grid-cols-3 lg:grid-cols-5">
          <StatCard
            titleI18nKey="teams:shipments.upload.preview.stats.totalRows"
            value={parseResult.totalRows}
            icon={<FileSpreadsheet className="text-muted-foreground h-4 w-4" />}
            descriptionI18nKey="teams:shipments.upload.preview.stats.totalRowsDescription"
            dataTest="preview-stat-total-rows"
          />
          <StatCard
            titleI18nKey="teams:shipments.upload.preview.stats.toUpdate"
            value={groupedCounts.updateShipments}
            valueClassName="text-green-600 dark:text-green-400"
            icon={<CheckCircle className="h-4 w-4 text-green-600" />}
            descriptionI18nKey="teams:shipments.upload.preview.stats.toUpdateDescription"
            dataTest="preview-stat-to-update"
          />
          <StatCard
            titleI18nKey="teams:shipments.upload.preview.stats.toCreate"
            value={groupedCounts.createShipments}
            valueClassName="text-blue-600 dark:text-blue-400"
            icon={<Plus className="h-4 w-4 text-blue-600" />}
            descriptionI18nKey="teams:shipments.upload.preview.stats.toCreateDescription"
            dataTest="preview-stat-to-create"
          />
          <StatCard
            titleI18nKey="teams:shipments.upload.preview.stats.unmatched"
            value={parseResult.summary.unmatchedCount}
            valueClassName="text-amber-600 dark:text-amber-400"
            icon={<AlertCircle className="h-4 w-4 text-amber-600" />}
            descriptionI18nKey="teams:shipments.upload.preview.stats.unmatchedDescription"
            dataTest="preview-stat-unmatched"
          />
          <StatCard
            titleI18nKey="teams:shipments.upload.preview.stats.errors"
            value={parseResult.summary.errorCount}
            valueClassName="text-destructive"
            icon={<AlertCircle className="text-destructive h-4 w-4" />}
            descriptionI18nKey="teams:shipments.upload.preview.stats.errorsDescription"
            dataTest="preview-stat-errors"
          />
        </div>

        {/* Preview table */}
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full text-sm" data-test="preview-table">
                <thead>
                  {/* §4: one row per shipment (HBL), not per CSV row. */}
                  <tr className="border-b bg-muted/50">
                    <th className="px-3 py-2 text-left font-medium">Shipment (HBL)</th>
                    <th className="px-3 py-2 text-left font-medium">PO links</th>
                    <th className="px-3 py-2 text-left font-medium">Containers</th>
                    <th className="px-3 py-2 text-left font-medium">Status</th>
                    <th className="px-3 py-2 text-left font-medium">Changes</th>
                    <th className="px-3 py-2 text-left font-medium">Warnings / Errors</th>
                  </tr>
                </thead>
                <tbody>
                  {shipmentGroups.map((group) => (
                    <tr
                      key={group.key}
                      data-test={`preview-group-${group.hbl ?? group.rowNumbers[0]}`}
                      className={`border-b last:border-0 ${
                        group.outcome === 'error'
                          ? 'bg-destructive/5'
                          : group.outcome === 'create'
                            ? 'bg-blue-500/5'
                            : ''
                      }`}
                    >
                      {/* Shipment (HBL) + originating CSV rows */}
                      <td className="px-3 py-2 align-top">
                        <div className="font-mono text-xs">{group.hbl ?? '—'}</div>
                        <div className="text-muted-foreground text-[10px]">
                          {group.rowNumbers.length === 1
                            ? `Row ${group.rowNumbers[0]}`
                            : `Rows ${group.rowNumbers.join(', ')}`}
                        </div>
                      </td>

                      {/* PO links — consolidated across the shipment's rows. */}
                      <td className="px-3 py-2 align-top">
                        {group.poLinks.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {group.poLinks.map((link, i) =>
                              link.kind === 'no_po' || link.kind === 'unmatched' ? (
                                <PoLinkStatusPill
                                  key={`${link.kind}-${link.rawPoReference ?? i}`}
                                  status={link.kind}
                                  rawPoReference={link.rawPoReference ?? null}
                                />
                              ) : link.kind === 'matched' ? (
                                <Badge
                                  key={`matched-${link.poNumber}`}
                                  variant="outline"
                                  className="text-[10px]"
                                >
                                  {link.poNumber}
                                </Badge>
                              ) : (
                                <Badge
                                  key={`nomatch-${link.poNumber}`}
                                  variant="outline"
                                  className="text-[10px] opacity-60"
                                >
                                  {link.poNumber} · no matching PO
                                </Badge>
                              ),
                            )}
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>

                      {/* Containers — a collection, with new ones flagged. */}
                      <td className="px-3 py-2 align-top">
                        {group.containers.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {group.containers.map((c) => (
                              <span
                                key={c.value}
                                className={`rounded px-2 py-0.5 font-mono text-[10px] ${
                                  c.isNew
                                    ? 'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300'
                                    : 'bg-muted text-muted-foreground'
                                }`}
                              >
                                {c.value}
                                {c.isNew ? ' (new)' : ''}
                              </span>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>

                      {/* Status — shipment-level outcome (not PO-link status). */}
                      <td className="px-3 py-2 align-top">
                        {group.outcome === 'update' && (
                          <Badge variant="default">Update</Badge>
                        )}
                        {group.outcome === 'create' && (
                          <Badge variant="secondary">Create</Badge>
                        )}
                        {group.outcome === 'skip' && (
                          <Badge variant="outline" className="opacity-70">
                            Skipped
                          </Badge>
                        )}
                        {group.outcome === 'error' && (
                          <Badge variant="destructive" title={group.errorReason}>
                            Error
                          </Badge>
                        )}
                      </td>

                      {/* Changes — merged milestone diffs (update) or new-field
                          count (create). */}
                      <td className="px-3 py-2 align-top">
                        {group.outcome === 'create' && group.createFields
                          ? (() => {
                              const populated = TEMPLATE_COLUMNS.filter(
                                (col) =>
                                  col.key !== 'po_number' &&
                                  col.key !== 'container_number',
                              ).filter((col) => {
                                const v = group.createFields?.[col.key];
                                return v !== null && v !== undefined && v !== '';
                              });
                              if (populated.length === 0) {
                                return (
                                  <span className="text-muted-foreground text-xs">
                                    —
                                  </span>
                                );
                              }
                              return (
                                <Collapsible>
                                  <CollapsibleTrigger
                                    className="group inline-flex items-center gap-1 rounded text-xs text-blue-700 hover:underline dark:text-blue-300"
                                    data-test={`create-changes-toggle-${group.key}`}
                                  >
                                    <ChevronRight className="h-3 w-3 transition-transform group-data-[state=open]:rotate-90" />
                                    <span>
                                      {populated.length}{' '}
                                      {populated.length === 1 ? 'field' : 'fields'}
                                    </span>
                                  </CollapsibleTrigger>
                                  <CollapsibleContent className="mt-1">
                                    <div className="flex flex-wrap gap-1">
                                      {populated.map((col) => (
                                        <span
                                          key={col.key}
                                          className="rounded bg-blue-50 px-2 py-0.5 text-xs text-blue-700 dark:bg-blue-950 dark:text-blue-300"
                                        >
                                          <span className="font-medium">
                                            {col.label}:
                                          </span>{' '}
                                          <span>{group.createFields?.[col.key]}</span>
                                        </span>
                                      ))}
                                    </div>
                                  </CollapsibleContent>
                                </Collapsible>
                              );
                            })()
                          : group.changes.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {group.changes.map((change) => (
                              <div key={change.field} className="flex items-center gap-1 text-xs">
                                {change.isEtaEtd ? (
                                  <span className="rounded bg-purple-50 px-2 py-0.5 text-xs text-purple-700">
                                    {change.label}:{' '}
                                    <span className="text-muted-foreground">
                                      {change.oldValue ?? '—'}
                                    </span>
                                    {' → '}
                                    <span className="font-medium">{change.newValue}</span>
                                  </span>
                                ) : (
                                  <span className="text-xs">
                                    <span className="font-medium">{change.label}:</span>{' '}
                                    <span className="text-muted-foreground">
                                      {change.oldValue ?? '—'}
                                    </span>
                                    {' → '}
                                    <span className="font-medium">{change.newValue}</span>
                                  </span>
                                )}
                              </div>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>

                      {/* Warnings / errors — the error reason (if any) shown
                          inline in red, then any merged milestone warnings. */}
                      <td className="px-3 py-2 align-top">
                        {group.outcome === 'error' || group.warnings.length > 0 ? (
                          <div className="space-y-0.5">
                            {group.outcome === 'error' && group.errorReason ? (
                              <p className="text-destructive text-xs font-medium">
                                {group.errorReason}
                              </p>
                            ) : null}
                            {group.warnings.map((w, i) => (
                              <p key={i} className="text-xs text-amber-600">
                                {w}
                              </p>
                            ))}
                          </div>
                        ) : (
                          <span className="text-muted-foreground text-xs">—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>

        {/* Action bar — Phase 42 Gap 5d: sticky bottom matching PO upload precedent (po-upload-page.tsx:336-338).
            Negative horizontal margin neutralizes PageBody's lg:px-4 so the bar spans full width. */}
        <div
          className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:-mx-4"
          data-test="shipment-upload-action-bar-sticky"
        >
          <Button variant="outline" onClick={handleReset}>
            Cancel
          </Button>
          <Button
            onClick={handleConfirmImport}
            disabled={importableCount === 0 || isConfirming}
            data-test="confirm-import-btn"
          >
            {isConfirming ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Importing...
              </>
            ) : (
              `Confirm Import (${importableCount})`
            )}
          </Button>
        </div>
      </div>
    );
  }

  return null;
}
