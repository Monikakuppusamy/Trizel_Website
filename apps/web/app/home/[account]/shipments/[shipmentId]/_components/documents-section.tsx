'use client';

import { useState, useTransition } from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Download, Upload } from 'lucide-react';
import { useRouter } from 'next/navigation';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { cn } from '@kit/ui/cn';
import { toast } from '@kit/ui/sonner';
import { Spinner } from '@kit/ui/spinner';
import { Switch } from '@kit/ui/switch';

import {
  downloadDocumentAction,
  setDocumentLspVisibilityAction,
} from '../../_lib/server/document-actions';
import { DOCUMENT_TYPE_LABELS } from '../../_lib/document-validation';
import { UploadDocumentModal } from './upload-document-modal';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface DocumentRow {
  id: string;
  account_id: string;
  document_type: string;
  custom_type_label: string | null;
  version_number: number;
  status: string;
  file_name: string;
  file_size: number;
  mime_type: string;
  /** NULL after the uploading user is deleted (Phase 32 ON DELETE SET NULL). */
  uploaded_by: string | null;
  /** Resolved display name of the uploader (enriched by the page; optional). */
  uploaded_by_name?: string;
  /** Which side uploaded it: shipper (owner) or the linked LSP (vendor). */
  uploaded_by_side?: 'shipper' | 'lsp';
  /** When false, a shipper-uploaded doc is hidden from the LSP. */
  visible_to_lsp?: boolean;
  created_at: string;
}

