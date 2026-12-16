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
import { ArrowRightLeft } from 'lucide-react';

import type { CurrencyLineItem } from '../../_lib/schemas/enhanced-extracted-data.schema';
import { updateInvoiceExchangeAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';
import { CorrectedFieldBadge } from './corrected-field-badge';
import { EditableSectionWrapper } from './editable-section-wrapper';

interface ExchangeRateSummaryProps {
  lineItems: CurrencyLineItem[];
  baseCurrency: string;
  /**
   * Optional: extracted_data.exchange_rate_info section. When provided, the
   * editable form is seeded from it. When absent, the form starts empty.
   */
  exchangeRateInfo?: {
    source_currency?: string | null;
    target_currency?: string | null;
    exchange_rate?: number | null;
    exchange_rate_formula?: string | null;
    conversion_date?: string | null;
  } | null;
  /** Phase 50-07: status + permission gate evaluated by the server. */
  canEdit?: boolean;
  /** Phase 50-07: status surfaced in the disabled-edit tooltip. */
  invoiceStatus?: string;
  /** Phase 50-07: account slug — forwarded to updateInvoiceExchangeAction. */
  accountSlug?: string;
  /** Phase 50-07: invoice id — forwarded to updateInvoiceExchangeAction. */
  invoiceId?: string;
  /** Phase 50-07: corrected-field map (W-03 wire format). */
  correctedFields?: CorrectedFieldsRecord;
}

interface ExchangeEditValues {
  source_currency: string;
  target_currency: string;
  exchange_rate: number;
  exchange_rate_formula: string;
  conversion_date: string;
}

/**
 * ExchangeRateSummary Component
 *
 * Displays a summary card of all exchange rates used in the invoice.
 * Shows prominent conversion formulas for each foreign currency.
 *
 * Phase 50-07 Task 4: Wrapped in EditableSectionWrapper. Saves via
 * updateInvoiceExchangeAction (extracted_data.exchange_rate_info JSONB
 * section). Initial values are drawn from `exchangeRateInfo` when
 * provided, otherwise derived from the first foreign-currency line item.
 */
export function ExchangeRateSummary({
  lineItems,
  baseCurrency,
  exchangeRateInfo,
  canEdit = false,
  invoiceStatus,
  accountSlug,
  invoiceId,
  correctedFields = {} as CorrectedFieldsRecord,
}: ExchangeRateSummaryProps) {
  const { t } = useTranslation('invoices');

  // Extract unique exchange rates by currency
  const exchangeRateMap = new Map<
    string,
    {
      rate: number;
      formula: string;
      fromCurrency: string;
      toCurrency: string;
    }
  >();

  lineItems.forEach((item) => {
    if (
      item.exchange_rate &&
      item.currency_code &&
      item.currency_code !== baseCurrency
    ) {
      if (!exchangeRateMap.has(item.currency_code)) {
        exchangeRateMap.set(item.currency_code, {
          rate: item.exchange_rate,
          formula:
            item.exchange_rate_formula ||
            `1 ${item.currency_code} = ${item.exchange_rate.toFixed(8)} ${baseCurrency}`,
          fromCurrency: item.currency_code,
          toCurrency: baseCurrency,
        });
      }
    }
  });

  // Don't render if no exchange rates found and edit mode unavailable
  if (exchangeRateMap.size === 0 && !canEdit) {
    return null;
  }

  // Derive seed values for the editable form
  const firstForeign = Array.from(exchangeRateMap.values())[0];
  const initialValues: ExchangeEditValues = {
    source_currency:
      exchangeRateInfo?.source_currency ?? firstForeign?.fromCurrency ?? '',
    target_currency:
      exchangeRateInfo?.target_currency ?? firstForeign?.toCurrency ?? baseCurrency,
    exchange_rate: exchangeRateInfo?.exchange_rate ?? firstForeign?.rate ?? 0,
    exchange_rate_formula:
      exchangeRateInfo?.exchange_rate_formula ?? firstForeign?.formula ?? '',
    conversion_date: exchangeRateInfo?.conversion_date ?? '',
  };

  return (
    <Card className="dark:bg-slate-900 dark:border-slate-700">
      <CardHeader>
        <div className="flex items-center gap-2">
          <ArrowRightLeft className="h-5 w-5 text-blue-600 dark:text-blue-400" />
          <CardTitle className="dark:text-slate-100 flex items-center">
            <span>Exchange Rates</span>
            {correctedFields['exchange_rate_info'] && (
              <CorrectedFieldBadge
                fieldName="exchange_rate_info"
                userEmail={correctedFields['exchange_rate_info']!.userEmail}
                timestamp={correctedFields['exchange_rate_info']!.timestamp}
              />
            )}
          </CardTitle>
        </div>
        <CardDescription className="dark:text-slate-400">
          Currency conversion rates applied in this invoice
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EditableSectionWrapper
          sectionId="exchange-rate"
          canEdit={canEdit && Boolean(accountSlug && invoiceId)}
          invoiceStatus={invoiceStatus}
          initialValues={initialValues}
          onSave={async (values) => {
            if (!accountSlug || !invoiceId) {
              throw new Error(
                'Missing accountSlug/invoiceId for exchange edit',
              );
            }
            const upperSource =
              values.source_currency.length === 3
                ? values.source_currency.toUpperCase()
                : undefined;
            const upperTarget =
              values.target_currency.length === 3
                ? values.target_currency.toUpperCase()
                : undefined;
            await toast.promise(
              updateInvoiceExchangeAction({
                invoiceId,
                accountSlug,
                source_currency: upperSource,
                target_currency: upperTarget,
                exchange_rate:
                  typeof values.exchange_rate === 'number'
                    ? values.exchange_rate
                    : undefined,
                exchange_rate_formula: values.exchange_rate_formula || null,
                conversion_date: values.conversion_date || undefined,
              }),
              {
                loading: t('editSection.exchange.saving'),
                success: t('editSection.exchange.success'),
                error: (err: { message?: string } | undefined) =>
                  err?.message ?? t('editSection.saveError'),
              },
            ).unwrap();
          }}
          renderRead={() => (
            <div className="space-y-4">
              {Array.from(exchangeRateMap.entries()).map(
                ([currency, rateInfo]) => (
                  <div
                    key={currency}
                    className="flex flex-col gap-2 p-4 bg-blue-50 dark:bg-blue-950/30 rounded-lg border border-blue-200 dark:border-blue-800"
                  >
                    {/* Currency Pair */}
                    <div className="flex items-center gap-2">
                      <Badge
                        variant="secondary"
                        className="dark:bg-blue-800 dark:text-blue-100"
                      >
                        <span className="flex items-center">
                          {rateInfo.fromCurrency}
                          {correctedFields['source_currency'] && (
                            <CorrectedFieldBadge
                              fieldName="source_currency"
                              userEmail={correctedFields['source_currency']!.userEmail}
                              timestamp={correctedFields['source_currency']!.timestamp}
                            />
                          )}
                        </span>
                      </Badge>
                      <ArrowRightLeft className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                      <Badge
                        variant="default"
                        className="dark:bg-blue-700 dark:text-blue-50"
                      >
                        <span className="flex items-center">
                          {rateInfo.toCurrency}
                          {correctedFields['target_currency'] && (
                            <CorrectedFieldBadge
                              fieldName="target_currency"
                              userEmail={correctedFields['target_currency']!.userEmail}
                              timestamp={correctedFields['target_currency']!.timestamp}
                            />
                          )}
                        </span>
                      </Badge>
                    </div>

                    {/* Exchange Rate Value */}
                    <div className="flex items-baseline gap-2">
                      <span className="text-sm text-slate-600 dark:text-slate-400">
                        Rate:
                      </span>
                      <span className="text-lg font-bold font-mono text-blue-900 dark:text-blue-100 flex items-center">
                        <span>{rateInfo.rate.toFixed(8)}</span>
                        {correctedFields['exchange_rate'] && (
                          <CorrectedFieldBadge
                            fieldName="exchange_rate"
                            userEmail={correctedFields['exchange_rate']!.userEmail}
                            timestamp={correctedFields['exchange_rate']!.timestamp}
                          />
                        )}
                      </span>
                    </div>

                    {/* Conversion Formula */}
                    {rateInfo.formula && (
                      <div className="mt-2 p-3 bg-white dark:bg-slate-800 rounded border border-blue-100 dark:border-blue-900">
                        <p className="text-xs text-slate-500 dark:text-slate-400 mb-1">
                          Example Conversion:
                        </p>
                        <p className="text-sm font-mono text-slate-900 dark:text-slate-100">
                          {rateInfo.formula}
                        </p>
                      </div>
                    )}
                  </div>
                ),
              )}

              {/* Conversion date row (only if extracted_data has it) */}
              {exchangeRateInfo?.conversion_date && (
                <div className="flex items-center text-sm text-slate-600 dark:text-slate-400">
                  <span>
                    Conversion Date: {exchangeRateInfo.conversion_date}
                  </span>
                  {correctedFields['conversion_date'] && (
                    <CorrectedFieldBadge
                      fieldName="conversion_date"
                      userEmail={correctedFields['conversion_date']!.userEmail}
                      timestamp={correctedFields['conversion_date']!.timestamp}
                    />
                  )}
                </div>
              )}

              {/* Info Note */}
              <div className="mt-4 pt-3 border-t dark:border-slate-700">
                <p className="text-xs text-muted-foreground dark:text-slate-500">
                  Exchange rates shown are as stated in the invoice. All
                  amounts have been converted to {baseCurrency} using these
                  rates.
                </p>
              </div>
            </div>
          )}
          renderEdit={(values, setValues) => (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label
                  htmlFor="exchange-rate-source_currency"
                  className="text-xs text-muted-foreground"
                >
                  Source Currency (ISO 4217)
                </Label>
                <Input
                  id="exchange-rate-source_currency"
                  maxLength={3}
                  value={values.source_currency}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      source_currency: e.target.value.toUpperCase(),
                    }))
                  }
                  data-test="exchange-rate-edit-source-currency"
                />
              </div>
              <div>
                <Label
                  htmlFor="exchange-rate-target_currency"
                  className="text-xs text-muted-foreground"
                >
                  Target Currency (ISO 4217)
                </Label>
                <Input
                  id="exchange-rate-target_currency"
                  maxLength={3}
                  value={values.target_currency}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      target_currency: e.target.value.toUpperCase(),
                    }))
                  }
                  data-test="exchange-rate-edit-target-currency"
                />
              </div>
              <div>
                <Label
                  htmlFor="exchange-rate-exchange_rate"
                  className="text-xs text-muted-foreground"
                >
                  Exchange Rate
                </Label>
                <Input
                  id="exchange-rate-exchange_rate"
                  type="number"
                  step="0.00000001"
                  min="0"
                  value={values.exchange_rate}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      exchange_rate: parseFloat(e.target.value) || 0,
                    }))
                  }
                  data-test="exchange-rate-edit-rate"
                />
              </div>
              <div>
                <Label
                  htmlFor="exchange-rate-conversion_date"
                  className="text-xs text-muted-foreground"
                >
                  Conversion Date
                </Label>
                <Input
                  id="exchange-rate-conversion_date"
                  type="date"
                  value={values.conversion_date}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      conversion_date: e.target.value,
                    }))
                  }
                  data-test="exchange-rate-edit-conversion-date"
                />
              </div>
              <div className="md:col-span-2">
                <Label
                  htmlFor="exchange-rate-exchange_rate_formula"
                  className="text-xs text-muted-foreground"
                >
                  Formula (optional)
                </Label>
                <Input
                  id="exchange-rate-exchange_rate_formula"
                  value={values.exchange_rate_formula}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      exchange_rate_formula: e.target.value,
                    }))
                  }
                  data-test="exchange-rate-edit-formula"
                />
              </div>
            </div>
          )}
        />
      </CardContent>
    </Card>
  );
}
