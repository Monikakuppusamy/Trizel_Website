'use client';

import { useTranslation } from 'react-i18next';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';

import type { TaxBreakdown } from '../../_lib/schemas/enhanced-extracted-data.schema';
import { formatCurrency } from '../../_lib/utils';
import { updateInvoiceTaxAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';
import { CorrectedFieldBadge } from './corrected-field-badge';
import { EditableSectionWrapper } from './editable-section-wrapper';

interface TaxSummaryCardProps {
  /** Tax breakdown data extracted from invoice, or null if not available */
  taxBreakdown: TaxBreakdown | null;
  /** Currency code for formatting amounts (e.g., 'AUD', 'USD') */
  currency: string;
  /** Phase 50-07: status + permission gate evaluated by the server. */
  canEdit?: boolean;
  /** Phase 50-07: status surfaced in the disabled-edit tooltip. */
  invoiceStatus?: string;
  /** Phase 50-07: account slug — forwarded to updateInvoiceTaxAction. */
  accountSlug?: string;
  /** Phase 50-07: invoice id — forwarded to updateInvoiceTaxAction. */
  invoiceId?: string;
  /** Phase 50-07: corrected-field map (W-03 wire format). */
  correctedFields?: CorrectedFieldsRecord;
}

interface TaxEditValues {
  total_before_tax: number | null;
  tax_amount: number | null;
  taxable_amount: number | null;
  non_taxable_amount: number | null;
  tax_rate: number | null;
  tax_category: string;
  gst_amount: number | null;
}

/**
 * TaxSummaryCard Component
 *
 * Displays comprehensive tax breakdown from freight invoices.
 *
 * Phase 50-07 Task 3: Wrapped in EditableSectionWrapper. Saves via
 * updateInvoiceTaxAction (extracted_data.tax_breakdown JSONB section).
 */
export function TaxSummaryCard({
  taxBreakdown,
  currency,
  canEdit = false,
  invoiceStatus,
  accountSlug,
  invoiceId,
  correctedFields = {} as CorrectedFieldsRecord,
}: TaxSummaryCardProps) {
  const { t } = useTranslation('invoices');

  // Don't render if no tax breakdown data and edit mode unavailable
  if (!taxBreakdown && !canEdit) {
    return null;
  }

  const safeTax = taxBreakdown ?? {
    total_before_tax: null,
    tax_amount: null,
    taxable_amount: null,
    non_taxable_amount: null,
  };

  /**
   * Check if tax breakdown has any non-null values
   * If all values are null AND not editable, don't render the component
   */
  const hasAnyData =
    safeTax.total_before_tax !== null ||
    safeTax.tax_amount !== null ||
    safeTax.taxable_amount !== null ||
    safeTax.non_taxable_amount !== null;

  if (!hasAnyData && !canEdit) {
    return null;
  }

  /**
   * Determine tax category badge based on tax amount
   * - Zero tax → "GST Free" (gray badge)
   * - Non-zero tax → "GST/VAT" (green badge)
   */
  const getTaxCategoryBadge = () => {
    if (safeTax.tax_amount === 0 || safeTax.tax_amount === null) {
      return (
        <Badge
          variant="outline"
          className="dark:bg-slate-800 dark:text-slate-300"
        >
          GST Free
        </Badge>
      );
    }

    return (
      <Badge className="bg-green-600 dark:bg-green-700 dark:text-white">
        GST/VAT
      </Badge>
    );
  };

  /**
   * Calculate tax rate percentage from taxable amount and tax amount
   */
  const calculateTaxRate = (): number | null => {
    if (
      !safeTax.tax_amount ||
      !safeTax.taxable_amount ||
      safeTax.taxable_amount === 0
    ) {
      return null;
    }

    const rate = (safeTax.tax_amount / safeTax.taxable_amount) * 100;
    return Math.round(rate * 10) / 10; // Round to 1 decimal place
  };

  const taxRate = calculateTaxRate();

  // Note: tax_rate, tax_category, gst_amount are not on the current
  // TaxBreakdown TS type but ARE accepted by UpdateInvoiceTaxSchema. We
  // surface them only in edit mode and write them back via the action.
  const initialValues: TaxEditValues = {
    total_before_tax: safeTax.total_before_tax ?? null,
    tax_amount: safeTax.tax_amount ?? null,
    taxable_amount: safeTax.taxable_amount ?? null,
    non_taxable_amount: safeTax.non_taxable_amount ?? null,
    tax_rate: taxRate,
    tax_category: '',
    gst_amount: null,
  };

  return (
    <Card className="dark:bg-slate-900 dark:border-slate-700">
      <CardHeader>
        <div className="flex items-center justify-between">
          <CardTitle className="dark:text-slate-100 flex items-center">
            <span>Tax Summary</span>
            {correctedFields['tax_breakdown'] && (
              <CorrectedFieldBadge
                fieldName="tax_breakdown"
                userEmail={correctedFields['tax_breakdown']!.userEmail}
                timestamp={correctedFields['tax_breakdown']!.timestamp}
              />
            )}
          </CardTitle>
          {getTaxCategoryBadge()}
        </div>
        <CardDescription className="dark:text-slate-400">
          Tax breakdown from invoice tax summary table
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EditableSectionWrapper
          sectionId="tax-summary"
          canEdit={canEdit && Boolean(accountSlug && invoiceId)}
          invoiceStatus={invoiceStatus}
          initialValues={initialValues}
          onSave={async (values) => {
            if (!accountSlug || !invoiceId) {
              throw new Error('Missing accountSlug/invoiceId for tax edit');
            }
            await toast.promise(
              updateInvoiceTaxAction({
                invoiceId,
                accountSlug,
                total_before_tax: values.total_before_tax,
                tax_amount: values.tax_amount,
                taxable_amount: values.taxable_amount,
                non_taxable_amount: values.non_taxable_amount,
                tax_rate: values.tax_rate,
                tax_category: values.tax_category || null,
                gst_amount: values.gst_amount,
              }),
              {
                loading: t('editSection.tax.saving'),
                success: t('editSection.tax.success'),
                error: (err: { message?: string } | undefined) =>
                  err?.message ?? t('editSection.saveError'),
              },
            ).unwrap();
          }}
          renderRead={(values) => (
            <div className="space-y-4">
              {/* Total Before Tax */}
              {values.total_before_tax !== null && (
                <div className="flex justify-between items-center pb-3 border-b dark:border-slate-700">
                  <div>
                    <div className="font-medium dark:text-slate-100 flex items-center">
                      <span>Total Before Tax</span>
                      {correctedFields['total_before_tax'] && (
                        <CorrectedFieldBadge
                          fieldName="total_before_tax"
                          userEmail={correctedFields['total_before_tax']!.userEmail}
                          timestamp={correctedFields['total_before_tax']!.timestamp}
                        />
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground dark:text-slate-500">
                      Subtotal of all charges
                    </div>
                  </div>
                  <div className="text-lg font-semibold dark:text-slate-100">
                    {formatCurrency(values.total_before_tax, currency)}
                  </div>
                </div>
              )}

              {/* Tax Amount */}
              {values.tax_amount !== null && (
                <div className="flex justify-between items-center pb-3 border-b dark:border-slate-700">
                  <div>
                    <div className="font-medium dark:text-slate-100 flex items-center">
                      <span>
                        Tax Amount {values.tax_rate && `(${values.tax_rate}%)`}
                      </span>
                      {correctedFields['tax_amount'] && (
                        <CorrectedFieldBadge
                          fieldName="tax_amount"
                          userEmail={correctedFields['tax_amount']!.userEmail}
                          timestamp={correctedFields['tax_amount']!.timestamp}
                        />
                      )}
                    </div>
                    <div className="text-xs text-muted-foreground dark:text-slate-500">
                      GST/VAT charged
                    </div>
                  </div>
                  <div className="text-lg font-semibold text-green-600 dark:text-green-400">
                    {formatCurrency(values.tax_amount, currency)}
                  </div>
                </div>
              )}

              {/* Taxable vs Non-Taxable Breakdown */}
              {(values.taxable_amount !== null ||
                values.non_taxable_amount !== null) && (
                <div className="space-y-3 pt-2">
                  <div className="text-sm font-semibold dark:text-slate-300">
                    Tax Category Breakdown
                  </div>

                  {values.taxable_amount !== null && (
                    <div className="flex justify-between items-center text-sm">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="secondary"
                          className="dark:bg-green-700 dark:text-white"
                        >
                          Taxable
                        </Badge>
                        <span className="text-muted-foreground dark:text-slate-400">
                          Subject to tax
                        </span>
                        {correctedFields['taxable_amount'] && (
                          <CorrectedFieldBadge
                            fieldName="taxable_amount"
                            userEmail={correctedFields['taxable_amount']!.userEmail}
                            timestamp={correctedFields['taxable_amount']!.timestamp}
                          />
                        )}
                      </div>
                      <span className="font-medium dark:text-slate-100">
                        {formatCurrency(values.taxable_amount, currency)}
                      </span>
                    </div>
                  )}

                  {values.non_taxable_amount !== null && (
                    <div className="flex justify-between items-center text-sm">
                      <div className="flex items-center gap-2">
                        <Badge
                          variant="outline"
                          className="dark:bg-slate-800 dark:text-slate-300"
                        >
                          Non-Taxable
                        </Badge>
                        <span className="text-muted-foreground dark:text-slate-400">
                          GST-free items
                        </span>
                        {correctedFields['non_taxable_amount'] && (
                          <CorrectedFieldBadge
                            fieldName="non_taxable_amount"
                            userEmail={correctedFields['non_taxable_amount']!.userEmail}
                            timestamp={correctedFields['non_taxable_amount']!.timestamp}
                          />
                        )}
                      </div>
                      <span className="font-medium dark:text-slate-100">
                        {formatCurrency(values.non_taxable_amount, currency)}
                      </span>
                    </div>
                  )}
                </div>
              )}

              <div className="mt-4 pt-3 border-t dark:border-slate-700">
                <p className="text-xs text-muted-foreground dark:text-slate-500">
                  Tax breakdown extracted from invoice tax summary table.
                  Verify: total before tax = taxable + non-taxable amounts.
                </p>
              </div>
            </div>
          )}
          renderEdit={(values, setValues) => (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label
                  htmlFor="tax-summary-total_before_tax"
                  className="text-xs text-muted-foreground"
                >
                  Total Before Tax
                </Label>
                <Input
                  id="tax-summary-total_before_tax"
                  type="number"
                  step="0.01"
                  min="0"
                  value={values.total_before_tax ?? ''}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      total_before_tax:
                        e.target.value === '' ? null : parseFloat(e.target.value),
                    }))
                  }
                  data-test="tax-summary-edit-total-before-tax"
                />
              </div>
              <div>
                <Label
                  htmlFor="tax-summary-tax_amount"
                  className="text-xs text-muted-foreground"
                >
                  Tax Amount
                </Label>
                <Input
                  id="tax-summary-tax_amount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={values.tax_amount ?? ''}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      tax_amount:
                        e.target.value === '' ? null : parseFloat(e.target.value),
                    }))
                  }
                  data-test="tax-summary-edit-tax-amount"
                />
              </div>
              <div>
                <Label
                  htmlFor="tax-summary-taxable_amount"
                  className="text-xs text-muted-foreground"
                >
                  Taxable Amount
                </Label>
                <Input
                  id="tax-summary-taxable_amount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={values.taxable_amount ?? ''}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      taxable_amount:
                        e.target.value === '' ? null : parseFloat(e.target.value),
                    }))
                  }
                  data-test="tax-summary-edit-taxable-amount"
                />
              </div>
              <div>
                <Label
                  htmlFor="tax-summary-non_taxable_amount"
                  className="text-xs text-muted-foreground"
                >
                  Non-Taxable Amount
                </Label>
                <Input
                  id="tax-summary-non_taxable_amount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={values.non_taxable_amount ?? ''}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      non_taxable_amount:
                        e.target.value === '' ? null : parseFloat(e.target.value),
                    }))
                  }
                  data-test="tax-summary-edit-non-taxable-amount"
                />
              </div>
              <div>
                <Label
                  htmlFor="tax-summary-tax_rate"
                  className="text-xs text-muted-foreground"
                >
                  Tax Rate (%)
                </Label>
                <Input
                  id="tax-summary-tax_rate"
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={values.tax_rate ?? ''}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      tax_rate:
                        e.target.value === '' ? null : parseFloat(e.target.value),
                    }))
                  }
                  data-test="tax-summary-edit-tax-rate"
                />
              </div>
              <div>
                <Label
                  htmlFor="tax-summary-tax_category"
                  className="text-xs text-muted-foreground"
                >
                  Tax Category
                </Label>
                <Input
                  id="tax-summary-tax_category"
                  value={values.tax_category}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      tax_category: e.target.value,
                    }))
                  }
                  data-test="tax-summary-edit-tax-category"
                />
              </div>
              <div>
                <Label
                  htmlFor="tax-summary-gst_amount"
                  className="text-xs text-muted-foreground"
                >
                  GST Amount
                </Label>
                <Input
                  id="tax-summary-gst_amount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={values.gst_amount ?? ''}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      gst_amount:
                        e.target.value === '' ? null : parseFloat(e.target.value),
                    }))
                  }
                  data-test="tax-summary-edit-gst-amount"
                />
              </div>
            </div>
          )}
        />
      </CardContent>
    </Card>
  );
}
