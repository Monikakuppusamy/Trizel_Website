'use client';

import { useState, useRef, useTransition } from 'react';
import { Loader2, Upload, X } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { cn } from '@kit/ui/cn';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@kit/ui/dialog';
import { Input } from '@kit/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@kit/ui/select';
import { toast } from '@kit/ui/sonner';

import {
  checkDocumentExistsAction,
  uploadDocumentAction,
} from '../../_lib/server/document-actions';
import {
  DOCUMENT_TYPE_LABELS,
  DOCUMENT_TYPES,
  DOCUMENT_VALIDATION_RULES,
  getInvalidStorageNameChars,
} from '../../_lib/document-validation';

type DocumentType = (typeof DOCUMENT_TYPES)[number];

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface UploadDocumentModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  accountId: string;
  entityId: string;
  entityType: 'hbl' | 'container';
  onUploadSuccess: () => void;
}

// ----------------------------------------------------------------
// Helpers
// ----------------------------------------------------------------

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = () => {
      const base64 = reader.result?.toString().split(',')[1];
      if (base64) {
        resolve(base64);
      } else {
        reject(new Error('Failed to convert file to base64'));
      }
    };
    reader.onerror = (error) => reject(error);
  });
}

// ----------------------------------------------------------------
// UploadDocumentModal
// ----------------------------------------------------------------

/**
 * UploadDocumentModal — modal dialog for uploading documents to an HBL or container.
 *
 * Features:
 * - Document type selector with 11 types (10 + other with custom label)
 * - Pre-flight version check: shows yellow warning when document type already exists
 * - Drag-and-drop file zone accepting PDF/JPG/PNG/TIFF up to 20MB
 * - Client-side file validation before upload
 * - Uploads file as base64 via uploadDocumentAction server action
 * - Resets form state on close
 */
