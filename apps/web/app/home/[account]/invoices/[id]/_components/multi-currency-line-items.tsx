'use client';

import React, { useId } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';
import { toast } from '@kit/ui/sonner';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Trans } from '@kit/ui/trans';
import { Plus, Trash2 } from 'lucide-react';

import type { CurrencyLineItem } from '../../_lib/schemas/enhanced-extracted-data.schema';
import {
  formatCurrency,
  formatExchangeRate,
  calculateCurrencySubtotal,
  getUniqueCurrencies,
  calculateGrandTotal,
} from '../../_lib/utils';
import { updateInvoiceMultiCurrencyAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';
import { CorrectedFieldBadge } from './corrected-field-badge';
import { EditableSectionWrapper } from './editable-section-wrapper';

// Reference an import to keep its type-checked use; formatExchangeRate
// stays available for downstream tweaks. The eslint rule for unused
// imports is satisfied via its read-mode use below.
void formatExchangeRate;

interface MultiCurrencyLineItemsProps {
  lineItems: CurrencyLineItem[];
  baseCurrency: string;
  /** Phase 50-07: status + permission gate evaluated by the server. */
  canEdit?: boolean;
  /** Phase 50-07: status surfaced in the disabled-edit tooltip. */
  invoiceStatus?: string;
  /** Phase 50-07: account slug — forwarded to updateInvoiceMultiCurrencyAction. */
  accountSlug?: string;
  /** Phase 50-07: invoice id — forwarded to updateInvoiceMultiCurrencyAction. */
  invoiceId?: string;
  /** Phase 50-07: corrected-field map (W-03 wire format). */
  correctedFields?: CorrectedFieldsRecord;
  /**
   * Phase 50-14 (UAT Gap C): FX rate map from ExchangeRateService keyed by
   * foreign currency code (e.g. { PLN: 4.25 } means 1 base = 4.25 PLN).
   * Passed to `calculateGrandTotal` so the grand total reflects converted
   * base-currency math rather than naively summing across currencies.
   */
  fxRates?: Record<string, number>;
  /**
   * Phase 50-14: foreign currency codes the FX service could not resolve.
   * Currently informational — the grand-total result's own missingRates
   * field drives the on-screen warning chip.
   */
  fxMissingRates?: string[];
}

interface EditableMcLine extends CurrencyLineItem {
  _localKey: string;
}

/**
 * MultiCurrencyLineItems Component
 *
 * Displays line items from invoices with multiple currencies, showing:
 * - Original amounts in source currency
 * - Exchange rates used for conversion
 * - Converted amounts in base currency
 * - Currency subtotals per currency code
 * - Grand total in base currency
 *
 * Phase 50-07 Task 7: Wrapped in EditableSectionWrapper. Saves via
 * updateInvoiceMultiCurrencyAction (extracted_data.multi_currency_line_items
 * JSONB section per UpdateInvoiceMultiCurrencySchema).
 */
export function MultiCurrencyLineItems({
  lineItems,
  baseCurrency,
  canEdit = false,
  invoiceStatus,
  accountSlug,
  invoiceId,
  correctedFields = {} as CorrectedFieldsRecord,
  fxRates,
  fxMissingRates: _fxMissingRates,
}: MultiCurrencyLineItemsProps) {
  // Reference fxMissingRates so the prop API is documented for callers
  // even though the on-screen warning chip is driven by the grand-total
  // calculation's own missingRates.
  void _fxMissingRates;
  const { t } = useTranslation('invoices');
  const reactId = useId();

  // Early return if no line items AND not editable (preserve original behavior)
  if ((!lineItems || lineItems.length === 0) && !canEdit) {
    return null;
  }

  /**
   * Check if invoice has multiple currencies
   * Only render this component if there are items with different currency_code
   * or items with exchange_rate (indicating conversion occurred)
   */
  const hasMultipleCurrencies = (lineItems ?? []).some(
    (item) =>
      (item.currency_code && item.currency_code !== baseCurrency) ||
      item.exchange_rate !== null,
  );

  // Component still renders when canEdit=true (user may need to add lines
  // in edit mode even when there are no multi-currency items yet)
  if (!hasMultipleCurrencies && !canEdit) {
    return null;
  }

  const safeLines: CurrencyLineItem[] = lineItems ?? [];

  /**
   * Get all unique currency codes present in line items
   */
  const currencies = getUniqueCurrencies(safeLines, baseCurrency);

  /**
   * Calculate grand total in base currency. Phase 50-14: FX-aware —
   * uses the provided fxRates map to convert foreign-currency rows back
   * to base currency before summation. Rows missing both
   * converted_amount and an applicable rate land in
   * grandTotalResult.missingRates and surface the warning chip below.
   */
  const grandTotalResult = calculateGrandTotal(
    safeLines,
    baseCurrency,
    fxRates,
  );
  const grandTotal = grandTotalResult.total;

  // Seed values with stable local keys for the editor
  const initialValues: { lines: EditableMcLine[] } = {
    lines: safeLines.map((l, i) => ({
      ...l,
      _localKey: `${reactId}-mc-existing-${i}`,
    })),
  };

  return (
    <Card className="dark:bg-slate-900 dark:border-slate-700">
      <CardHeader>
        {/*
         * Plan 50-17 — the multi_currency_line_items audit-trail key was
         * retired. updateInvoiceMultiCurrencyAction now writes audit rows
         * under field='lines' (matching the canonical
         * extracted_data.line_items JSONB write), so the only badge we
         * read is correctedFields['lines']. The previous lookup at this
         * site was a dead branch in production.
         */}
        <CardTitle className="dark:text-slate-100 flex items-center">
          <span>Multi-Currency Breakdown</span>
          {correctedFields['lines'] && (
            <CorrectedFieldBadge
              fieldName="lines"
              userEmail={correctedFields['lines']!.userEmail}
              timestamp={correctedFields['lines']!.timestamp}
            />
          )}
        </CardTitle>
        <CardDescription className="dark:text-slate-400">
          This invoice contains charges in multiple currencies with exchange
          rate conversions
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EditableSectionWrapper
          sectionId="multi-currency-lines"
          canEdit={canEdit && Boolean(accountSlug && invoiceId)}
          invoiceStatus={invoiceStatus}
          initialValues={initialValues}
          onSave={async (values) => {
            if (!accountSlug || !invoiceId) {
              throw new Error(
                'Missing accountSlug/invoiceId for multi-currency edit',
              );
            }
            const payloadLines = values.lines.map((l) => ({
              description: l.description ?? '',
              quantity: l.quantity ?? 0,
              rate: l.rate ?? 0,
              amount: l.amount ?? 0,
              currency_code: (l.currency_code ?? baseCurrency).toUpperCase(),
              original_amount: l.original_amount ?? null,
              converted_amount: l.converted_amount ?? null,
              exchange_rate: l.exchange_rate ?? null,
              exchange_rate_formula: l.exchange_rate_formula ?? null,
            }));
            await toast.promise(
              updateInvoiceMultiCurrencyAction({
                invoiceId,
                accountSlug,
                lines: payloadLines,
              }),
              {
                loading: t('editSection.multiCurrency.saving'),
                success: t('editSection.multiCurrency.success'),
                error: (err: { message?: string } | undefined) =>
                  err?.message ?? t('editSection.saveError'),
              },
            ).unwrap();
          }}
          renderRead={() => (
            <>
              {/* Main table */}
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Description</TableHead>
                      <TableHead className="text-center">Currency</TableHead>
                      <TableHead className="text-right">
                        Original Amount
                      </TableHead>
                      <TableHead className="hidden md:table-cell text-right">
                        Exchange Rate
                      </TableHead>
                      <TableHead className="text-right">
                        Converted to {baseCurrency}
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {safeLines.map((item, index) => {
                      const itemCurrency = item.currency_code || baseCurrency;
                      const hasConversion = item.exchange_rate !== null;

                      return (
                        <TableRow key={index}>
                          <TableCell className="font-medium dark:text-slate-100">
                            {item.description}
                          </TableCell>
                          <TableCell className="text-center">
                            <Badge
                              variant={
                                itemCurrency === baseCurrency
                                  ? 'default'
                                  : 'secondary'
                              }
                              className="dark:bg-slate-700 dark:text-slate-200"
                            >
                              {itemCurrency}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right dark:text-slate-100">
                            {formatCurrency(
                              item.original_amount ?? item.amount,
                              itemCurrency,
                            )}
                          </TableCell>
                          <TableCell className="hidden md:table-cell text-right dark:text-slate-300">
                            {hasConversion ? (
                              <div className="flex flex-col items-end">
                                <span className="font-mono text-sm">
                                  × {item.exchange_rate?.toFixed(8)}
                                </span>
                                {item.exchange_rate_formula && (
                                  <span className="text-xs text-muted-foreground dark:text-slate-500">
                                    {item.exchange_rate_formula}
                                  </span>
                                )}
                              </div>
                            ) : (
                              <span className="text-muted-foreground dark:text-slate-500">
                                N/A
                              </span>
                            )}
                          </TableCell>
                          <TableCell className="text-right font-semibold dark:text-slate-100">
                            {typeof item.converted_amount === 'number' ? (
                              formatCurrency(
                                item.converted_amount,
                                baseCurrency,
                              )
                            ) : item.currency_code &&
                              item.currency_code !== baseCurrency ? (
                              (() => {
                                const code = item.currency_code;
                                const rate = fxRates?.[code];
                                // If we have a rate, render the live-computed
                                // base-currency amount; otherwise render the
                                // N/A (CODE) sentinel so the foreign value is
                                // never mislabelled as base currency.
                                if (
                                  typeof rate === 'number' &&
                                  rate > 0
                                ) {
                                  return formatCurrency(
                                    item.amount / rate,
                                    baseCurrency,
                                  );
                                }
                                return (
                                  <span
                                    className="text-muted-foreground dark:text-slate-500"
                                    data-test="converted-amount-na"
                                    data-testid="converted-amount-na"
                                  >
                                    N/A ({code})
                                  </span>
                                );
                              })()
                            ) : (
                              formatCurrency(item.amount, baseCurrency)
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {/* Mobile-friendly note */}
              <div className="mt-3 md:hidden">
                <p className="text-xs text-muted-foreground dark:text-slate-500">
                  Note: Exchange rate details are hidden on mobile. View on a
                  larger screen for full conversion formulas.
                </p>
              </div>

              {/* Currency Subtotals Section */}
              {safeLines.length > 0 && (
                <div className="mt-6 pt-4 border-t dark:border-slate-700">
                  <h4 className="text-sm font-semibold mb-3 dark:text-slate-300">
                    Currency Subtotals
                  </h4>
                  <div className="grid gap-2">
                    {currencies.map((currencyCode) => {
                      const subtotal = calculateCurrencySubtotal(
                        safeLines,
                        currencyCode,
                      );
                      return (
                        <div
                          key={currencyCode}
                          className="flex justify-between items-center"
                        >
                          <span className="text-sm text-muted-foreground dark:text-slate-400">
                            Subtotal ({currencyCode}):
                          </span>
                          <span className="font-semibold dark:text-slate-100">
                            {formatCurrency(subtotal, currencyCode)}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Grand Total */}
              {safeLines.length > 0 && (
                <div className="mt-4 pt-4 border-t dark:border-slate-700">
                  <div className="flex justify-between items-center">
                    <span className="font-semibold text-lg dark:text-slate-300">
                      Grand Total ({baseCurrency}):
                    </span>
                    <span className="font-bold text-xl dark:text-slate-100">
                      {formatCurrency(grandTotal, baseCurrency)}
                    </span>
                  </div>
                </div>
              )}

              {/* Phase 50-14: warning chip when at least one line could not
                  be FX-converted. Drives the user to add a rate or correct
                  the currency code rather than silently corrupting the total. */}
              {grandTotalResult.hasUnconvertedItems && (
                <div
                  className="mt-2 text-xs text-amber-700 dark:text-amber-400"
                  data-test="multi-currency-missing-rates-warning"
                  data-testid="multi-currency-missing-rates-warning"
                >
                  <Trans
                    i18nKey="invoices:multiCurrency.missingRatesWarning"
                    values={{
                      count: grandTotalResult.missingRates.length,
                      codes: grandTotalResult.missingRates.join(', '),
                    }}
                  />
                </div>
              )}

              {/* Calculation Note */}
              <div className="mt-3">
                <p className="text-xs text-muted-foreground dark:text-slate-500">
                  Grand total calculated by summing all converted amounts in
                  base currency. Minor rounding differences (±$0.05) are
                  acceptable due to exchange rate precision.
                </p>
              </div>
            </>
          )}
          renderEdit={(values, setValues) => (
            <div className="space-y-3">
              {values.lines.map((line, index) => (
                <div
                  key={line._localKey}
                  className="grid grid-cols-1 md:grid-cols-6 gap-2 items-end p-3 border border-slate-200 dark:border-slate-700 rounded-lg"
                  data-test={`mc-line-edit-row-${index}`}
                >
                  <div className="md:col-span-2">
                    <Label
                      htmlFor={`mc-line-${index}-description`}
                      className="text-xs text-muted-foreground"
                    >
                      Description
                    </Label>
                    <Input
                      id={`mc-line-${index}-description`}
                      value={line.description ?? ''}
                      onChange={(e) =>
                        setValues((p) => {
                          const updated = [...p.lines];
                          updated[index] = {
                            ...updated[index]!,
                            description: e.target.value,
                          };
                          return { lines: updated };
                        })
                      }
                      data-test={`mc-line-edit-${index}-description`}
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor={`mc-line-${index}-amount`}
                      className="text-xs text-muted-foreground"
                    >
                      Amount
                    </Label>
                    <Input
                      id={`mc-line-${index}-amount`}
                      type="number"
                      step="0.01"
                      min="0"
                      value={line.amount ?? 0}
                      onChange={(e) =>
                        setValues((p) => {
                          const updated = [...p.lines];
                          updated[index] = {
                            ...updated[index]!,
                            amount: parseFloat(e.target.value) || 0,
                          };
                          return { lines: updated };
                        })
                      }
                      data-test={`mc-line-edit-${index}-amount`}
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor={`mc-line-${index}-currency`}
                      className="text-xs text-muted-foreground"
                    >
                      Currency
                    </Label>
                    <Input
                      id={`mc-line-${index}-currency`}
                      maxLength={3}
                      value={line.currency_code ?? ''}
                      onChange={(e) =>
                        setValues((p) => {
                          const updated = [...p.lines];
                          updated[index] = {
                            ...updated[index]!,
                            currency_code: e.target.value.toUpperCase(),
                          };
                          return { lines: updated };
                        })
                      }
                      data-test={`mc-line-edit-${index}-currency`}
                    />
                  </div>
                  <div>
                    <Label
                      htmlFor={`mc-line-${index}-rate`}
                      className="text-xs text-muted-foreground"
                    >
                      Exchange Rate
                    </Label>
                    <Input
                      id={`mc-line-${index}-rate`}
                      type="number"
                      step="0.00000001"
                      min="0"
                      value={line.exchange_rate ?? ''}
                      onChange={(e) =>
                        setValues((p) => {
                          const updated = [...p.lines];
                          updated[index] = {
                            ...updated[index]!,
                            exchange_rate:
                              e.target.value === ''
                                ? null
                                : parseFloat(e.target.value),
                          };
                          return { lines: updated };
                        })
                      }
                      data-test={`mc-line-edit-${index}-rate`}
                    />
                  </div>
                  <div className="flex justify-end">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() =>
                        setValues((p) => ({
                          lines: p.lines.filter((_, i) => i !== index),
                        }))
                      }
                      aria-label={t('lineItems.deleteRow')}
                      data-test={`mc-line-edit-${index}-delete`}
                    >
                      <Trash2 className="h-4 w-4 text-red-600" />
                    </Button>
                  </div>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setValues((p) => ({
                    lines: [
                      ...p.lines,
                      {
                        _localKey: `${reactId}-mc-new-${Date.now()}-${p.lines.length}`,
                        description: '',
                        quantity: 0,
                        rate: 0,
                        amount: 0,
                        currency_code: baseCurrency,
                        original_amount: null,
                        converted_amount: null,
                        exchange_rate: null,
                        exchange_rate_formula: null,
                      },
                    ],
                  }))
                }
                data-test="mc-line-edit-add"
              >
                <Plus className="h-4 w-4 mr-1" /> Add Line
              </Button>
            </div>
          )}
        />
      </CardContent>
    </Card>
  );
}
