'use client';

import { Fragment, useMemo, useState } from 'react';

import {
  AlertCircle,
  AlertTriangle,
  CheckCircle,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';
import { Trans } from '@kit/ui/trans';

import type { ParsedPo } from '../_lib/server/po-upload-actions';

interface PoPreviewTableProps {
  pos: ParsedPo[];
}

const PAGE_SIZE = 25;

type DisplayMap = Partial<Record<string, unknown>>;

type UnifiedRow = {
  rowNumber: number;
  // True iff the row produced a parsed PoTemplateRow (entry came from
  // `line_items`). Header-conflict errors attach to parsed rows, so a row
  // may have isParsed=true AND a non-empty errors[]. Required-field errors
  // yield isParsed=false (entry came from `errored_row_data`).
  isParsed: boolean;
  // Per-column showable values. Successful parses store typed values; failed
  // coercions store the raw cell value as a fallback (so e.g. qty="abc"
  // shows literally "abc" instead of '—'). Missing cells are absent.
  display: DisplayMap;
  errors: ParsedPo['errors'];
  warnings: ParsedPo['warnings'];
};

/**
 * TRZ-67: collapse a ParsedPo's four parallel streams (line_items +
 * line_item_row_numbers, errored_row_data, errors[], warnings[]) into a
 * single rowNumber-keyed list sorted by rowNumber ascending. Used by the
 * per-PO expanded review grid to render every input row in true input
 * order — one row per input row, error/warning messages displayed inline
 * on the row itself rather than as separate sub-rows.
 *
 * Each unified entry exposes a `display` map populated from either the
 * parsed line item (for valid rows) or `errored_row_data` (for errored
 * rows). The renderer reads `display.item_no`, `display.description`,
 * etc., falling back to '—' for any key absent from the map.
 *
 * Backwards-defensive: when `line_item_row_numbers` is shorter than
 * `line_items` (e.g. from older fixtures) we fall back to the line_items
 * index as a stand-in rowNumber so the render never crashes.
 */
function buildUnifiedRows(po: ParsedPo): UnifiedRow[] {
  const byRow = new Map<number, UnifiedRow>();

  function ensure(rowNumber: number): UnifiedRow {
    let entry = byRow.get(rowNumber);
    if (!entry) {
      entry = {
        rowNumber,
        isParsed: false,
        display: {},
        errors: [],
        warnings: [],
      };
      byRow.set(rowNumber, entry);
    }
    return entry;
  }

  for (let i = 0; i < po.line_items.length; i++) {
    const rowNumber = po.line_item_row_numbers[i] ?? i;
    const entry = ensure(rowNumber);
    entry.isParsed = true;
    // Spread the typed line item so the renderer has every field available.
    entry.display = { ...(po.line_items[i] as Record<string, unknown>) };
  }
  for (const errored of po.errored_row_data ?? []) {
    const entry = ensure(errored.rowNumber);
    // Errored rows: surface whatever the validator could capture.
    entry.display = { ...errored.display };
    // isParsed stays false (no line_items entry for this rowNumber).
  }
  for (const err of po.errors) {
    ensure(err.rowNumber).errors.push(err);
  }
  for (const w of po.warnings) {
    ensure(w.rowNumber).warnings.push(w);
  }

  return Array.from(byRow.values()).sort((a, b) => a.rowNumber - b.rowNumber);
}

/**
 * Phase 40 D-01/D-02 preview table — updated in TRZ-48 Bug 4 (chevron toggle),
 * TRZ-58 (pinned errors + pagination on ready rows), and TRZ-67 (unified
 * line-item review).
 *
 * Renders ParsedPo[] as a row-grouped table:
 *   - Errored POs render in a non-paginated section pinned at the top.
 *   - Ready POs (no errors, may have warnings) render below in pages of 25.
 *   - Each PO has a chevron toggle revealing per-row review entries.
 *   - Errored POs default to EXPANDED; warning-only POs default to COLLAPSED.
 *
 * TRZ-67 redesign: when expanded, render a UNIFIED list of every input row
 * for the PO in true input order (rowNumber asc). EXACTLY one row per input
 * line — no separate error/warning sub-rows beneath. Each row renders:
 *   - Valid lines: default styling, item_no / description / qty / unit_price
 *     populated from the parsed line item data.
 *   - Errored lines: red-tinted background, partial display data (raw cell
 *     values for fields that failed coercion, parsed values for fields that
 *     succeeded, '—' only for fields that were missing), with the error
 *     message(s) shown inline as a red badge at the end of the same row.
 *   - Warning-bearing lines: warning message(s) shown inline as an amber
 *     badge at the end of the row (row body stays default-color since
 *     warnings are non-blocking, unless the row also carries an error).
 *   - Header-conflict errors (errors that attach to a parsed row) render as
 *     a red badge on the parsed row itself rather than as a phantom row.
 *
 * Interleaving relies on `po.line_item_row_numbers[i]` carrying the input
 * rowNumber for each `po.line_items[i]` entry, and `po.errored_row_data[i]`
 * carrying partial display data for failed rows. The Line Items count column
 * shows the total input row count for the PO (valid + errored combined).
 *
 * The orphan ParsedPo (po_number === '__no_po__') always carries errors per
 * Phase 39 D-14, so it lands in the errored section automatically.
 */
export function PoPreviewTable({ pos }: PoPreviewTableProps) {
  // Initialise: auto-expand any PO with content worth showing (errors,
  // warnings, or any line items). Reviewers always want at least the first
  // PO open — collapse only the trivial empty bucket.
  // TRZ-67: expand warning-only POs too so amber badges are visible without
  // requiring the reviewer to click each chevron.
  const initialExpanded = useMemo(() => {
    const set = new Set<string>();
    for (const po of pos) {
      if (po.errors.length > 0 || po.warnings.length > 0) {
        set.add(po.po_number);
      }
    }
    return set;
  }, [pos]);

  const [expanded, setExpanded] = useState<Set<string>>(initialExpanded);

  function toggleExpanded(poNumber: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(poNumber)) {
        next.delete(poNumber);
      } else {
        next.add(poNumber);
      }
      return next;
    });
  }

  // TRZ-58: partition into errored (pinned, non-paginated) and ready (paginated)
  const { errored, ready } = useMemo(() => {
    const errored: ParsedPo[] = [];
    const ready: ParsedPo[] = [];
    for (const po of pos) {
      if (po.errors.length > 0) {
        errored.push(po);
      } else {
        ready.push(po);
      }
    }
    return { errored, ready };
  }, [pos]);

  const totalPages = Math.max(1, Math.ceil(ready.length / PAGE_SIZE));
  const [page, setPage] = useState(1);
  const safePage = Math.min(page, totalPages);
  const pagedReady = ready.slice(
    (safePage - 1) * PAGE_SIZE,
    safePage * PAGE_SIZE,
  );

  function renderRow(po: ParsedPo) {
    const isErrored = po.errors.length > 0;
    const hasWarnings = po.warnings.length > 0;
    const hasLineItems = po.line_items.length > 0;
    // TRZ-67: unified list collects every input row for this PO. Renders any
    // row that contributed a line item, an error, or a warning — whichever
    // came first in input rowNumber order.
    const unifiedRows = buildUnifiedRows(po);
    const totalRowCount = unifiedRows.length;
    const hasSubRows = isErrored || hasWarnings || hasLineItems;
    const isExpanded = expanded.has(po.po_number);
    const isOrphan = po.po_number === '__no_po__';

    return (
      <Fragment key={po.po_number}>
        {/* Main PO row */}
        <tr
          className={cn(
            'border-b last:border-0',
            isErrored && 'bg-destructive/5',
          )}
          data-test="preview-po-row"
          data-po-number={po.po_number}
          aria-expanded={hasSubRows ? (isExpanded ? 'true' : 'false') : undefined}
        >
          {/* Chevron toggle — only for rows with sub-rows */}
          <td className="w-8 px-2 py-2">
            {hasSubRows ? (
              <button
                type="button"
                onClick={() => toggleExpanded(po.po_number)}
                aria-expanded={isExpanded}
                aria-label={po.po_number}
                className="text-muted-foreground hover:text-foreground flex items-center"
                data-test="preview-error-toggle"
                data-po-number={po.po_number}
              >
                {isExpanded ? (
                  <ChevronDown className="h-4 w-4" />
                ) : (
                  <ChevronRight className="h-4 w-4" />
                )}
              </button>
            ) : (
              <span className="inline-block w-4" />
            )}
          </td>
          <td className="px-3 py-2 font-mono text-xs">
            {isOrphan ? (
              <Trans
                i18nKey="purchase-orders:previewTable.unassignedRows"
                defaults="Unassigned rows"
              />
            ) : (
              po.po_number
            )}
          </td>
          <td className="px-3 py-2">{po.header.store_name ?? '—'}</td>
          <td className="px-3 py-2">{totalRowCount}</td>
          <td className="px-3 py-2">
            {isErrored ? (
              <div className="text-destructive flex items-center gap-1">
                <AlertCircle className="h-3.5 w-3.5" />
                <span className="text-xs">
                  <Trans
                    i18nKey="purchase-orders:previewTable.status.errorCount"
                    values={{ count: po.errors.length }}
                    defaults="{{count}} error"
                  />
                </span>
              </div>
            ) : hasWarnings ? (
              // WR-04: pair light/dark amber variants for theme contrast
              <div className="flex items-center gap-1 text-amber-600 dark:text-amber-400">
                <AlertTriangle className="h-3.5 w-3.5" />
                <span className="text-xs">
                  <Trans
                    i18nKey="purchase-orders:previewTable.status.warningCount"
                    values={{ count: po.warnings.length }}
                    defaults="{{count}} warning (Ready)"
                  />
                </span>
              </div>
            ) : (
              // WR-04: pair light/dark green variants for theme contrast
              <div className="flex items-center gap-1 text-green-600 dark:text-green-400">
                <CheckCircle className="h-3.5 w-3.5" />
                <span className="text-xs">
                  <Trans
                    i18nKey="purchase-orders:previewTable.status.ready"
                    defaults="Ready"
                  />
                </span>
              </div>
            )}
          </td>
        </tr>

        {/* TRZ-67: unified per-row review list — ONE row per input line.
            Errored rows render red with whatever partial data the validator
            could surface (raw values for failed coercions, parsed values
            for fields that succeeded), with the error message(s) inline as
            a red badge at the end of the same row. Warning messages
            render as an amber badge inline on their row. No separate
            sub-rows beneath. Order is strict input rowNumber order. */}
        {isExpanded &&
          unifiedRows.map((entry) => {
            const hasError = entry.errors.length > 0;
            const hasWarning = entry.warnings.length > 0;
            const errorBadge = entry.errors
              .map((e) => e.message)
              .join(' · ');
            const warningBadge = entry.warnings
              .map((w) => w.message)
              .join(' · ');
            const rowIsErrored = !entry.isParsed || hasError;
            return (
              <tr
                key={`u-${po.po_number}-${entry.rowNumber}`}
                className={cn(
                  'border-b last:border-0',
                  rowIsErrored && 'bg-destructive/5',
                )}
                data-test={
                  entry.isParsed
                    ? 'preview-line-item-row'
                    : 'preview-errored-row'
                }
                data-row-number={entry.rowNumber}
                data-item-no={entry.display.item_no as string | undefined}
                data-errored={rowIsErrored ? 'true' : 'false'}
              >
                <td className="w-8 px-2 py-1" />
                <td colSpan={4} className="px-3 py-1 pl-8 text-xs">
                  <div
                    className={cn(
                      'flex flex-wrap items-center gap-x-4 gap-y-1',
                      rowIsErrored
                        ? 'text-destructive'
                        : 'text-muted-foreground',
                    )}
                  >
                    <span className="font-mono">
                      <Trans
                        i18nKey="purchase-orders:previewTable.unifiedRow.rowLabel"
                        values={{ row: entry.rowNumber }}
                        defaults="Row {{row}}"
                      />
                    </span>
                    <span className="font-mono">
                      {entry.display.item_no !== undefined ? (
                        <Trans
                          i18nKey="purchase-orders:previewTable.unifiedRow.itemNo"
                          values={{
                            itemNo: String(entry.display.item_no),
                          }}
                          defaults="Item: {{itemNo}}"
                        />
                      ) : (
                        '—'
                      )}
                    </span>
                    <span
                      className={cn(
                        'truncate',
                        !rowIsErrored && 'text-foreground',
                      )}
                    >
                      {entry.display.description !== undefined
                        ? String(entry.display.description)
                        : '—'}
                    </span>
                    <span>
                      {entry.display.qty !== undefined ? (
                        <Trans
                          i18nKey="purchase-orders:previewTable.unifiedRow.qty"
                          values={{ qty: String(entry.display.qty) }}
                          defaults="Qty: {{qty}}"
                        />
                      ) : (
                        '—'
                      )}
                    </span>
                    <span>
                      {entry.display.unit_price !== undefined ? (
                        <Trans
                          i18nKey="purchase-orders:previewTable.unifiedRow.unitPrice"
                          values={{
                            price: String(entry.display.unit_price),
                          }}
                          defaults="Unit price: {{price}}"
                        />
                      ) : (
                        '—'
                      )}
                    </span>
                    {hasError && (
                      <span
                        className="bg-destructive text-destructive-foreground rounded-sm px-1.5 py-0.5 text-[11px] font-medium"
                        data-test="preview-error-badge"
                        data-row-number={entry.rowNumber}
                      >
                        {errorBadge}
                      </span>
                    )}
                    {hasWarning && (
                      <span
                        className="rounded-sm bg-amber-500 px-1.5 py-0.5 text-[11px] font-medium text-white dark:bg-amber-600"
                        data-test="preview-warning-badge"
                        data-row-number={entry.rowNumber}
                      >
                        {warningBadge}
                      </span>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
      </Fragment>
    );
  }

  function renderSectionHeader(label: React.ReactNode) {
    return (
      <tr className="bg-muted/30 border-b">
        <td
          colSpan={5}
          className="text-muted-foreground px-3 py-1.5 text-xs font-semibold uppercase tracking-wide"
        >
          {label}
        </td>
      </tr>
    );
  }

  return (
    <Card>
      <CardContent className="p-0">
        {/* Summary line: show when there are errored POs */}
        {errored.length > 0 && (
          <p className="text-muted-foreground px-3 pt-3 text-xs">
            <Trans
              i18nKey="purchase-orders:previewTable.errorRowsExpanded"
              values={{ count: errored.length }}
            />
          </p>
        )}

        <div className="overflow-x-auto">
          <table className="w-full text-sm" data-test="preview-table">
            <thead>
              <tr className="border-b bg-muted/50">
                {/* Chevron toggle column — fixed narrow width */}
                <th className="w-8 px-2 py-2" aria-hidden="true" />
                <th className="px-3 py-2 text-left font-medium">
                  <Trans
                    i18nKey="purchase-orders:previewTable.columns.poNumber"
                    defaults="PO Number"
                  />
                </th>
                <th className="px-3 py-2 text-left font-medium">
                  <Trans
                    i18nKey="purchase-orders:previewTable.columns.store"
                    defaults="Store"
                  />
                </th>
                <th className="px-3 py-2 text-left font-medium">
                  <Trans
                    i18nKey="purchase-orders:previewTable.columns.lineItems"
                    defaults="Line Items"
                  />
                </th>
                <th className="px-3 py-2 text-left font-medium">
                  <Trans
                    i18nKey="purchase-orders:previewTable.columns.status"
                    defaults="Status"
                  />
                </th>
              </tr>
            </thead>
            <tbody>
              {/* Errored section — pinned, never paginated */}
              {errored.length > 0 && (
                <Fragment>
                  {renderSectionHeader(
                    <Trans
                      i18nKey="purchase-orders:previewTable.errorsSectionHeader"
                      values={{ count: errored.length }}
                      defaults="Errors ({{count}})"
                    />,
                  )}
                  {errored.map(renderRow)}
                </Fragment>
              )}

              {/* Ready section — paginated. Only show its header when there are
                  errored rows above (so the user can see the partition). */}
              {ready.length > 0 && (
                <Fragment>
                  {errored.length > 0 &&
                    renderSectionHeader(
                      <Trans
                        i18nKey="purchase-orders:previewTable.readySectionHeader"
                        values={{ count: ready.length }}
                        defaults="Ready ({{count}})"
                      />,
                    )}
                  {pagedReady.map(renderRow)}
                </Fragment>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination — only render when ready section spans more than one page */}
        {ready.length > PAGE_SIZE && (
          <div
            className="flex items-center justify-between border-t px-3 py-2"
            data-test="preview-table-pagination"
          >
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={safePage === 1}
              data-test="preview-pagination-prev"
            >
              <Trans
                i18nKey="purchase-orders:previewTable.pagination.prev"
                defaults="Previous"
              />
            </Button>
            <span className="text-muted-foreground text-xs">
              <Trans
                i18nKey="purchase-orders:previewTable.pagination.pageOf"
                values={{ page: safePage, total: totalPages }}
                defaults="Page {{page}} of {{total}}"
              />
            </span>
            <Button
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={safePage === totalPages}
              data-test="preview-pagination-next"
            >
              <Trans
                i18nKey="purchase-orders:previewTable.pagination.next"
                defaults="Next"
              />
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