export function UploadDocumentModal({
  open,
  onOpenChange,
  accountId,
  entityId,
  entityType,
  onUploadSuccess,
}: UploadDocumentModalProps) {
  // Form state
  const [selectedType, setSelectedType] = useState<DocumentType | ''>('');
  const [customTypeLabel, setCustomTypeLabel] = useState('');
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [isDragActive, setIsDragActive] = useState(false);

  // Version warning state
  const [versionWarning, setVersionWarning] = useState<{
    exists: boolean;
    currentVersion: number | null;
  } | null>(null);

  // Transitions
  const [_isCheckPending, startCheckTransition] = useTransition();
  const [isUploadPending, startUploadTransition] = useTransition();

  // File input ref for the hidden input
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ----------------------------------------------------------------
  // Form reset
  // ----------------------------------------------------------------

  function resetForm() {
    setSelectedType('');
    setCustomTypeLabel('');
    setSelectedFile(null);
    setIsDragActive(false);
    setVersionWarning(null);
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      resetForm();
    }
    onOpenChange(nextOpen);
  }

  // ----------------------------------------------------------------
  // Pre-flight version check
  // ----------------------------------------------------------------

  function runVersionCheck(docType: DocumentType, customLabel?: string) {
    // For 'other', only check once a custom label is provided
    if (docType === 'other' && !customLabel?.trim()) {
      setVersionWarning(null);
      return;
    }

    startCheckTransition(async () => {
      try {
        const result = await checkDocumentExistsAction({
          accountId,
          entityType,
          entityId,
          documentType: docType,
          customTypeLabel: docType === 'other' ? customLabel?.trim() : undefined,
        });

        setVersionWarning({
          exists: result.exists,
          currentVersion: result.currentVersion,
        });
      } catch {
        // Non-fatal: if the check fails, don't block the user from uploading
        setVersionWarning(null);
      }
    });
  }

  // ----------------------------------------------------------------
  // Document type selection
  // ----------------------------------------------------------------

  function handleTypeChange(value: string) {
    const docType = value as DocumentType;
    setSelectedType(docType);
    setCustomTypeLabel('');
    setVersionWarning(null);

    if (docType !== 'other') {
      runVersionCheck(docType);
    }
  }

  function handleCustomLabelChange(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.value;
    setCustomTypeLabel(value);

    // Run the check after a short debounce-like: only when label is non-empty
    if (value.trim()) {
      runVersionCheck('other', value.trim());
    } else {
      setVersionWarning(null);
    }
  }


  // ----------------------------------------------------------------
  // File validation
  // ----------------------------------------------------------------

  function validateAndSetFile(file: File): boolean {
    if (file.size > DOCUMENT_VALIDATION_RULES.maxFileSize) {
      toast.error(`File exceeds ${DOCUMENT_VALIDATION_RULES.maxFileSizeMB}MB limit`);
      return false;
    }

    const acceptedTypes: readonly string[] = DOCUMENT_VALIDATION_RULES.acceptedMimeTypes;
    if (!acceptedTypes.includes(file.type)) {
      toast.error('Unsupported file format. Accepted: PDF, JPG, PNG, TIFF');
      return false;
    }

    // Storage rejects keys with characters outside its allow-list (e.g. [ ] { }).
    // Block here with a clear message rather than failing the upload opaquely.
    const invalidChars = getInvalidStorageNameChars(file.name);
    if (invalidChars.length > 0) {
      toast.error(
        `The file name contains characters that can't be used: ${invalidChars.join(' ')} — please rename the file (avoid e.g. [ ] { } # %) and try again.`,
      );
      return false;
    }

    setSelectedFile(file);
    return true;
  }

  // ----------------------------------------------------------------
  // Drag-and-drop handlers
  // ----------------------------------------------------------------

  function handleDragOver(e: React.DragEvent) {
    e.preventDefault();
    setIsDragActive(true);
  }

  function handleDragLeave(e: React.DragEvent) {
    e.preventDefault();
    setIsDragActive(false);
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault();
    setIsDragActive(false);

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      validateAndSetFile(files[0]!);
    }
  }

  function handleFileInputChange(e: React.ChangeEvent<HTMLInputElement>) {
    const files = e.target.files;
    if (files && files.length > 0) {
      validateAndSetFile(files[0]!);
    }
    // Reset the input so the same file can be re-selected after removal
    e.target.value = '';
  }

  function handleBrowseClick() {
    fileInputRef.current?.click();
  }

  function handleRemoveFile() {
    setSelectedFile(null);
  }

  // ----------------------------------------------------------------
  // Upload submission
  // ----------------------------------------------------------------

  function handleUpload() {
    if (!selectedType || !selectedFile) return;
    if (selectedType === 'other' && !customTypeLabel.trim()) return;

    // selectedType is guaranteed to be non-empty DocumentType here (guarded above)
    const docType = selectedType as DocumentType;

    startUploadTransition(async () => {
      try {
        const fileData = await fileToBase64(selectedFile);

        await uploadDocumentAction({
          accountId,
          entityType,
          entityId,
          documentType: docType,
          customTypeLabel: selectedType === 'other' ? customTypeLabel.trim() : undefined,
          fileName: selectedFile.name,
          fileSize: selectedFile.size,
          mimeType: selectedFile.type as (typeof DOCUMENT_VALIDATION_RULES.acceptedMimeTypes)[number],
          fileData,
        });

        toast.success('Document uploaded successfully');
        onUploadSuccess();
        handleOpenChange(false);
      } catch {
        toast.error('Failed to upload document. Please try again.');
        // Do NOT close modal so user can retry
      }
    });
  }

  // ----------------------------------------------------------------
  // Derived state
  // ----------------------------------------------------------------

  const isOtherType = selectedType === 'other';
  const isUploadDisabled =
    selectedType === '' ||
    !selectedFile ||
    isUploadPending ||
    (isOtherType && !customTypeLabel.trim());

  const showVersionWarning = versionWarning?.exists === true;
  const nextVersion = versionWarning?.currentVersion != null
    ? versionWarning.currentVersion + 1
    : null;

  // ----------------------------------------------------------------
  // Render
  // ----------------------------------------------------------------

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-md"
        data-test="upload-document-modal"
      >
        <DialogHeader>
          <DialogTitle>Upload Document</DialogTitle>
          <DialogDescription>
            Select a document type and upload a file.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-4 pt-2">
          {/* Document type selector */}
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium">Document Type</label>
            <Select
              value={selectedType}
              onValueChange={handleTypeChange}
              disabled={isUploadPending}
            >
              <SelectTrigger data-test="document-type-select">
                <SelectValue placeholder="Select document type..." />
              </SelectTrigger>
              <SelectContent>
                {DOCUMENT_TYPES.map((type) => (
                  <SelectItem key={type} value={type}>
                    {DOCUMENT_TYPE_LABELS[type] ?? type}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Custom type label (only when 'other' selected) */}
          {isOtherType && (
            <div className="flex flex-col gap-1.5">
              <label className="text-sm font-medium">
                Custom Document Type Label
                <span className="text-muted-foreground ml-1 text-xs">(required)</span>
              </label>
              <Input
                placeholder="e.g. Arrival Notice Amendment"
                value={customTypeLabel}
                onChange={handleCustomLabelChange}
                maxLength={DOCUMENT_VALIDATION_RULES.maxCustomTypeLabelLength}
                disabled={isUploadPending}
                data-test="custom-type-label-input"
              />
            </div>
          )}

          {/* Version warning banner */}
          {showVersionWarning && nextVersion !== null && (
            <div
              className="rounded-md border border-yellow-500/50 bg-yellow-50 px-4 py-3 text-sm text-yellow-800 dark:bg-yellow-950/20 dark:text-yellow-200"
              data-test="version-warning"
            >
              A{' '}
              <strong>
                {isOtherType && customTypeLabel.trim()
                  ? customTypeLabel.trim()
                  : (DOCUMENT_TYPE_LABELS[selectedType] ?? selectedType)}
              </strong>{' '}
              already exists. Uploading will create version {nextVersion}, superseding the current
              version.
            </div>
          )}

          {/* Drag-and-drop file zone */}
          <div className="flex flex-col gap-1.5">
            <label className="text-sm font-medium">File</label>
            <div
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
              onDrop={handleDrop}
              onClick={handleBrowseClick}
              className={cn(
                'cursor-pointer rounded-lg border-2 border-dashed p-6 text-center transition-colors',
                isDragActive
                  ? 'border-primary bg-primary/5'
                  : 'border-muted-foreground/25 hover:border-primary/50',
                isUploadPending && 'pointer-events-none opacity-50',
              )}
              data-test="file-drop-zone"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept={DOCUMENT_VALIDATION_RULES.acceptedExtensions.join(',')}
                onChange={handleFileInputChange}
                className="hidden"
                aria-hidden="true"
              />
              <div className="flex flex-col items-center gap-3">
                <Upload className="text-muted-foreground h-8 w-8" />
                <div>
                  <p className="text-sm font-medium">
                    {isDragActive ? 'Drop file here' : 'Drag & drop file'}
                  </p>
                  <p className="text-muted-foreground mt-0.5 text-sm">
                    or{' '}
                    <span className="text-primary font-medium">browse files</span>
                  </p>
                  <p className="text-muted-foreground mt-1.5 text-xs">
                    PDF, Word, Excel, JPG, PNG, TIFF (Max 20MB)
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Selected file display */}
          {selectedFile && (
            <div
              className="bg-muted/50 flex items-start gap-3 rounded-md border px-3 py-2 text-sm"
              data-test="selected-file"
            >
              <span
                className="min-w-0 flex-1 break-all font-medium"
                title={selectedFile.name}
              >
                {selectedFile.name}
              </span>
              <span className="text-muted-foreground shrink-0 text-xs">
                {formatFileSize(selectedFile.size)}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={(e) => {
                  e.stopPropagation();
                  handleRemoveFile();
                }}
                className="shrink-0 px-1"
                disabled={isUploadPending}
                aria-label="Remove selected file"
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
          )}

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleOpenChange(false)}
              disabled={isUploadPending}
            >
              Cancel
            </Button>
            <Button
              type="button"
              onClick={handleUpload}
              disabled={isUploadDisabled}
              data-test="upload-submit-button"
            >
              {isUploadPending ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Uploading...
                </>
              ) : (
                'Upload'
              )}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
