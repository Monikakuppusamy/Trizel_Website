'use client';

import { useState, useEffect, useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Badge } from '@kit/ui/badge';
import { Spinner } from '@kit/ui/spinner';
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '@kit/ui/command';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@kit/ui/popover';
import { cn } from '@kit/ui/cn';
import { TableCell, TableRow } from '@kit/ui/table';
import {
  Pencil,
  Check,
  X,
  Trash2,
  ChevronsUpDown,
} from 'lucide-react';
import { TaskIndicatorBadge } from './task-indicator-badge';
import type { CurrencyLineItem } from '../../_lib/schemas/enhanced-extracted-data.schema';

interface TaskSummary {
  id: string;
  content: string;
  task_status: string;
  task_category: { id: string; name: string } | null;
}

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

interface EditableLineItemRowProps {
  lineItem: CurrencyLineItem;
  index: number;
  isEditing: boolean;
  onEdit: () => void;
  onSave: (data: {
    description: string;
    quantity: number;
    rate: number;
    amount: number;
    // chargeCode — canonical numeric code string ("302000") written to
    // extracted_data.line_items[].charge_code, read by the validation engine.
    chargeCode?: string | null;
    // activityCode — legacy alias kept for back-compat with consumers that
    // still pass this name. Server resolves chargeCode first.
    activityCode?: string | null;
    unitOfMeasurement?: string | null;
  }) => Promise<void>;
  onCancel: () => void;
  canEdit: boolean;
  tasks: TaskSummary[];
  currency: string;
  hasMultipleCurrencies: boolean;
  hasTaxInfo: boolean;
  activities: Activity[];
  unitsOfMeasurement: UnitOfMeasurement[];
  onTaskClick?: (taskId: string) => void;
  formatCurrency: (amount: number, currencyCode?: string | null) => string;
  getTaxBadge: (taxRate?: number | null, taxCategory?: string | null) => React.ReactNode;
  getCurrencyBadge: (currencyCode?: string | null) => React.ReactNode;
  /**
   * Phase 50-06 Task 3 — when true, this row was just locally added by the
   * "Add Line Item" button. New rows start in editing mode by default and
   * a separate parent-driven delete affordance disappears them without a
   * server call.
   */
  isNewRow?: boolean;
  /**
   * Phase 50-06 Task 3 — gates rendering of the Trash2 delete button. Wired
   * by the parent (extracted-line-items.tsx) when canEdit=true.
   */
  canDelete?: boolean;
  /**
   * Phase 50-06 Task 3 — invoked when the user clicks the per-row delete
   * button. Parent removes the row from its local list; for existing rows
   * the row is omitted on Save (full-list replace semantics).
   */
  onDelete?: () => void;
  /**
   * Phase 50-06 Task 3 — optional row-id used to wire data-test attributes
   * for E2E / vitest queries. Falls back to the numeric `index` when omitted.
   */
  rowKey?: string | number;
  /**
   * Phase 50-06 Task 3 — when provided, the row notifies the parent on
   * every description-input keystroke so that the parent's full-list
   * `Save Changes` flow can capture in-flight edits without requiring a
   * per-row checkmark. Used for new rows where the per-row Save would
   * be redundant (the full-list Save covers it).
   */
  onDescriptionChange?: (value: string) => void;
}

/**
 * EditableLineItemRow Component
 *
 * A table row that displays line item data and supports inline editing.
 * Shows task indicators for line items with associated tasks.
 */
