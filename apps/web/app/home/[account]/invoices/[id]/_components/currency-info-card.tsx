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
import { Banknote } from 'lucide-react';

import { updateInvoiceHeaderAction } from '../../_lib/server/invoice-edit-actions';
import type { CorrectedFieldsRecord } from '../../_lib/server/audit-trail-helpers';
import { CorrectedFieldBadge } from './corrected-field-badge';
import { EditableSectionWrapper } from './editable-section-wrapper';

interface CurrencyInfoCardProps {
  currency: string;
  totalAmount: number;
  /** Phase 50-07: status + permission gate evaluated by the server. */
  canEdit?: boolean;
  /** Phase 50-07: status surfaced in the disabled-edit tooltip. */
  invoiceStatus?: string;
  /** Phase 50-07: account slug — forwarded to updateInvoiceHeaderAction. */
  accountSlug?: string;
  /** Phase 50-07: invoice id — forwarded to updateInvoiceHeaderAction. */
  invoiceId?: string;
  /** Phase 50-07: corrected-field map (W-03 wire format). */
  correctedFields?: CorrectedFieldsRecord;
}

/**
 * CurrencyInfoCard Component
 *
 * Displays the invoice currency for single-currency invoices.
 * Shows prominently when there are no exchange rates involved.
 *
 * Phase 50-07 Task 1 (W-04 resolution): Wrapped in EditableSectionWrapper.
 * Both `currency` (currency_code) and `totalAmount` (total_amount) are
 * HEADER columns on `invoices` — so this section saves via
 * `updateInvoiceHeaderAction` (NOT the exchange-rate action).
 *
 * The 3-letter currency code is resolved to `currencies.id` UUID inside the
 * action via W-02's `resolveCurrencyIdByCode` helper.
 */
export function CurrencyInfoCard({
  currency,
  totalAmount,
  canEdit = false,
  invoiceStatus,
  accountSlug,
  invoiceId,
  correctedFields = {} as CorrectedFieldsRecord,
}: CurrencyInfoCardProps) {
  const { t } = useTranslation('invoices');

  // Format currency name from code
  const getCurrencyName = (code: string): string => {
    const currencyNames: Record<string, string> = {
      USD: 'US Dollar',
      AUD: 'Australian Dollar',
      NZD: 'New Zealand Dollar',
      EUR: 'Euro',
      GBP: 'British Pound',
      CAD: 'Canadian Dollar',
      JPY: 'Japanese Yen',
      CNY: 'Chinese Yuan',
      SGD: 'Singapore Dollar',
      HKD: 'Hong Kong Dollar',
    };

    return currencyNames[code] || code;
  };

  return (
    <Card className="dark:bg-slate-900 dark:border-slate-700">
      <CardHeader>
        <div className="flex items-center gap-2">
          <Banknote className="h-5 w-5 text-green-600 dark:text-green-400" />
          <CardTitle className="dark:text-slate-100">Invoice Currency</CardTitle>
        </div>
        <CardDescription className="dark:text-slate-400">
          All amounts in this invoice are in a single currency
        </CardDescription>
      </CardHeader>
      <CardContent>
        <EditableSectionWrapper
          sectionId="currency-info"
          canEdit={canEdit && Boolean(accountSlug && invoiceId)}
          invoiceStatus={invoiceStatus}
          initialValues={{
            currencyCode: currency ?? 'USD',
            totalAmount: totalAmount ?? 0,
          }}
          onSave={async (values) => {
            if (!accountSlug || !invoiceId) {
              throw new Error('Missing accountSlug/invoiceId for currency edit');
            }
            await toast.promise(
              updateInvoiceHeaderAction({
                invoiceId,
                accountSlug,
                currencyCode: values.currencyCode || undefined,
                totalAmount:
                  typeof values.totalAmount === 'number'
                    ? values.totalAmount
                    : undefined,
              }),
              {
                loading: t('editSection.header.saving'),
                success: t('editSection.header.success'),
                error: (err: { message?: string } | undefined) =>
                  err?.message ?? t('editSection.saveError'),
              },
            ).unwrap();
          }}
          renderRead={(values) => (
            <>
              <div className="flex items-center justify-between p-4 bg-green-50 dark:bg-green-950/30 rounded-lg border border-green-200 dark:border-green-800">
                <div className="flex flex-col gap-2">
                  <div className="flex items-center gap-3">
                    <Badge
                      variant="default"
                      className="text-lg px-4 py-2 bg-green-600 dark:bg-green-700 dark:text-green-50"
                    >
                      <span className="flex items-center">
                        {values.currencyCode}
                        {correctedFields['currency_id'] && (
                          <CorrectedFieldBadge
                            fieldName="currency_id"
                            userEmail={correctedFields['currency_id']!.userEmail}
                            timestamp={correctedFields['currency_id']!.timestamp}
                          />
                        )}
                      </span>
                    </Badge>
                    <div className="flex flex-col">
                      <span className="text-sm font-medium text-slate-900 dark:text-slate-100">
                        {getCurrencyName(values.currencyCode)}
                      </span>
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        No currency conversion required
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center text-sm text-slate-700 dark:text-slate-300">
                    <span>
                      Total: {values.totalAmount} {values.currencyCode}
                    </span>
                    {correctedFields['total_amount'] && (
                      <CorrectedFieldBadge
                        fieldName="total_amount"
                        userEmail={correctedFields['total_amount']!.userEmail}
                        timestamp={correctedFields['total_amount']!.timestamp}
                      />
                    )}
                  </div>
                </div>
              </div>

              {/* Info Note */}
              <div className="mt-4 pt-3 border-t dark:border-slate-700">
                <p className="text-xs text-muted-foreground dark:text-slate-500">
                  This invoice contains charges exclusively in{' '}
                  {values.currencyCode}. All line items and totals are in{' '}
                  {getCurrencyName(values.currencyCode)}.
                </p>
              </div>
            </>
          )}
          renderEdit={(values, setValues) => (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <Label
                  htmlFor="currency-info-currencyCode"
                  className="text-xs text-muted-foreground"
                >
                  Currency Code (ISO 4217)
                </Label>
                <Input
                  id="currency-info-currencyCode"
                  maxLength={3}
                  value={values.currencyCode}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      currencyCode: e.target.value.toUpperCase(),
                    }))
                  }
                  data-test="currency-info-edit-currency-code"
                />
              </div>
              <div>
                <Label
                  htmlFor="currency-info-totalAmount"
                  className="text-xs text-muted-foreground"
                >
                  Total Amount
                </Label>
                <Input
                  id="currency-info-totalAmount"
                  type="number"
                  step="0.01"
                  min="0"
                  value={values.totalAmount}
                  onChange={(e) =>
                    setValues((p) => ({
                      ...p,
                      totalAmount: parseFloat(e.target.value) || 0,
                    }))
                  }
                  data-test="currency-info-edit-total-amount"
                />
              </div>
            </div>
          )}
        />
      </CardContent>
    </Card>
  );
}
