'use client';

import { Fragment, useRef, useState, useTransition } from 'react';

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  FileSpreadsheet,
  List,
  Loader2,
} from 'lucide-react';

import { useRouter } from 'next/navigation';
import { useTranslation } from 'react-i18next';

import { Button } from '@kit/ui/button';
import { Card, CardContent } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';
import { toast } from '@kit/ui/sonner';
import { StatCard } from '@kit/ui/stat-card';
import { Trans } from '@kit/ui/trans';

import type { ParsedPo } from '../_lib/server/po-upload-actions';
import {
  confirmPoUploadAction,
  parsePoUploadAction,
} from '../_lib/server/po-upload-page-actions';

import { PoPreviewTable } from './po-preview-table';

const MAX_FILE_SIZE = 10_485_760; // 10 MiB
const ALLOWED_EXTENSIONS = ['.xlsx'];
const ALLOWED_MIME_TYPES = [
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
];

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

interface PoUploadPageProps {
  accountSlug: string;
  accountId: string;
}

export function PoUploadPage({ accountSlug, accountId }: PoUploadPageProps) {
  // WR-05: useTranslation gives us imperative `t` for toast strings (toast.error
  // takes a plain string, not JSX, so we cannot use <Trans/> there). Visible
  // copy in JSX uses the <Trans/> component instead.
  const { t } = useTranslation('purchase-orders');
  const router = useRouter();

  const [flowState, setFlowState] = useState<'empty' | 'preview'>('empty');
  const [isDragOver, setIsDragOver] = useState(false);
  const [parsedPos, setParsedPos] = useState<ParsedPo[]>([]);
  const [currentFile, setCurrentFile] = useState<File | null>(null);
  const [isParsing, startParsing] = useTransition();
  const [isConfirming, startConfirming] = useTransition();
  const fileInputRef = useRef<HTMLInputElement>(null);
  // WR-01: monotonically-increasing request id used to discard stale parse results.
  // useTransition cannot be cancelled, so we tag each parse and ignore late-arriving
  // results whose generation does not match the current value. handleCancel bumps
  // the counter to invalidate any in-flight request without resurrecting state.
  const requestIdRef = useRef(0);

  // WR-03: trigger the template download via a transient anchor instead of
  // `window.location.href = ...`. The template route streams a binary
  // .xlsx with `Content-Disposition: attachment`, but assigning to
  // window.location.href performs a full document navigation that destroys
  // in-memory preview state (parsedPos, currentFile, flowState). A
  // programmatically-clicked anchor with the same URL surfaces the file as a
  // browser download without leaving the page, so users keep their preview.
  function downloadTemplate() {
    const link = document.createElement('a');
    link.href = `/home/${accountSlug}/purchase-orders/download-template`;
    link.rel = 'noopener';
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    if (isParsing) return; // D-10: anti-double-fire

    // D-11: multi-file rejection FIRST
    if (files.length > 1) {
      toast.error(t('upload.errors.tooManyFiles'));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const file = files[0];
    if (!file) return;

    const ext = '.' + (file.name.split('.').pop()?.toLowerCase() ?? '');
    const extensionOk = ALLOWED_EXTENSIONS.includes(ext);
    const mimeOk = ALLOWED_MIME_TYPES.includes(file.type);

    if (!extensionOk && !mimeOk) {
      // D-09 / WR-03: wrong-type toast with Download Template action
      toast.error(t('upload.errors.wrongType'), {
        action: {
          label: t('upload.actions.downloadTemplate'),
          onClick: downloadTemplate,
        },
      });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    if (file.size > MAX_FILE_SIZE) {
      // D-10: oversize toast (IN-03 will reconcile MB vs MiB copy)
      toast.error(t('upload.errors.tooLarge'));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // D-10 anti-double-fire — gate before any state mutation
    if (isParsing) return;

    setCurrentFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';

    // WR-01: tag this parse so a later handleCancel (or a superseding upload)
    // can invalidate any in-flight transition by bumping requestIdRef.
    const requestId = ++requestIdRef.current;

    startParsing(async () => {
      // CR-01: action now consumes a typed { accountId, file } object via the
      // enhanceAction Zod schema; FormData is no longer the transport. The
      // server-side has_permission check uses accountId.
      const result = await parsePoUploadAction({ accountId, file });

      // WR-01: discard stale results — handleCancel or a superseding upload
      // bumped the counter, so applying setParsedPos / setFlowState here would
      // resurrect the cancelled preview state.
      if (requestId !== requestIdRef.current) return;

      if (!result.success) {
        // D-12 / CR-01: map error code → toast copy with Download Template action (D-13).
        // 'forbidden' collapses to a generic message — never enumerate permission state
        // across tenants.
        const messageKey =
          result.error === 'invalid_xlsx'
            ? 'upload.errors.invalidXlsx'
            : result.error === 'empty_workbook'
              ? 'upload.errors.emptyWorkbook'
              : 'upload.errors.forbidden';

        toast.error(t(messageKey), {
          action: {
            label: t('upload.actions.downloadTemplate'),
            onClick: downloadTemplate, // WR-03: in-page download, no full reload
          },
        });

        setCurrentFile(null);
        return; // NO transition — stay in 'empty'
      }

      // D-11: transition to preview even when result.pos.length === 0
      // (No-POs-found branch handled by the preview JSX below)
      setParsedPos(result.pos);
      setFlowState('preview');
    });
  }

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(true);
  }

  function handleDragLeave() {
    setIsDragOver(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragOver(false);
    handleFiles(e.dataTransfer.files);
  }

  function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    handleFiles(e.target.files);
  }

  function handleCancel() {
    // WR-01: invalidate any in-flight parse before clearing state. The transition
    // may still be pending (useTransition cannot be cancelled), so we bump the
    // generation counter — the late-arriving result then no-ops at the
    // requestId check above.
    requestIdRef.current++;
    setFlowState('empty');
    setParsedPos([]);
    setCurrentFile(null);
    // isParsing is managed by useTransition — auto-resets when transition settles.
    // No manual reset needed.
    if (fileInputRef.current) fileInputRef.current.value = '';
  }

  // Phase 41 (D-discretion): handleConfirm wires the preview-state Confirm button to the
  // confirmPoUploadAction. WR-01-style stale-result discard from Phase 40 is NOT needed
  // here — confirm is single-shot (button disabled during isConfirming, so the user
  // cannot trigger a second confirm before the first settles).
  function handleConfirm() {
    startConfirming(async () => {
      const result = await confirmPoUploadAction({
        accountId,
        pos: parsedPos,
        rawFileName: currentFile?.name ?? null,
      });

      if (!result.success) {
        // D-16: discriminated-union 'forbidden' | 'invalid_input' → toast.
        // 'forbidden' collapses to a generic message — never enumerate permission state
        // across tenants (mirrors Phase 40 D-12 posture).
        const messageKey =
          result.error === 'forbidden'
            ? 'upload.errors.forbidden'
            : 'upload.errors.invalidInput';
        toast.error(t(messageKey));
        return;
      }

      // TRZ-55: skip the intermediate success screen — surface the result via toast
      // and redirect immediately to the PO list. revalidatePath() in confirmPoUpload
      // ensures the destination renders fresh data on landing.
      const { created, updated, errors } = result;
      if (errors.length > 0) {
        toast.warning(
          t('upload.toast.partialSuccess', {
            created,
            updated,
            errors: errors.length,
          }),
        );
      } else {
        toast.success(
          t('upload.toast.success', { created, updated }),
        );
      }
      router.push(`/home/${accountSlug}/purchase-orders`);
    });
  }

  if (flowState === 'preview') {
    const errored = parsedPos.filter((p) => p.errors.length > 0);
    const isBlocked = errored.length > 0;
    // Bug 3: count of ready POs (no errors) for dynamic Confirm Upload label
    const readyCount = parsedPos.filter(
      (p) => p.po_number !== '__no_po__' && p.errors.length === 0,
    ).length;

    return (
      <div className="space-y-4" data-test="po-preview-page">
        {/* D-05: file metadata strip (Bug 2: removed duplicate top Cancel button) */}
        <div>
          <p className="text-sm font-medium">{currentFile?.name}</p>
          <p className="text-muted-foreground text-xs">
            <Trans
              i18nKey="purchase-orders:upload.preview.fileMeta"
              values={{
                size: currentFile ? formatBytes(currentFile.size) : '',
                count: parsedPos.length,
              }}
              defaults="{{size}} · {{count}} POs parsed"
            />
          </p>
        </div>

        {/* D-04: 4-stat summary cards — chrome matches the PO Dashboard pattern */}
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
          <StatCard
            titleI18nKey="purchase-orders:upload.preview.stats.posFound"
            value={parsedPos.filter((p) => p.po_number !== '__no_po__').length}
            icon={<FileSpreadsheet className="text-muted-foreground h-4 w-4" />}
            descriptionI18nKey="purchase-orders:upload.preview.stats.posFoundDescription"
            dataTest="preview-stat-pos-found"
          />
          <StatCard
            titleI18nKey="purchase-orders:upload.preview.stats.lineItems"
            value={parsedPos.reduce((sum, p) => sum + p.line_items.length, 0)}
            icon={<List className="text-muted-foreground h-4 w-4" />}
            descriptionI18nKey="purchase-orders:upload.preview.stats.lineItemsDescription"
            dataTest="preview-stat-line-items"
          />
          <StatCard
            titleI18nKey="purchase-orders:upload.preview.stats.ready"
            value={parsedPos.filter((p) => p.errors.length === 0).length}
            valueClassName="text-green-600 dark:text-green-400"
            icon={<CheckCircle className="h-4 w-4 text-green-600" />}
            descriptionI18nKey="purchase-orders:upload.preview.stats.readyDescription"
            dataTest="preview-stat-ready"
          />
          <StatCard
            titleI18nKey="purchase-orders:upload.preview.stats.withErrors"
            value={errored.length}
            valueClassName="text-destructive"
            icon={<AlertCircle className="text-destructive h-4 w-4" />}
            descriptionI18nKey="purchase-orders:upload.preview.stats.withErrorsDescription"
            dataTest="preview-stat-errored"
          />
        </div>

        {/* D-11: No-POs-found branch — replaces table when zero data rows */}
        {parsedPos.length === 0 ? (
          <Card data-test="po-no-pos-found">
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <FileSpreadsheet className="text-muted-foreground h-10 w-10" />
              <p className="text-sm font-medium">
                <Trans
                  i18nKey="purchase-orders:upload.preview.noPos.title"
                  defaults="No POs found in this file."
                />
              </p>
              <p className="text-muted-foreground text-xs">
                <Trans
                  i18nKey="purchase-orders:upload.preview.noPos.hint"
                  defaults="Make sure your data starts on row 5 below the template headers."
                />
              </p>
            </CardContent>
          </Card>
        ) : (
          <PoPreviewTable pos={parsedPos} />
        )}

        {/* D-09: bottom action bar — Cancel always; Confirm hidden when pos.length === 0 (D-11).
            TRZ-59: sticky to viewport bottom so confirm/cancel are reachable
            without scrolling past 100+ rows. Negative horizontal margin
            neutralizes PageBody's lg:px-4 so the bar spans full width. */}
        <div
          className="sticky bottom-0 z-10 -mx-4 flex justify-end gap-3 border-t bg-background/95 px-4 py-3 backdrop-blur supports-[backdrop-filter]:bg-background/80 lg:-mx-4"
          data-test="po-action-bar-sticky"
        >
          <Button
            variant="outline"
            onClick={handleCancel}
            data-test="po-cancel-btn"
          >
            <Trans
              i18nKey="purchase-orders:upload.actions.cancel"
              defaults="Cancel"
            />
          </Button>
          {parsedPos.length > 0 && (
            <Button
              onClick={handleConfirm}
              disabled={
                isBlocked || isParsing || isConfirming || parsedPos.length === 0
              }
              data-test="po-confirm-upload-btn"
              aria-describedby={isBlocked ? 'po-confirm-helper-text' : undefined}
            >
              {isConfirming ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    data-test="po-confirming-spinner"
                  />
                  <Trans
                    i18nKey="purchase-orders:upload.actions.importing"
                    defaults="Importing…"
                  />
                </>
              ) : (
                <Trans
                  i18nKey="purchase-orders:upload.actions.confirmUploadCount"
                  values={{ count: readyCount }}
                />
              )}
            </Button>
          )}
        </div>

        {/* D-06: helper text — only when blocked by errors */}
        {isBlocked && (
          <p
            id="po-confirm-helper-text"
            className="text-destructive text-right text-xs"
          >
            <Trans
              i18nKey="purchase-orders:upload.preview.blockedHelper"
              values={{ count: errored.length }}
              defaults="Fix errors in {{count}} PO before confirming."
            />
          </p>
        )}
      </div>
    );
  }

  // TRZ-55: removed the intermediate 'confirmed' success screen. handleConfirm
  // now toasts the result and pushes to the PO list directly.

  // flowState === 'empty' — render below
  return (
    <div data-test="po-upload-page">
      <div
        className={cn(
          'relative cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors',
          'mx-auto mt-8 max-w-2xl',
          isDragOver
            ? 'border-primary bg-primary/5'
            : 'border-muted-foreground/30 hover:border-muted-foreground/50',
          isParsing && 'pointer-events-none opacity-60', // D-10
        )}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => !isParsing && fileInputRef.current?.click()} // D-10
        data-test="po-upload-dropzone"
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".xlsx"
          className="hidden"
          onChange={handleInputChange}
          data-test="po-upload-file-input"
        />

        <div className="flex flex-col items-center gap-4">
          {isParsing ? (
            <Loader2
              className="text-muted-foreground h-10 w-10 animate-spin"
              data-test="po-parsing-spinner"
            />
          ) : (
            <FileSpreadsheet className="text-muted-foreground h-10 w-10" />
          )}

          <div className="space-y-2">
            <p className="text-sm font-medium">
              {isParsing ? (
                <Trans
                  i18nKey="purchase-orders:upload.dropzone.parsingTitle"
                  values={{
                    filename:
                      currentFile?.name ??
                      t('upload.dropzone.parsingFallbackName'),
                  }}
                  defaults="Parsing {{filename}}…"
                />
              ) : (
                <Trans
                  i18nKey="purchase-orders:upload.dropzone.idleTitle"
                  defaults="Drop Excel file here or browse"
                />
              )}
            </p>
            <p className="text-muted-foreground text-xs">
              {isParsing ? (
                <Trans
                  i18nKey="purchase-orders:upload.dropzone.parsingHint"
                  defaults="Please wait"
                />
              ) : (
                <Trans
                  i18nKey="purchase-orders:upload.dropzone.idleHint"
                  defaults="Accepts .xlsx files using the PO Upload Template"
                />
              )}
            </p>
          </div>
          {/* Browse button stays unchanged from Phase 36 */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={(e) => {
              e.stopPropagation();
              if (!isParsing) fileInputRef.current?.click();
            }}
            data-test="po-upload-browse-btn"
          >
            <Trans
              i18nKey="purchase-orders:upload.dropzone.browseButton"
              defaults="Browse"
            />
          </Button>
        </div>
      </div>
    </div>
  );
}