export function EditableLineItemRow({
  lineItem,
  index,
  isEditing,
  onEdit,
  onSave,
  onCancel,
  canEdit,
  tasks,
  currency,
  hasMultipleCurrencies,
  hasTaxInfo,
  activities,
  unitsOfMeasurement,
  onTaskClick,
  formatCurrency,
  getTaxBadge,
  getCurrencyBadge,
  isNewRow = false,
  canDelete = false,
  onDelete,
  rowKey,
  onDescriptionChange,
}: EditableLineItemRowProps) {
  // Phase 50-06 W-07: i18n for the new delete button aria-label.
  const { t } = useTranslation('invoices');
  const rowId = rowKey ?? index;
  const [isSaving, setIsSaving] = useState(false);
  // Combobox open state for the searchable Charge Code popover (per-row).
  const [chargeCodeOpen, setChargeCodeOpen] = useState(false);
  // activityCode in state now holds the canonical charge_code numeric
  // string (e.g. "302000"). Seeded from extracted_data.line_items[].charge_code
  // (where Gemini extraction writes it and the rate-validation engine
  // reads it) with a fallback to the legacy activity_code field for older
  // rows that pre-date this fix.
  const seedChargeCode = (item: typeof lineItem): string | null =>
    ((item as { charge_code?: string | null }).charge_code ??
      (item as { activity_code?: string | null }).activity_code) ||
    null;

  const [editValues, setEditValues] = useState({
    description: lineItem.description,
    quantity: lineItem.quantity,
    rate: lineItem.rate,
    amount: lineItem.amount,
    activityCode: seedChargeCode(lineItem),
    unitOfMeasurement: (lineItem as { unit_of_measurement?: string | null }).unit_of_measurement || null,
  });
  const [autoCalculate, setAutoCalculate] = useState(true);

  // Reset edit values when lineItem changes or editing starts
  useEffect(() => {
    if (isEditing) {
      setEditValues({
        description: lineItem.description,
        quantity: lineItem.quantity,
        rate: lineItem.rate,
        amount: lineItem.amount,
        activityCode: seedChargeCode(lineItem),
        unitOfMeasurement: (lineItem as { unit_of_measurement?: string | null }).unit_of_measurement || null,
      });
      setAutoCalculate(true);
    }
  }, [isEditing, lineItem]);

  // Auto-calculate amount when quantity or rate changes
  useEffect(() => {
    if (autoCalculate && isEditing) {
      const calculatedAmount = editValues.quantity * editValues.rate;
      setEditValues((prev) => ({
        ...prev,
        amount: Math.round(calculatedAmount * 100) / 100,
      }));
    }
  }, [editValues.quantity, editValues.rate, autoCalculate, isEditing]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCancel();
      } else if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        handleSave();
      }
    },
    [onCancel, editValues]
  );

  const handleSave = async () => {
    setIsSaving(true);
    try {
      await onSave({
        description: editValues.description,
        quantity: editValues.quantity,
        rate: editValues.rate,
        amount: editValues.amount,
        // editValues.activityCode now carries the canonical numeric
        // charge_code string from the charge_codes dropdown — pass it
        // through both the legacy and canonical input field on the
        // server action. The server resolves chargeCode first.
        chargeCode: editValues.activityCode,
        activityCode: editValues.activityCode,
        unitOfMeasurement: editValues.unitOfMeasurement,
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAmountChange = (value: string) => {
    const numValue = parseFloat(value) || 0;
    setAutoCalculate(false);
    setEditValues((prev) => ({ ...prev, amount: numValue }));
  };

  // Read mode
  // Display-mode helpers
  const displayChargeCode = seedChargeCode(lineItem);

  if (!isEditing) {
    return (
      <TableRow className="group">
        <TableCell className="font-mono text-sm dark:text-slate-300">
          {displayChargeCode ? (
            displayChargeCode
          ) : (
            <span className="text-muted-foreground italic">—</span>
          )}
        </TableCell>
        <TableCell className="font-medium dark:text-slate-100">
          <div className="flex items-center gap-2">
            {lineItem.description}
            {tasks.length > 0 && (
              <TaskIndicatorBadge tasks={tasks} onTaskClick={onTaskClick} />
            )}
          </div>
        </TableCell>
        {hasMultipleCurrencies && (
          <TableCell className="text-center">
            {getCurrencyBadge(lineItem.currency_code)}
          </TableCell>
        )}
        <TableCell className="text-right dark:text-slate-100">
          {lineItem.quantity}
        </TableCell>
        <TableCell className="text-right dark:text-slate-100">
          {formatCurrency(lineItem.rate, lineItem.currency_code)}
        </TableCell>
        <TableCell className="text-right font-semibold dark:text-slate-100">
          {formatCurrency(lineItem.amount, lineItem.currency_code)}
        </TableCell>
        {hasTaxInfo && (
          <TableCell className="text-center">
            {lineItem.tax_info &&
              getTaxBadge(lineItem.tax_info.tax_rate, lineItem.tax_info.tax_category)}
          </TableCell>
        )}
        <TableCell className="text-right w-[80px]">
          <div className="flex items-center justify-end gap-1">
            {canEdit && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 opacity-0 group-hover:opacity-100 transition-opacity"
                onClick={onEdit}
                data-test={`line-item-${rowId}-edit-button`}
                data-testid={`line-item-${rowId}-edit-button`}
              >
                <Pencil className="h-4 w-4" />
              </Button>
            )}
            {canDelete && onDelete && (
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8"
                onClick={onDelete}
                aria-label={t('lineItems.deleteRow')}
                data-test={`line-item-${rowId}-delete-button`}
                data-testid={`line-item-${rowId}-delete-button`}
              >
                <Trash2 className="h-4 w-4 text-destructive" />
              </Button>
            )}
          </div>
        </TableCell>
      </TableRow>
    );
  }

  // Edit mode
  return (
    <TableRow className="bg-blue-50/50 dark:bg-blue-900/10">
      {/* Charge Code column — own cell so it lines up under the new
          "Charge Code" header. Searchable combobox; mirrors the
          pattern used in rate-cards/_components/charge-code-select.tsx.
          activities[].activity_name carries the canonical numeric code
          string ("302000"); activities[].description carries the
          display label ("302000 Ocean Freight"). */}
      <TableCell className="p-2 align-top">
        {activities.length > 0 ? (
          <Popover
            open={chargeCodeOpen}
            onOpenChange={setChargeCodeOpen}
          >
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                role="combobox"
                aria-expanded={chargeCodeOpen}
                className="w-full justify-between font-mono text-sm dark:bg-slate-800"
                data-test={`line-item-${rowId}-charge-code-select`}
              >
                <span className="truncate">
                  {editValues.activityCode
                    ? activities.find(
                        (a) => a.activity_name === editValues.activityCode,
                      )?.description ?? editValues.activityCode
                    : <span className="text-muted-foreground">Select charge code</span>}
                </span>
                <ChevronsUpDown className="ml-2 h-4 w-4 shrink-0 opacity-50" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[360px] p-0" align="start">
              <Command>
                <CommandInput placeholder="Search charge codes..." />
                <CommandList>
                  <CommandEmpty>No charge codes found.</CommandEmpty>
                  <CommandGroup>
                    {activities.map((activity) => (
                      <CommandItem
                        key={activity.id}
                        // value is what CommandInput matches against.
                        // Include both code and label so a search for
                        // "302000" or "freight" both work.
                        value={`${activity.activity_name} ${activity.description ?? ''}`}
                        onSelect={() => {
                          const next =
                            editValues.activityCode === activity.activity_name
                              ? null
                              : activity.activity_name;
                          setEditValues((prev) => ({
                            ...prev,
                            activityCode: next,
                          }));
                          setChargeCodeOpen(false);
                        }}
                      >
                        <Check
                          className={cn(
                            'mr-2 h-4 w-4',
                            editValues.activityCode === activity.activity_name
                              ? 'opacity-100'
                              : 'opacity-0',
                          )}
                        />
                        <span className="font-mono text-sm">
                          {activity.description || activity.activity_name}
                        </span>
                      </CommandItem>
                    ))}
                  </CommandGroup>
                </CommandList>
              </Command>
            </PopoverContent>
          </Popover>
        ) : (
          <span className="text-muted-foreground italic text-sm">
            Loading...
          </span>
        )}
      </TableCell>
      <TableCell className="p-2 align-top">
        <Input
          value={editValues.description}
          onChange={(e) => {
            const next = e.target.value;
            setEditValues((prev) => ({ ...prev, description: next }));
            // Phase 50-06 Task 3 — notify parent for full-list save flows
            // (so the parent's lineItems mirror in-flight typing without
            // requiring the user to first click the per-row checkmark).
            onDescriptionChange?.(next);
          }}
          onKeyDown={handleKeyDown}
          placeholder="Description"
          className="dark:bg-slate-800"
          data-test={`line-item-${rowId}-description-input`}
          data-testid={`line-item-${rowId}-description-input`}
        />
      </TableCell>
      {hasMultipleCurrencies && (
        <TableCell className="text-center">
          {getCurrencyBadge(lineItem.currency_code)}
        </TableCell>
      )}
      <TableCell className="p-2">
        <Input
          type="number"
          min="0"
          step="0.01"
          value={editValues.quantity}
          onChange={(e) =>
            setEditValues((prev) => ({
              ...prev,
              quantity: parseFloat(e.target.value) || 0,
            }))
          }
          onKeyDown={handleKeyDown}
          className="w-24 text-right dark:bg-slate-800"
        />
      </TableCell>
      <TableCell className="p-2">
        <Input
          type="number"
          min="0"
          step="0.01"
          value={editValues.rate}
          onChange={(e) =>
            setEditValues((prev) => ({
              ...prev,
              rate: parseFloat(e.target.value) || 0,
            }))
          }
          onKeyDown={handleKeyDown}
          className="w-28 text-right dark:bg-slate-800"
        />
      </TableCell>
      <TableCell className="p-2">
        <div className="flex items-center gap-1">
          <Input
            type="number"
            min="0"
            step="0.01"
            value={editValues.amount}
            onChange={(e) => handleAmountChange(e.target.value)}
            onKeyDown={handleKeyDown}
            className={`w-28 text-right dark:bg-slate-800 ${
              autoCalculate ? 'bg-slate-50 dark:bg-slate-900' : ''
            }`}
          />
          {!autoCalculate && (
            <Badge
              variant="outline"
              className="text-xs cursor-pointer"
              onClick={() => setAutoCalculate(true)}
            >
              Manual
            </Badge>
          )}
        </div>
      </TableCell>
      {hasTaxInfo && (
        <TableCell className="text-center">
          {lineItem.tax_info &&
            getTaxBadge(lineItem.tax_info.tax_rate, lineItem.tax_info.tax_category)}
        </TableCell>
      )}
      <TableCell className="p-2">
        <div className="flex items-center gap-1 justify-end">
          {canDelete && onDelete && (
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8"
              onClick={onDelete}
              disabled={isSaving}
              aria-label={t('lineItems.deleteRow')}
              data-test={`line-item-${rowId}-delete-button`}
              data-testid={`line-item-${rowId}-delete-button`}
            >
              <Trash2 className="h-4 w-4 text-destructive" />
            </Button>
          )}
          <Button
            variant="ghost"
            size="icon"
            className="h-8 w-8"
            onClick={onCancel}
            disabled={isSaving}
          >
            <X className="h-4 w-4" />
          </Button>
          <Button
            variant="default"
            size="icon"
            className="h-8 w-8"
            onClick={handleSave}
            disabled={isSaving}
            data-test={`line-item-${rowId}-save-button`}
            data-testid={`line-item-${rowId}-save-button`}
          >
            {isSaving ? (
              <Spinner className="h-4 w-4" />
            ) : (
              <Check className="h-4 w-4" />
            )}
          </Button>
        </div>
      </TableCell>
    </TableRow>
  );
}
