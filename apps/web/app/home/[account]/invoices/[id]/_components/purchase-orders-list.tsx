/**
 * Purchase Orders List Component
 *
 * Displays purchase-order references extracted from the invoice as
 * interactive copy-to-clipboard badges. In edit mode each PO becomes an
 * editable input row with delete + add affordances so the user can fix
 * a wrong reference or attach POs to invoices the AI didn't recognize.
 *
 * Features:
 * - Horizontal badge list layout (read mode)
 * - Copy-to-clipboard on badge click (read mode)
 * - Toast notification on copy (read mode)
 * - Inline editing with Add / Delete (edit mode)
 * - Responsive wrapping
 * - Empty state for no PO numbers (always visible in edit mode)
 *
 * Saves via updateInvoicePurchaseOrdersAction
 * (extracted_data.purchase_orders[] JSONB section). Full-replace
 * semantics on the array; blanks/dupes are trimmed server-side.
 *
 * @component
 */

'use client';

import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import { Copy, FileText, Plus, Trash2 } from 'lucide-react';

import { updateInvoicePurchaseOrdersAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';
import { CorrectedFieldBadge } from './corrected-field-badge';
import { EditableSectionWrapper } from './editable-section-wrapper';

interface EditablePo {
  _localKey: string;
  value: string;
}

interface PurchaseOrdersListProps {
  /** Array of purchase order numbers extracted from the invoice */
  poNumbers?: string[] | null;
  /** Status + permission gate evaluated by the server. */
  canEdit?: boolean;
  /** Status surfaced in the disabled-edit tooltip. */
  invoiceStatus?: string;
  /** Account slug — forwarded to updateInvoicePurchaseOrdersAction. */
  accountSlug?: string;
  /** Invoice id — forwarded to updateInvoicePurchaseOrdersAction. */
  invoiceId?: string;
  /** Corrected-field map (W-03 wire format). */
  correctedFields?: CorrectedFieldsRecord;
}

/**
 * PurchaseOrdersList Component
 *
 * Renders a list of purchase order numbers as clickable copy badges in
 * read mode. In edit mode each PO becomes an input row with a delete
 * button, plus a trailing "Add PO" affordance to attach references the
 * AI extraction missed.
 */
export function PurchaseOrdersList({
  poNumbers,
  canEdit = false,
  invoiceStatus,
  accountSlug,
  invoiceId,
  correctedFields = {} as CorrectedFieldsRecord,
}: PurchaseOrdersListProps) {
  const { t } = useTranslation('invoices');
  const reactId = useId();

  // Handle null/undefined gracefully
  const validPoNumbers = poNumbers && Array.isArray(poNumbers) ? poNumbers : [];

  // Don't render if nothing to show AND not editable
  if (validPoNumbers.length === 0 && !canEdit) {
    return null;
  }

  // Seed editor values with stable local keys so React reconciles input
  // identity correctly even when rows are reordered or deleted.
  const initialValues: { purchase_orders: EditablePo[] } = {
    purchase_orders: validPoNumbers.map((po, i) => ({
      _localKey: `${reactId}-existing-${i}`,
      value: po,
    })),
  };

  /**
   * Copy PO number to clipboard and show toast notification
   */
  const handleCopyPO = async (poNumber: string) => {
    try {
      await navigator.clipboard.writeText(poNumber);
      toast.success(`Copied ${poNumber} to clipboard`);
    } catch (error) {
      toast.error('Failed to copy PO number');
      console.error('Clipboard error:', error);
    }
  };

  return (
    <Card className="border-0 shadow-sm bg-white dark:bg-slate-900/50 backdrop-blur-sm dark:border dark:border-slate-800">
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg dark:text-slate-100">
          <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          Purchase Orders
          {validPoNumbers.length > 0 && (
            <Badge variant="secondary" className="ml-2">
              {validPoNumbers.length}
            </Badge>
          )}
          {correctedFields['purchase_orders'] && (
            <CorrectedFieldBadge
              fieldName="purchase_orders"
              userEmail={correctedFields['purchase_orders']!.userEmail}
              timestamp={correctedFields['purchase_orders']!.timestamp}
            />
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        <EditableSectionWrapper
          sectionId="purchase-orders"
          canEdit={canEdit && Boolean(accountSlug && invoiceId)}
          invoiceStatus={invoiceStatus}
          initialValues={initialValues}
          onSave={async (values) => {
            if (!accountSlug || !invoiceId) {
              throw new Error(
                'Missing accountSlug/invoiceId for purchase orders edit',
              );
            }
            const cleaned = values.purchase_orders
              .map((row) => row.value)
              .filter((v): v is string => typeof v === 'string');
            await toast.promise(
              updateInvoicePurchaseOrdersAction({
                invoiceId,
                accountSlug,
                purchase_orders: cleaned,
              }),
              {
                loading: t('editSection.purchaseOrders.saving', {
                  defaultValue: 'Saving purchase orders…',
                }),
                success: t('editSection.purchaseOrders.success', {
                  defaultValue: 'Purchase orders saved',
                }),
                error: (err: { message?: string } | undefined) =>
                  err?.message ?? t('editSection.saveError'),
              },
            ).unwrap();
          }}
          renderRead={() =>
            validPoNumbers.length === 0 ? (
              // Empty State (read mode, canEdit but no data: still informative)
              <div className="text-center py-6 text-muted-foreground dark:text-slate-400">
                <FileText className="h-10 w-10 mx-auto mb-3 opacity-50 dark:text-slate-600" />
                <p className="text-sm">No purchase order numbers found</p>
                {canEdit ? (
                  <p className="text-xs mt-1">
                    Click <span className="font-semibold">Edit</span> to add PO
                    references manually
                  </p>
                ) : (
                  <p className="text-xs mt-1">
                    PO numbers will be extracted from the invoice if available
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-wrap gap-2">
                {validPoNumbers.map((poNumber, index) => (
                  <button
                    key={`${poNumber}-${index}`}
                    onClick={() => handleCopyPO(poNumber)}
                    className="group relative inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md
                      bg-blue-50 hover:bg-blue-100 dark:bg-blue-900/30 dark:hover:bg-blue-900/50
                      border border-blue-200 dark:border-blue-800
                      text-blue-700 dark:text-blue-300
                      font-medium text-sm
                      transition-all duration-200
                      hover:shadow-md
                      cursor-pointer
                      focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2
                      dark:focus:ring-offset-slate-900"
                    title="Click to copy PO number"
                    data-test={`po-badge-${index}`}
                  >
                    <span>{poNumber}</span>
                    <Copy className="h-3.5 w-3.5 opacity-0 group-hover:opacity-100 transition-opacity" />
                  </button>
                ))}
              </div>
            )
          }
          renderEdit={(values, setValues) => (
            <div className="space-y-3">
              {values.purchase_orders.length === 0 && (
                <p className="text-sm text-muted-foreground dark:text-slate-400">
                  No purchase orders attached. Add one below.
                </p>
              )}
              <div className="space-y-2">
                {values.purchase_orders.map((row, idx) => (
                  <div
                    key={row._localKey}
                    className="flex items-end gap-2"
                  >
                    <div className="flex-1">
                      {idx === 0 && (
                        <Label
                          htmlFor={`po-input-${row._localKey}`}
                          className="text-xs text-muted-foreground"
                        >
                          PO Number
                        </Label>
                      )}
                      <Input
                        id={`po-input-${row._localKey}`}
                        value={row.value}
                        onChange={(e) =>
                          setValues((prev) => ({
                            ...prev,
                            purchase_orders: prev.purchase_orders.map(
                              (r, i) =>
                                i === idx ? { ...r, value: e.target.value } : r,
                            ),
                          }))
                        }
                        placeholder="e.g. 0004012701"
                        data-test={`po-edit-input-${idx}`}
                      />
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setValues((prev) => ({
                          ...prev,
                          purchase_orders: prev.purchase_orders.filter(
                            (_, i) => i !== idx,
                          ),
                        }))
                      }
                      aria-label="Remove PO"
                      data-test={`po-edit-remove-${idx}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                ))}
              </div>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setValues((prev) => ({
                    ...prev,
                    purchase_orders: [
                      ...prev.purchase_orders,
                      {
                        _localKey: `${reactId}-new-${Date.now()}-${prev.purchase_orders.length}`,
                        value: '',
                      },
                    ],
                  }))
                }
                data-test="po-edit-add"
              >
                <Plus className="h-4 w-4 mr-1.5" />
                Add PO
              </Button>
            </div>
          )}
        />
      </CardContent>
    </Card>
  );
}
