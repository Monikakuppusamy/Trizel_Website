'use client';

import { useState } from 'react';

import { ChevronDown, ChevronRight } from 'lucide-react';

import { Trans } from '@kit/ui/trans';

import type { PoLineItemForReview } from '../_lib/server/po-queries';

const currencyFormatter = new Intl.NumberFormat('en-AU', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

function formatCurrency(value: number | null, currency: string | null): string {
  if (value === null) return '—';
  const formatted = currencyFormatter.format(value);
  return currency ? `${currency} ${formatted}` : formatted;
}

function formatTotal(value: number, currency: string | null): string {
  const formatted = currencyFormatter.format(value);
  return currency ? `${currency} ${formatted}` : formatted;
}

function toKebabCase(str: string): string {
  return str.toLowerCase().replace(/[\s/]+/g, '-');
}

interface PoLineItemsSectionProps {
  lineItems: PoLineItemForReview[];
  currency: string | null;
}

export function PoLineItemsSection({
  lineItems,
  currency,
}: PoLineItemsSectionProps) {
  // Group line items by section
  const sectionMap = new Map<string, PoLineItemForReview[]>();

  for (const item of lineItems) {
    const sectionName = item.section?.trim() || 'Other';
    if (!sectionMap.has(sectionName)) {
      sectionMap.set(sectionName, []);
    }
    sectionMap.get(sectionName)!.push(item);
  }

  const sectionNames = Array.from(sectionMap.keys());

  // Default: all sections expanded
  const [expandedSections, setExpandedSections] = useState<Set<string>>(
    new Set(sectionNames),
  );

  const toggleSection = (sectionName: string) => {
    setExpandedSections((prev) => {
      const next = new Set(prev);
      if (next.has(sectionName)) {
        next.delete(sectionName);
      } else {
        next.add(sectionName);
      }
      return next;
    });
  };

  return (
    <div data-test="po-line-items-section" className="flex flex-col gap-3">
      <h3 className="text-lg font-semibold">Line Items</h3>

      {lineItems.length === 0 ? (
        <p className="text-muted-foreground rounded-lg border border-dashed p-8 text-center text-sm">
          No line items found for this purchase order.
        </p>
      ) : (
        sectionNames.map((sectionName) => {
          const items = sectionMap.get(sectionName)!;
          const isExpanded = expandedSections.has(sectionName);
          const sectionTotal = items.reduce(
            (sum, item) => sum + (item.total_price ?? 0),
            0,
          );
          const kebabName = toKebabCase(sectionName);

          return (
            <div key={sectionName} className="rounded-md border">
              {/* Section header */}
              <div
                className="bg-muted/40 cursor-pointer rounded-md py-3 px-4 flex items-center gap-2"
                onClick={() => toggleSection(sectionName)}
                data-test={`po-section-header-${kebabName}`}
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4 shrink-0" />
                ) : (
                  <ChevronRight className="h-4 w-4 shrink-0" />
                )}
                <span className="font-semibold text-sm">{sectionName}</span>
                <span className="text-sm text-muted-foreground"> — </span>
                <span className="text-sm font-semibold">{items.length} items</span>
                <span className="text-sm text-muted-foreground"> — </span>
                <span className="text-sm font-semibold">
                  {formatTotal(sectionTotal, currency)}
                </span>
              </div>

              {/* Line items table */}
              {isExpanded && (
                <div className="overflow-x-auto">
                  <table
                    className="w-full text-sm"
                    data-test={`po-section-table-${kebabName}`}
                  >
                    <thead>
                      <tr className="border-b">
                        <th className="text-xs font-semibold uppercase tracking-wide text-foreground px-4 py-2 text-left w-24">
                          <Trans i18nKey="purchase-orders:detail.lineItems.columns.itemNo" />
                        </th>
                        <th className="text-xs font-semibold uppercase tracking-wide text-foreground px-4 py-2 text-left min-w-0 flex-1">
                          <Trans i18nKey="purchase-orders:detail.lineItems.columns.description" />
                        </th>
                        <th className="text-xs font-semibold uppercase tracking-wide text-foreground px-4 py-2 text-right w-16">
                          <Trans i18nKey="purchase-orders:detail.lineItems.columns.qty" />
                        </th>
                        <th className="text-xs font-semibold uppercase tracking-wide text-foreground px-4 py-2 text-right w-28">
                          <Trans i18nKey="purchase-orders:detail.lineItems.columns.unitPrice" />
                        </th>
                        <th className="text-xs font-semibold uppercase tracking-wide text-foreground px-4 py-2 text-right w-28">
                          <Trans i18nKey="purchase-orders:detail.lineItems.columns.total" />
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => (
                        <tr key={item.id} className="border-b last:border-b-0">
                          <td className="px-4 py-2 w-24">
                            {item.lovisa_item_no ?? '—'}
                          </td>
                          <td className="px-4 py-2 min-w-0 max-w-xs truncate">
                            {item.description ?? '—'}
                          </td>
                          <td className="px-4 py-2 w-16 text-right">
                            {item.qty ?? '—'}
                          </td>
                          <td className="px-4 py-2 w-28 text-right">
                            {formatCurrency(item.price_per_unit, currency)}
                          </td>
                          <td className="px-4 py-2 w-28 text-right">
                            {formatCurrency(item.total_price, currency)}
                          </td>
                        </tr>
                      ))}
                      {/* Section total row */}
                      <tr className="bg-muted/20 font-semibold">
                        <td colSpan={4} className="px-4 py-2" />
                        <td className="px-4 py-2 text-right">
                          {formatTotal(sectionTotal, currency)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
