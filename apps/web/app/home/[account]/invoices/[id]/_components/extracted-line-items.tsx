'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Plus } from 'lucide-react';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Table,
  TableBody,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { toast } from '@kit/ui/sonner';
import { Trans } from '@kit/ui/trans';
import type { CurrencyLineItem } from '../../_lib/schemas/enhanced-extracted-data.schema';
import { formatCurrency as formatCurrencyHelper } from '../../_lib/utils';
import { EditableLineItemRow } from './editable-line-item-row';
import { updateInvoiceLineItemsAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';

interface TaskSummary {
  id: string;
  content: string;
  task_status: string;
  task_category: { id: string; name: string } | null;
}

/**
 * Dropdown option shape consumed by the line-item edit form. Sourced from
 * the `charge_codes` table via `getChargeCodesForAccountAction` so the
 * saved value matches what the rate-validation engine reads from
 * `extracted_data.line_items[].charge_code`.
 *
 * `activity_name` holds the numeric code as a string ("302000") — that's
 * what gets persisted. `description` holds the human-readable label
 * ("302000 - Ocean Freight") used as the dropdown display text.
 *
 * Type name kept as `Activity` so the existing prop chain through
 * EditableLineItemRow doesn't have to change in this PR.
 */
interface Activity {
  id: string;
  activity_name: string;
  description?: string | null;
}

interface UnitOfMeasurement {
  id: string;
  uom_code: string;
  uom_name: string;
  description?: string | null;
}

/**
 * Phase 50-06 Task 3 — local-only draft shape augmenting CurrencyLineItem
 * with two markers:
 *   - `_isNew`  : true when the row was added via the "Add Line Item" button
 *                 and never persisted. W-06: this marker is stripped from
 *                 the server-action payload before dispatch.
 *   - `_localKey`: stable client-side key so React + data-test queries do
 *                 not depend on numeric index (which shifts on delete).
 */
type DraftLineItem = CurrencyLineItem & {
  // Plan 50-13: CurrencyLineItem.id is `string | null | undefined`; we
  // intentionally widen here to match so existing JSONB rows (which now
  // carry the relational invoice_line_items.id) round-trip cleanly.
  id?: string | null;
  _isNew?: boolean;
  _localKey?: string;
};

interface ExtractedLineItemsProps {
  lineItems: CurrencyLineItem[];
  currency: string;
  invoiceId?: string;
  accountId?: string;
  accountSlug?: string;
  canEdit?: boolean;
  /**
   * Phase 50-06 B-02 — server-derived map of fieldName → correction meta.
   * Plumbed through from invoice-detail-view (server) so per-line edits
   * can render corrected badges in the same way the header section does.
   * Plain Record (not Map) — see CorrectedFieldsRecord doc in
   * audit-trail-helpers.ts (W-03).
   */
  correctedFields?: CorrectedFieldsRecord;
  onLineItemUpdated?: () => void;
  onTaskClick?: (taskId: string) => void;
}

/**
 * ExtractedLineItems Component
 *
 * Displays line items extracted from invoice by AI, with support for:
 * - Tax rates and categories per line item
 * - Multi-currency support with currency badges per line
 * - Currency formatting
 * - Dark mode compatibility
 * - Inline editing (when canEdit is true)
 * - Task indicators for line items with associated tasks
 *
 * Enhanced to show tax information and per-line currency codes when available.
 */
export function ExtractedLineItems({
  lineItems: initialLineItems,
  currency,
  invoiceId,
  accountId,
  accountSlug,
  canEdit = false,
  correctedFields = {},
  onLineItemUpdated,
  onTaskClick,
}: ExtractedLineItemsProps) {
  // Phase 50-06 W-07: i18n for the new Add / Save / delete affordances.
  const { t } = useTranslation('invoices');

  // Materialize initial prop into DraftLineItem[] so add/delete + the W-06
  // `_isNew` marker live on the same type. `_localKey` is a stable
  // client-side identifier — important because delete/insert shifts
  // numeric indices and React/data-test queries should NOT depend on
  // them. Existing rows reuse their server `id` as the localKey.
  const seedDrafts = useCallback(
    (rows: CurrencyLineItem[]): DraftLineItem[] =>
      rows.map((r, i) => ({
        ...r,
        _localKey:
          ((r as { id?: string }).id) ??
          `existing-${i}-${Math.random().toString(36).slice(2, 8)}`,
      })),
    [],
  );

  const [lineItems, setLineItems] = useState<DraftLineItem[]>(() =>
    seedDrafts(initialLineItems),
  );
  const [editingIndex, setEditingIndex] = useState<number | null>(null);
  const [tasksByIndex, setTasksByIndex] = useState<Record<number, TaskSummary[]>>({});
  const [activities, setActivities] = useState<Activity[]>([]);
  const [unitsOfMeasurement, setUnitsOfMeasurement] = useState<UnitOfMeasurement[]>([]);
  const [isLoadingDropdowns, setIsLoadingDropdowns] = useState(false);

  // Phase 50-06 Task 3 — full-list save state.
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [isSavingAll, setIsSavingAll] = useState(false);

  // Update lineItems when prop changes
  useEffect(() => {
    setLineItems(seedDrafts(initialLineItems));
    setHasUnsavedChanges(false);
  }, [initialLineItems, seedDrafts]);

  // Load tasks for line items on mount
  useEffect(() => {
    const loadTasks = async () => {
      if (!invoiceId) return;

      try {
        const { getAllLineItemTasksAction } = await import(
          '../../_lib/server/line-item-actions'
        );
        const result = await getAllLineItemTasksAction({ invoiceId });
        if (result?.data) {
          setTasksByIndex(result.data);
        }
      } catch (error) {
        console.error('Failed to load line item tasks:', error);
      }
    };

    loadTasks();
  }, [invoiceId]);

  // Load dropdown data when edit mode is enabled
  useEffect(() => {
    const loadDropdownData = async () => {
      if (!canEdit || !accountId || isLoadingDropdowns) return;

      setIsLoadingDropdowns(true);
      try {
        const { getChargeCodesForAccountAction, getUnitsOfMeasurementAction } =
          await import('../../_lib/server/line-item-actions');

        const [chargeCodesResult, unitsResult] = await Promise.all([
          getChargeCodesForAccountAction({}),
          getUnitsOfMeasurementAction({}),
        ]);

        // Adapt charge_codes row → existing Activity shape consumed by the
        // EditableLineItemRow dropdown. activity_name carries the numeric
        // code as string ("302000"); description carries the display label.
        if (chargeCodesResult?.data) {
          setActivities(
            chargeCodesResult.data.map((cc) => ({
              id: cc.id,
              activity_name: String(cc.charge_code),
              description: cc.charge_name
                ? `${cc.charge_code} ${cc.charge_name}`
                : String(cc.charge_code),
            })),
          );
        }
        if (unitsResult?.data) {
          setUnitsOfMeasurement(unitsResult.data);
        }
      } catch (error) {
        console.error('Failed to load dropdown data:', error);
      } finally {
        setIsLoadingDropdowns(false);
      }
    };

    loadDropdownData();
  }, [canEdit, accountId]);

  const handleEdit = useCallback((index: number) => {
    setEditingIndex(index);
  }, []);

  const handleCancel = useCallback(() => {
    setEditingIndex(null);
  }, []);

  /**
   * Phase 50-06 Task 3 — append a new empty row to the local list.
   *
   * The row carries `_isNew: true` (local-only marker, stripped before
   * the server payload) and NO `id` (server interprets undefined as
   * INSERT per W-06). Defaults are zero-valued so the user can immediately
   * tab into the description input.
   */
  const handleAddRow = useCallback(() => {
    setLineItems((prev) => [
      ...prev,
      {
        // CurrencyLineItem-shaped defaults
        description: '',
        quantity: 0,
        rate: 0,
        amount: 0,
        currency_code: currency || null,
        // DraftLineItem markers
        id: undefined,
        _isNew: true,
        _localKey: `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      } as DraftLineItem,
    ]);
    setHasUnsavedChanges(true);
    // Drop any active per-row edit; the user is now adding rows.
    setEditingIndex(null);
  }, [currency]);

  /**
   * Phase 50-06 Task 3 — delete a row by its current display index.
   * For new (unsaved) rows the row simply vanishes. For existing rows the
   * `id` will be absent from the next full-list payload, so the server
   * derives DELETE under full-replace semantics.
   */
  const handleDeleteRow = useCallback((index: number) => {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
    setHasUnsavedChanges(true);
    if (editingIndex === index) {
      setEditingIndex(null);
    }
  }, [editingIndex]);

  /**
   * Phase 50-06 Task 3 + W-06 — full-list save.
   *
   * Strip the local-only `_isNew` and `_localKey` markers; force `id`
   * to be undefined for new rows so the server treats them as INSERTs
   * (matching ids → UPDATE, missing ids → DELETE).
   *
   * Plan 50-13 UAT continuation — accepts an optional `overrideLineItems`
   * payload so the per-row save handler can delegate here for newly-added
   * rows (whose latest edits live in the row's local form, not yet flushed
   * to `lineItems` state) without racing React state.
   */
  const handleSaveAll = useCallback(
    async (overrideLineItems?: DraftLineItem[]) => {
      if (!invoiceId || !accountSlug) return;
      // Guard: the Save Changes button passes a React synthetic event as
      // the first argument. Only honour `overrideLineItems` when it is a
      // genuine array (per the per-row delegate path below).
      const source = Array.isArray(overrideLineItems)
        ? overrideLineItems
        : lineItems;
      setIsSavingAll(true);
      try {
        await toast.promise(
          updateInvoiceLineItemsAction({
            invoiceId,
            accountSlug,
            // W-06: strip local-only markers AND force id=undefined for new rows.
            // Plan 50-13: `id` now flows through unchanged for existing rows —
            // CurrencyLineItem carries `id` from updateInvoiceLineItemsAction's
            // JSONB sync, so the strip resolves to the real uuid (not undefined)
            // and the server diff resolves to UPDATE not DELETE+INSERT.
            lineItems: source.map((l) => {
              const { _isNew, _localKey, id, description, quantity, rate, amount } = l;
              const cleaned: {
                id?: string;
                description: string;
                quantity: number;
                rate: number;
                amount: number;
                activityCode?: string | null;
                unitOfMeasurement?: string | null;
                currencyCode?: string | null;
              } = {
                // _isNew → undefined (server INSERTs); otherwise pass through
                // (null normalized to undefined for the schema contract).
                id: _isNew ? undefined : (id ?? undefined),
                description: description ?? '',
                quantity: quantity ?? 0,
                rate: rate ?? 0,
                amount: amount ?? 0,
                activityCode:
                  (l as { activity_code?: string | null }).activity_code ?? null,
                unitOfMeasurement:
                  (l as { unit_of_measurement?: string | null }).unit_of_measurement ?? null,
                currencyCode: (l.currency_code ?? null) as string | null,
              };
              return cleaned;
            }),
          }),
          {
            // W-07: i18n keys; no hardcoded English.
            loading: t('lineItems.savingAll'),
            success: t('editSection.saveSuccess'),
            error: (err: { message?: string } | undefined) =>
              err?.message ?? t('editSection.saveError'),
          },
        ).unwrap();
        setHasUnsavedChanges(false);
        // Notify parent so the page can refresh server-side data if desired.
        onLineItemUpdated?.();
      } finally {
        setIsSavingAll(false);
      }
    },
    [invoiceId, accountSlug, lineItems, t, onLineItemUpdated],
  );

  const handleSave = useCallback(
    async (
      index: number,
      data: {
        description: string;
        quantity: number;
        rate: number;
        amount: number;
        activityCode?: string | null;
        unitOfMeasurement?: string | null;
      }
    ) => {
      if (!invoiceId || !accountSlug) {
        toast.error('Cannot save: Invoice ID or account slug is missing');
        return;
      }

      // Plan 50-13 UAT continuation — per-row save on a newly-added row
      // must NOT use the legacy index-based `updateExtractedLineItemAction`:
      // the row only exists in local state, so its array index is out of
      // bounds in the DB's `extracted_data.line_items` JSONB. Delegate to
      // the batch action (Plan 50-13 — id-OR-fingerprint matching + JSONB
      // dual-write) so the new row is persisted via INSERT.
      const isNewRow = lineItems[index]?._isNew === true;
      if (isNewRow) {
        // Merge the row's edit-form payload into the lineItems snapshot
        // BEFORE handing it to handleSaveAll. We pass the merged array as
        // an override so we don't race React state updates.
        const mergedLineItems: DraftLineItem[] = lineItems.map((row, i) => {
          if (i !== index) return row;
          return {
            ...row,
            description: data.description,
            quantity: data.quantity,
            rate: data.rate,
            amount: data.amount,
            // activity_code / unit_of_measurement live on the JSONB row;
            // the cleaner in handleSaveAll reads them via field name.
            activity_code: data.activityCode ?? null,
            unit_of_measurement: data.unitOfMeasurement ?? null,
          } as DraftLineItem;
        });
        // Reflect the merge in local state too so the read-mode view
        // (post-save) shows the user's typed values immediately.
        setLineItems(mergedLineItems);
        setEditingIndex(null);
        await handleSaveAll(mergedLineItems);
        return;
      }

      try {
        const { updateExtractedLineItemAction } = await import(
          '../../_lib/server/line-item-actions'
        );

        const result = await updateExtractedLineItemAction({
          invoiceId,
          accountSlug,
          lineItemIndex: index,
          description: data.description,
          quantity: data.quantity,
          rate: data.rate,
          amount: data.amount,
          activityCode: data.activityCode,
          unitOfMeasurement: data.unitOfMeasurement,
        });

        if (result?.success) {
          // Optimistically update local state
          setLineItems((prev) => {
            const updated = [...prev];
            updated[index] = {
              ...updated[index]!,
              description: data.description,
              quantity: data.quantity,
              rate: data.rate,
              amount: data.amount,
            };
            return updated;
          });

          toast.success('Line item updated successfully');
          setEditingIndex(null);

          // Refresh tasks (they may have been auto-completed)
          const { getAllLineItemTasksAction } = await import(
            '../../_lib/server/line-item-actions'
          );
          const tasksResult = await getAllLineItemTasksAction({ invoiceId });
          if (tasksResult?.data) {
            setTasksByIndex(tasksResult.data);
          }

          // Notify parent to refresh invoice data
          onLineItemUpdated?.();
        } else {
          toast.error('Failed to update line item');
        }
      } catch (error) {
        console.error('Failed to save line item:', error);
        toast.error('Failed to update line item');
      }
    },
    [invoiceId, accountSlug, lineItems, handleSaveAll, onLineItemUpdated]
  );

  // Phase 50-06 Task 3: when canEdit=true we still need to render an "Add
  // Line Item" affordance even on empty state. Hide the null-return only
  // for the non-editable / no-rows case.
  if ((!lineItems || lineItems.length === 0) && !canEdit) {
    return null;
  }

  /**
   * Format currency amount with per-line currency support
   */
  const formatCurrency = (amount: number, currencyCode?: string | null) => {
    const useCurrency = currencyCode || currency || 'USD';
    return formatCurrencyHelper(amount, useCurrency);
  };

  /**
   * Get tax badge styling and variant based on tax category
   */
  const getTaxBadge = (
    taxRate?: number | null,
    taxCategory?: string | null
  ) => {
    if (!taxRate && taxRate !== 0) {
      return null;
    }

    // Determine badge styling based on tax category and rate
    if (
      taxRate === 0 ||
      taxCategory?.toLowerCase().includes('zero') ||
      taxCategory?.toLowerCase().includes('free')
    ) {
      return (
        <Badge
          variant="outline"
          className="ml-2 dark:bg-slate-800 dark:text-slate-300"
        >
          {taxCategory || 'Zero-rated'}
        </Badge>
      );
    }

    if (taxCategory?.toLowerCase().includes('gst')) {
      return (
        <Badge className="ml-2 bg-green-600 dark:bg-green-700 dark:text-white">
          GST {taxRate}%
        </Badge>
      );
    }

    // Default tax badge (blue for other tax types)
    return (
      <Badge
        variant="secondary"
        className="ml-2 dark:bg-blue-600 dark:text-white"
      >
        Tax {taxRate}%
      </Badge>
    );
  };

  /**
   * Get currency badge for line item
   */
  const getCurrencyBadge = (currencyCode?: string | null) => {
    const displayCurrency = currencyCode || currency;
    const isBaseCurrency = displayCurrency === currency;

    return (
      <Badge
        variant={isBaseCurrency ? 'default' : 'secondary'}
        className="dark:bg-slate-700 dark:text-slate-200"
      >
        {displayCurrency}
      </Badge>
    );
  };

  /**
   * Check if any line items have tax information
   */
  const hasTaxInfo = lineItems.some(
    (item) =>
      item.tax_info &&
      (item.tax_info.tax_rate !== null || item.tax_info.tax_category)
  );

  /**
   * Check if any line items have different currencies
   */
  const hasMultipleCurrencies = lineItems.some(
    (item) => item.currency_code && item.currency_code !== currency
  );

  const total = lineItems.reduce((acc, item) => acc + item.amount, 0);

  // Count total tasks
  const totalTaskCount = Object.values(tasksByIndex).reduce(
    (acc, tasks) => acc + tasks.length,
    0
  );

  return (
    <Card className="dark:bg-slate-900 dark:border-slate-700">
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle className="dark:text-slate-100">
              Extracted Line Items
            </CardTitle>
            <CardDescription className="dark:text-slate-400">
              Line items extracted from the invoice by AI
              {canEdit && ' (click edit to modify)'}
            </CardDescription>
          </div>
          {totalTaskCount > 0 && (
            <Badge
              variant="outline"
              className="bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-900/20 dark:text-orange-400 dark:border-orange-800"
            >
              {totalTaskCount} open task{totalTaskCount !== 1 ? 's' : ''}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent>
        <div className="overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                {/* Dedicated charge-code column — sits to the left of
                    Description so the assigned (or missing) code is
                    visible at a glance, both in read view and in edit
                    mode (was buried below the description input inside
                    the Description cell). */}
                <TableHead className="w-[180px]">Charge Code</TableHead>
                <TableHead>Description</TableHead>
                {hasMultipleCurrencies && (
                  <TableHead className="text-center">Currency</TableHead>
                )}
                <TableHead className="text-right">Quantity</TableHead>
                <TableHead className="text-right">Rate</TableHead>
                <TableHead className="text-right">Amount</TableHead>
                {hasTaxInfo && <TableHead className="text-center">Tax</TableHead>}
                {canEdit && <TableHead className="w-[80px]"></TableHead>}
              </TableRow>
            </TableHeader>
            <TableBody>
              {lineItems.map((item, index) => (
                <EditableLineItemRow
                  key={item._localKey ?? index}
                  lineItem={item}
                  index={index}
                  // Phase 50-06 Task 3: new (locally added) rows start in edit
                  // mode so the user can immediately type into the description
                  // input. They also remain in edit mode until Save / Cancel.
                  isEditing={Boolean(item._isNew) || editingIndex === index}
                  onEdit={() => handleEdit(index)}
                  onSave={(data) => handleSave(index, data)}
                  onCancel={handleCancel}
                  canEdit={canEdit}
                  tasks={tasksByIndex[index] || []}
                  currency={currency}
                  hasMultipleCurrencies={hasMultipleCurrencies}
                  hasTaxInfo={hasTaxInfo}
                  activities={activities}
                  unitsOfMeasurement={unitsOfMeasurement}
                  onTaskClick={onTaskClick}
                  formatCurrency={formatCurrency}
                  getTaxBadge={getTaxBadge}
                  getCurrencyBadge={getCurrencyBadge}
                  isNewRow={Boolean(item._isNew)}
                  canDelete={canEdit && !isSavingAll}
                  onDelete={() => handleDeleteRow(index)}
                  rowKey={index}
                  // Phase 50-06 Task 3: sync description back to parent so the
                  // full-list `Save Changes` button captures the user's typing
                  // without first requiring the per-row checkmark.
                  onDescriptionChange={(value) => {
                    setLineItems((prev) =>
                      prev.map((row, i) =>
                        i === index ? { ...row, description: value } : row,
                      ),
                    );
                    setHasUnsavedChanges(true);
                  }}
                />
              ))}
            </TableBody>
          </Table>
        </div>

        {/* Phase 50-06 Task 3: Add Line Item + Save Changes buttons.
            The Add button is always rendered when canEdit=true; Save is only
            visible when there are unsaved changes. */}
        {canEdit && (
          <div className="mt-4 flex items-center justify-between gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={handleAddRow}
              disabled={isSavingAll}
              data-test="add-line-item-button"
              data-testid="add-line-item-button"
            >
              <Plus className="h-4 w-4 mr-2" />
              <Trans i18nKey="invoices:lineItems.addRow" />
            </Button>
            {hasUnsavedChanges && (
              <Button
                type="button"
                variant="default"
                onClick={() => handleSaveAll()}
                disabled={isSavingAll}
                data-test="save-line-items-button"
                data-testid="save-line-items-button"
              >
                {isSavingAll ? (
                  <Trans i18nKey="invoices:lineItems.savingAll" />
                ) : (
                  <Trans i18nKey="invoices:lineItems.saveAll" />
                )}
              </Button>
            )}
          </div>
        )}

        {/* Total */}
        <div className="mt-4 pt-4 border-t dark:border-slate-700">
          <div className="flex justify-end">
            <div className="flex items-center gap-8">
              <span className="font-semibold dark:text-slate-300">Total:</span>
              <span className="font-bold text-lg dark:text-slate-100">
                {formatCurrency(total, currency)}
              </span>
            </div>
          </div>
        </div>

        {/* Multi-currency note */}
        {hasMultipleCurrencies && (
          <div className="mt-3">
            <p className="text-xs text-muted-foreground dark:text-slate-500">
              Note: This invoice contains charges in multiple currencies. See
              multi-currency breakdown for exchange rate details.
            </p>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
