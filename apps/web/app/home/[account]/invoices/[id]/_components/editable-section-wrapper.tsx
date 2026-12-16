'use client';

import {
  useState,
  useEffect,
  useCallback,
  type ReactNode,
  type KeyboardEvent as ReactKeyboardEvent,
} from 'react';

import { Pencil, Check, X } from 'lucide-react';
import { useTranslation } from 'react-i18next';

import { Button } from '@kit/ui/button';
import { Spinner } from '@kit/ui/spinner';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '@kit/ui/tooltip';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';

export interface EditableSectionWrapperProps<T> {
  /** Current persisted values shown in read mode and used as the edit-mode buffer's starting point. */
  initialValues: T;
  /** Whether the section can be edited at all (status + permission gating evaluated by caller). */
  canEdit: boolean;
  /**
   * If canEdit=false, pass the current invoice status here.
   * The wrapper renders a tooltip explaining why edit is disabled.
   */
  invoiceStatus?: string;
  /** Async save callback; wrapper handles spinner + edit-mode lifecycle. Throw to keep user in edit mode. */
  onSave: (values: T) => Promise<void>;
  /** Renders the read-only view (current values). */
  renderRead: (values: T) => ReactNode;
  /** Renders the edit form. Provided values + setter from the wrapper's internal edit buffer. */
  renderEdit: (
    values: T,
    setValues: (updater: T | ((prev: T) => T)) => void,
  ) => ReactNode;
  /** Used as data-test prefix on buttons; e.g. "header-section" → "header-section-edit-button" */
  sectionId: string;
}

/**
 * Phase 50 D-01: Generic per-section inline-edit wrapper.
 *
 * Layout: a dedicated 32px action row at the top (Edit / Save / Cancel
 * buttons) with the section content rendered below. This was previously
 * an absolute-positioned overlay, but that collided with content in the
 * top-right corner (UAT gap closure plan 50-11). The new layout never
 * overlaps content regardless of what the section renders.
 *
 * Universal Read / Edit / Save / Cancel UX:
 *  - ✏️ pencil in read mode toggles edit mode (when canEdit=true).
 *  - X / ✓ buttons in edit mode cancel or save.
 *  - Esc cancels, Cmd/Ctrl+Enter saves.
 *  - Edit buffer is reset to initialValues on every enter-edit transition so a cancelled edit
 *    does not bleed into the next attempt.
 *  - onSave throws → user stays in edit mode and sees a toast.error (so they can retry without losing input).
 *
 * W-07 compliance: All user-visible strings are i18n keys via the `invoices` namespace.
 * Toast error messages use `useTranslation('invoices').t(...)` rather than hardcoded English.
 */
export function EditableSectionWrapper<T>({
  initialValues,
  canEdit,
  invoiceStatus,
  onSave,
  renderRead,
  renderEdit,
  sectionId,
}: EditableSectionWrapperProps<T>) {
  const { t } = useTranslation('invoices');
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [editValues, setEditValues] = useState<T>(initialValues);

  // Reset edit buffer whenever we enter edit mode (and whenever initialValues change while editing,
  // so server-side revalidation doesn't strand stale values in the buffer).
  useEffect(() => {
    if (isEditing) {
      setEditValues(initialValues);
    }
  }, [isEditing, initialValues]);

  const handleCancel = useCallback(() => {
    setEditValues(initialValues);
    setIsEditing(false);
  }, [initialValues]);

  const handleSave = useCallback(async () => {
    setIsSaving(true);
    try {
      await onSave(editValues);
      setIsEditing(false);
    } catch (err) {
      const reason = err instanceof Error ? err.message : '';
      // W-07: i18n-keyed error message; downstream wrappers can also pass their own toast via onSave.
      toast.error(
        reason
          ? t('editSection.saveErrorWithReason', { reason })
          : t('editSection.saveError'),
      );
      // Stay in edit mode so user can retry / cancel without losing their input.
    } finally {
      setIsSaving(false);
    }
  }, [editValues, onSave, t]);

  const handleKeyDown = useCallback(
    (e: ReactKeyboardEvent) => {
      if (!isEditing) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        handleCancel();
        return;
      }
      // Cmd+Enter on macOS, Ctrl+Enter elsewhere — both trigger save.
      const isMacSubmit = e.key === 'Enter' && e.metaKey;
      const isWinSubmit = e.key === 'Enter' && e.ctrlKey;
      if (isMacSubmit || isWinSubmit) {
        e.preventDefault();
        void handleSave();
      }
    },
    [isEditing, handleCancel, handleSave],
  );

  return (
    <div
      className="group flex flex-col gap-2"
      onKeyDown={handleKeyDown}
      data-test={`${sectionId}-wrapper`}
      data-testid={`${sectionId}-wrapper`}
      data-editing={isEditing ? 'true' : 'false'}
    >
      {/*
       * Dedicated action row. Always rendered (even when empty) so the
       * content slot has a stable y-offset and the read-mode pencil's
       * hover-reveal does not cause a 32px content jump.
       * h-8 matches the icon button size (32×32) so an empty action row
       * occupies exactly the same height as a populated one.
       */}
      <div className="flex h-8 items-center justify-end gap-1">
        {!isEditing && canEdit && (
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
            onClick={() => setIsEditing(true)}
            data-test={`${sectionId}-edit-button`}
            data-testid={`${sectionId}-edit-button`}
            aria-label="Edit section"
          >
            <Pencil className="h-4 w-4" />
          </Button>
        )}

        {!isEditing && !canEdit && invoiceStatus && (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <span
                  className="inline-flex h-8 w-8 items-center justify-center"
                  data-test={`${sectionId}-edit-disabled`}
                  data-testid={`${sectionId}-edit-disabled`}
                  aria-label="Edit disabled"
                >
                  <Pencil className="h-4 w-4 text-muted-foreground/40 cursor-not-allowed" />
                </span>
              </TooltipTrigger>
              <TooltipContent>
                <Trans
                  i18nKey="invoices:editSection.cannotEditTooltip"
                  values={{ status: invoiceStatus }}
                />
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}

        {isEditing && (
          <>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={handleCancel}
              disabled={isSaving}
              data-test={`${sectionId}-cancel-button`}
              data-testid={`${sectionId}-cancel-button`}
              aria-label="Cancel edit"
            >
              <X className="h-4 w-4" />
            </Button>
            <Button
              variant="default"
              size="icon"
              className="h-8 w-8"
              onClick={handleSave}
              disabled={isSaving}
              data-test={`${sectionId}-save-button`}
              data-testid={`${sectionId}-save-button`}
              aria-label="Save changes"
            >
              {isSaving ? (
                <Spinner className="h-4 w-4" />
              ) : (
                <Check className="h-4 w-4" />
              )}
            </Button>
          </>
        )}
      </div>

      {/* Content row — read mode shows current persisted values; edit mode shows the buffer + setter */}
      <div>
        {isEditing
          ? renderEdit(editValues, setEditValues)
          : renderRead(initialValues)}
      </div>
    </div>
  );
}