export interface DocumentsSectionProps {
  documents: DocumentRow[];
  accountId: string;
  entityId: string;
  entityType?: 'hbl' | 'container';
  canUpload?: boolean;
  /** True when the current viewer is the shipment owner (shipper) account. */
  viewerIsOwner?: boolean;
  /** True when the viewer may toggle LSP visibility of shipper-uploaded docs. */
  canManageVisibility?: boolean;
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function formatUploadDate(isoString: string): string {
  return new Date(isoString).toLocaleDateString('en-AU', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getDocumentTypeLabel(documentType: string, customTypeLabel: string | null): string {
  if (documentType === 'other' && customTypeLabel) {
    return customTypeLabel;
  }
  return DOCUMENT_TYPE_LABELS[documentType] ?? documentType;
}

// Group key is document_type, with 'other' further disambiguated by custom_type_label
function getGroupKey(doc: DocumentRow): string {
  if (doc.document_type === 'other') {
    return `other__${(doc.custom_type_label ?? '').toLowerCase()}`;
  }
  return doc.document_type;
}

interface DocumentGroup {
  key: string;
  label: string;
  active: DocumentRow | null;
  superseded: DocumentRow[];
}

function groupDocuments(documents: DocumentRow[]): DocumentGroup[] {
  const groupMap = new Map<string, DocumentGroup>();

  for (const doc of documents) {
    const key = getGroupKey(doc);

    if (!groupMap.has(key)) {
      groupMap.set(key, {
        key,
        label: getDocumentTypeLabel(doc.document_type, doc.custom_type_label),
        active: null,
        superseded: [],
      });
    }

    const group = groupMap.get(key)!;

    if (doc.status === 'active') {
      group.active = doc;
    } else {
      group.superseded.push(doc);
    }
  }

  // Sort superseded by version_number descending (newest first) — query already does this
  // but we sort here too in case the caller passes unsorted data
  for (const group of groupMap.values()) {
    group.superseded.sort((a, b) => b.version_number - a.version_number);
  }

  return Array.from(groupMap.values());
}

// ----------------------------------------------------------------
// Document row (used for both active and superseded rows)
// ----------------------------------------------------------------

interface DocRowProps {
  doc: DocumentRow;
  accountId: string;
  muted?: boolean;
  canManageVisibility?: boolean;
  onDownloadStart: (id: string) => void;
  onDownloadEnd: (id: string) => void;
  downloadingId: string | null;
}

function DocRow({
  doc,
  accountId,
  muted = false,
  canManageVisibility = false,
  onDownloadStart,
  onDownloadEnd,
  downloadingId,
}: DocRowProps) {
  const isDownloading = downloadingId === doc.id;
  const router = useRouter();
  const [isUpdatingVisibility, startVisibilityTransition] = useTransition();

  const isShipperDoc = doc.uploaded_by_side === 'shipper';

  const handleVisibilityChange = (next: boolean) => {
    startVisibilityTransition(async () => {
      try {
        const result = await setDocumentLspVisibilityAction({
          accountId,
          documentId: doc.id,
          visible: next,
        });

        if (result.success) {
          toast.success(
            next
              ? 'Document is now visible to the LSP'
              : 'Document is now hidden from the LSP',
          );
          router.refresh();
        } else {
          toast.error(result.error ?? 'Failed to update visibility');
        }
      } catch {
        toast.error('Failed to update visibility');
      }
    });
  };

  const handleDownload = async () => {
    onDownloadStart(doc.id);
    try {
      const result = await downloadDocumentAction({
        accountId,
        documentId: doc.id,
      });

      if (result.success) {
        window.open(result.signedUrl, '_blank');
      } else {
        toast.error('Failed to download document');
      }
    } catch {
      toast.error('Failed to download document');
    } finally {
      onDownloadEnd(doc.id);
    }
  };

  return (
    <div
      className={cn(
        'flex flex-wrap items-center gap-3 rounded-md px-3 py-2 text-sm',
        muted && 'opacity-60',
      )}
      data-test="document-row"
    >
      {/* Version badge */}
      <Badge variant="outline" className="shrink-0 font-mono text-xs">
        v{doc.version_number}
      </Badge>

      {/* Filename */}
      <span className="min-w-0 flex-1 truncate font-medium" title={doc.file_name}>
        {doc.file_name}
      </span>

      {/* File size */}
      <span className="text-muted-foreground shrink-0 text-xs">
        {formatFileSize(doc.file_size)}
      </span>

      {/* Upload date */}
      <span className="text-muted-foreground shrink-0 text-xs">
        {formatUploadDate(doc.created_at)}
      </span>

      {/* Uploaded by + side */}
      {doc.uploaded_by_name && (
        <span
          className="text-muted-foreground shrink-0 text-xs"
          data-test="document-uploaded-by"
        >
          {doc.uploaded_by_name}
          {doc.uploaded_by_side
            ? ` · ${isShipperDoc ? 'Shipper' : 'LSP'}`
            : ''}
        </span>
      )}

      {/* LSP visibility — shipper-uploaded docs only */}
      {isShipperDoc && canManageVisibility ? (
        <label
          className="text-muted-foreground flex shrink-0 items-center gap-1.5 text-xs"
          data-test="lsp-visibility-toggle"
        >
          <Switch
            checked={doc.visible_to_lsp ?? true}
            disabled={isUpdatingVisibility}
            onCheckedChange={handleVisibilityChange}
            aria-label="Toggle visibility to LSP"
          />
          Visible to LSP
        </label>
      ) : isShipperDoc && doc.visible_to_lsp === false ? (
        <Badge variant="outline" className="shrink-0 text-xs">
          Hidden from LSP
        </Badge>
      ) : null}

      {/* Download button */}
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={handleDownload}
        disabled={isDownloading}
        className="shrink-0 px-2"
        data-test="document-download-button"
        aria-label={`Download ${doc.file_name}`}
      >
        {isDownloading ? (
          <Spinner className="h-4 w-4" />
        ) : (
          <Download className="h-4 w-4" />
        )}
      </Button>
    </div>
  );
}

// ----------------------------------------------------------------
// Single document type accordion group
// ----------------------------------------------------------------

interface DocumentGroupRowProps {
  group: DocumentGroup;
  accountId: string;
  canManageVisibility?: boolean;
  downloadingId: string | null;
  onDownloadStart: (id: string) => void;
  onDownloadEnd: (id: string) => void;
}

function DocumentGroupRow({
  group,
  accountId,
  canManageVisibility = false,
  downloadingId,
  onDownloadStart,
  onDownloadEnd,
}: DocumentGroupRowProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const hasSuperseded = group.superseded.length > 0;

  return (
    <div className="border-border border-b last:border-b-0">
      {/* Type label row */}
      <div className="flex items-center gap-2 px-3 py-1.5">
        <button
          type="button"
          onClick={() => hasSuperseded && setIsExpanded((prev) => !prev)}
          className={cn(
            'text-muted-foreground flex items-center gap-1 text-xs font-semibold uppercase tracking-wide',
            hasSuperseded && 'hover:text-foreground cursor-pointer',
          )}
          aria-expanded={hasSuperseded ? isExpanded : undefined}
          disabled={!hasSuperseded}
          data-test="document-type-header"
        >
          {hasSuperseded && (
            <ChevronRight
              className={cn(
                'h-3 w-3 shrink-0 transition-transform duration-200',
                isExpanded && 'rotate-90',
              )}
            />
          )}
          {group.label}
          {hasSuperseded && (
            <span className="ml-1 tabular-nums">
              ({group.superseded.length + (group.active ? 1 : 0)} versions)
            </span>
          )}
        </button>
      </div>

      {/* Active document row */}
      {group.active && (
        <DocRow
          doc={group.active}
          accountId={accountId}
          muted={false}
          canManageVisibility={canManageVisibility}
          downloadingId={downloadingId}
          onDownloadStart={onDownloadStart}
          onDownloadEnd={onDownloadEnd}
        />
      )}

      {/* Superseded versions (expandable) */}
      {hasSuperseded && (
        <div
          className={cn(
            'overflow-hidden transition-all duration-200',
            isExpanded ? 'max-h-screen opacity-100' : 'max-h-0 opacity-0',
          )}
        >
          {group.superseded.map((doc) => (
            <DocRow
              key={doc.id}
              doc={doc}
              accountId={accountId}
              muted={true}
              downloadingId={downloadingId}
              onDownloadStart={onDownloadStart}
              onDownloadEnd={onDownloadEnd}
            />
          ))}
        </div>
      )}
    </div>
  );
}

// ----------------------------------------------------------------
// Main DocumentsSection component
// ----------------------------------------------------------------

/**
 * DocumentsSection — collapsible display of documents attached to an HBL.
 *
 * Collapsed by default. When expanded, shows documents grouped by type with
 * the active version as the primary row. Each type group can be expanded to
 * show superseded versions with muted styling.
 *
 * Includes an Upload button that opens UploadDocumentModal for adding new documents.
 */
export function DocumentsSection({
  documents,
  accountId,
  entityId,
  entityType = 'hbl',
  canUpload = true,
  canManageVisibility = false,
}: DocumentsSectionProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [uploadModalOpen, setUploadModalOpen] = useState(false);
  const [, startTransition] = useTransition();
  const router = useRouter();

  const activeCount = documents.filter((d) => d.status === 'active').length;
  const groups = groupDocuments(documents);

  const handleDownloadStart = (id: string) => {
    startTransition(() => {
      setDownloadingId(id);
    });
  };

  const handleDownloadEnd = (id: string) => {
    startTransition(() => {
      setDownloadingId((current) => (current === id ? null : current));
    });
  };

  function handleUploadSuccess() {
    router.refresh();
  }

  return (
    <div data-test="documents-section" className="border-t pt-4">
      <div className="flex items-center justify-between">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setIsOpen((prev) => !prev)}
          className="text-muted-foreground hover:text-foreground flex items-center gap-1.5 px-0 text-sm font-medium"
          aria-expanded={isOpen}
        >
          {isOpen ? (
            <ChevronUp className="h-4 w-4 shrink-0" />
          ) : (
            <ChevronDown className="h-4 w-4 shrink-0" />
          )}
          Documents ({activeCount})
        </Button>

        {canUpload && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setUploadModalOpen(true)}
            data-test="upload-document-button"
          >
            <Upload className="mr-1.5 h-3.5 w-3.5" />
            Upload
          </Button>
        )}
      </div>

      {canUpload && (
        <UploadDocumentModal
          open={uploadModalOpen}
          onOpenChange={setUploadModalOpen}
          accountId={accountId}
          entityId={entityId}
          entityType={entityType}
          onUploadSuccess={handleUploadSuccess}
        />
      )}

      <div
        className={cn(
          'overflow-hidden transition-all duration-200',
          isOpen ? 'mt-3 max-h-screen opacity-100' : 'max-h-0 opacity-0',
        )}
      >
        {documents.length === 0 ? (
          <p className="text-muted-foreground py-2 text-sm">
            No documents uploaded yet.
          </p>
        ) : (
          <div className="border-border rounded-md border">
            {groups.map((group) => (
              <DocumentGroupRow
                key={group.key}
                group={group}
                accountId={accountId}
                canManageVisibility={canManageVisibility}
                downloadingId={downloadingId}
                onDownloadStart={handleDownloadStart}
                onDownloadEnd={handleDownloadEnd}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
