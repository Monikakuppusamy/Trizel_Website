/**
 * ONE viewer for all thirteen reports.
 *
 * The catalogue row tells the screen everything it needs: which filters this report accepts, which
 * roll-ups it offers, which columns are identifiers and which are measures. So there are not
 * thirteen bespoke pages that can drift apart — there is one, and the thirteenth report costs a row
 * in a table rather than a screen.
 *
 * Two deliberate refusals:
 *  · No refresh button. The projection freshness is in the shell, with the one action that changes
 *    it. A report that asks the operator to press "refresh" is asking them to do the system's job.
 *  · No blank table. Zero rows says which filters produced zero, because "nothing here" and "you
 *    filtered everything out" are different facts and the docs/03 §8 incident was the first one
 *    wearing the second one's clothes.
 */
import { useEffect, useMemo, useState } from 'react';
import { runReport, ApiError, type Filters, type ReportMeta, type ReportRun } from './api';
import { LoadState, istStamp, shownStatus, useReceivables } from '../shell';
import {
  alignOf, formatCell, headerOf, HIDDEN, isMono, statusText, statusTone, ageingTone, STATUS_COLUMNS, summaryText,
} from './format';

/**
 * WHICH COLUMNS A REPORT MAY SHOW when the company keeps receivables in its own system (the switch is off), as an ALLOW-LIST: a
 * column that is not named here is not shown. A deny-list would show every receivables column a later migration adds to a report view
 * (a credit balance, say) until someone remembered to add it; an allow-list hides it by default. Only the two reports that carry
 * receivables columns are listed; every other report shows all its columns, as always.
 *
 * Customer Billing: what was billed. It KEEPS credited and net billed on purpose: credit notes are issued in Trizel, so those are
 * billing figures, not receivables (the decision of the product owner). Paid, outstanding and credit balance are not shown.
 *
 * Invoice Submission: a submission tracker, so invoice, customer, total, submitted, couriered and status. Every figure that is about
 * money received or owed is gone: paid, outstanding, days outstanding (ageing under another name), the ageing bracket, the due date,
 * the payment date, the credited amount and any credit balance.
 */
const OFF_MODE_ALLOW: Record<string, ReadonlySet<string>> = {
  customer_billing: new Set(['account_id', 'report_date', 'period_month', 'customer_id', 'customer_code', 'customer_name', 'invoice_count',
    'invoice_numbers', 'taxable_paise', 'tax_paise', 'disbursement_paise', 'total_billed_paise', 'credited_paise', 'net_billed_paise', 'lr_count', 'projected_at']),
  invoice_submission: new Set(['account_id', 'report_date', 'invoice_number', 'invoice_date', 'invoice_kind', 'invoice_status', 'customer_id', 'customer_code',
    'customer_name', 'amount_paise', 'taxable_paise', 'total_tax_paise', 'disbursement_paise', 'submission_state', 'submission_status', 'submission_date',
    'courier_date', 'lr_count', 'lr_numbers', 'po_reference', 'projected_at']),
};
/** Words for the catalogue rows whose own text talks about outstanding days or receipts; used only when the switch is off. */
export const WITHOUT_RECEIVABLES_TEXT: Record<string, { summary?: string; source_note?: string }> = {
  customer_billing: {
    summary: 'What each customer was billed in a period, with the credit notes against it and the list of invoice numbers behind the total. report_date is the first day of the month.',
    source_note: 'What each customer was billed in the month, with the credit notes against it and the invoice numbers behind the total. Cancelled invoices are excluded from every total, and credit notes are shown as their own column and netted into net billed.',
  },
  invoice_submission: {
    summary: 'Every invoice with its submission and courier dates and its status. report_date is the invoice date, falling back to the day it was drafted.',
    source_note: 'Every invoice with the date it was submitted to the customer and the date the hard copy was couriered. The status follows the recorded submission and courier acts, and the invoice itself (credited or cancelled).',
  },
};

const FILTER_LABEL: Record<string, string> = {
  customer: 'Customer', mode: 'Mode', status: 'Status', route: 'Route',
  vendor: 'Vendor', ageing_bucket: 'Ageing', po: 'PO number',
};
const MODES = ['air_d2d', 'air_a2a', 'air', 'road', 'rail', 'sea', 'multimodal'];
const MODE_LABEL: Record<string, string> = {
  air_d2d: 'Air · door to door', air_a2a: 'Air · airport to airport', air: 'Air',
  road: 'Road', rail: 'Rail', sea: 'Sea', multimodal: 'Multimodal',
};
const AGEING = ['0-30', '31-60', '61-90', '90+'];
const GROUP_LABEL: Record<string, string> = {
  lr: 'Per LR', customer: 'By customer', mode: 'By mode', route: 'By route',
  period: 'By month', status: 'By status',
};

function Pill({ text, tone }: { text: string; tone: string }) {
  return <span className={`pill ${tone}`}>{text}</span>;
}

export function ReportViewer({ meta }: { meta: ReportMeta }) {
  const [filters, setFilters] = useState<Filters>({});
  const [run, setRun] = useState<ReportRun | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [tries, setTries] = useState(0);
  const [showSource, setShowSource] = useState(false);
  const receivables = useReceivables();
  // Invoice Submission with the switch off: its status filter works on what each row SHOWS (a paid invoice reads as its recorded step), not
  // on the raw status the server filters by. Filtering PAID on the server would list exactly the paid invoices, which reveals receipts, and
  // filtering SUBMITTED there would miss rows shown as Submitted. So in this mode the status is never sent: every row is fetched and
  // the filter is applied here.
  const tracker = !receivables && meta.report_key === 'invoice_submission';
  const [shownFilter, setShownFilter] = useState('');

  // a new report starts unfiltered: carrying the last report's customer filter across would show a
  // different report than the one that was clicked
  useEffect(() => { setFilters({}); setShownFilter(''); setShowSource(false); }, [meta.report_key]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    const sent: Filters = { ...filters };
    if (tracker) delete sent.status;                    // never send a receivables-derived status to the server in this mode
    runReport(meta.report_key, sent, 1000)
      .then((r) => { if (!cancelled) { setRun(r); setError(null); } })
      .catch((e) => { if (!cancelled) setError(e instanceof ApiError ? e.message : String(e)); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [meta.report_key, filters, tries, tracker]);

  const set = (k: keyof Filters) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
    setFilters((f) => ({ ...f, [k]: e.target.value || undefined }));

  // With the switch off, Customer Billing and Invoice Submission show only the columns on their allow-list (OFF_MODE_ALLOW); every
  // other report is shown whole.
  const columns = useMemo(
    () => (run?.columns ?? []).filter((c) => !HIDDEN.has(c) && (receivables || !OFF_MODE_ALLOW[meta.report_key] || OFF_MODE_ALLOW[meta.report_key]!.has(c))),
    [run?.columns, receivables, meta.report_key],
  );
  const rows = useMemo(
    () => (run?.rows ?? []).filter((r) => !tracker || !shownFilter || shownStatus(String(r.submission_status), r as { submission_date?: string | null; courier_date?: string | null }) === shownFilter),
    [run?.rows, tracker, shownFilter],
  );
  const filteredHere = tracker && !!shownFilter;
  const rowCount = filteredHere ? rows.length : (run?.count ?? 0);
  // a filter applied here changes what the totals must add up, so they are added up here too (the server's totals are for every row)
  const totals = useMemo(() => {
    if (!run) return {} as Record<string, number>;
    if (!filteredHere) return run.totals;
    const t: Record<string, number> = {};
    for (const k of Object.keys(run.totals)) t[k] = rows.reduce((sum, r) => sum + Number(r[k] ?? 0), 0);
    return t;
  }, [run, rows, filteredHere]);
  const activeFilters = [...Object.entries(filters).filter(([, v]) => v), ...(filteredHere ? [['status', shownFilter] as [string, string]] : [])];

  return (
    <section className="viewer">
      <header className="viewer-head">
        <div>
          <div className="eyebrow mono">{meta.category} · {meta.grain}</div>
          <h2>{meta.title}</h2>
          <p className="summary" data-testid="report-summary">{summaryText((!receivables && WITHOUT_RECEIVABLES_TEXT[meta.report_key]?.summary) || meta.summary)}</p>
        </div>
        <div className="viewer-count">
          <div className="count-value num">{loading ? '·' : rowCount}</div>
          <div className="count-label">{rowCount === 1 ? 'row' : 'rows'}</div>
        </div>
      </header>

      <button className="source-toggle" onClick={() => setShowSource((s) => !s)} aria-expanded={showSource}>
        {showSource ? 'Hide' : 'Where this definition comes from'}
      </button>
      {showSource && <p className="source-note">{(!receivables && WITHOUT_RECEIVABLES_TEXT[meta.report_key]?.source_note) || meta.source_note}</p>}

      <div className="filterbar" role="group" aria-label="Filters">
        {meta.filters.includes('date_range') && (
          <>
            <label className="field">
              <span>From</span>
              <input type="date" value={filters.from ?? ''} onChange={set('from')} />
            </label>
            <label className="field">
              <span>To</span>
              <input type="date" value={filters.to ?? ''} onChange={set('to')} />
            </label>
          </>
        )}
        {meta.filters.includes('customer') && (
          <label className="field">
            <span>{FILTER_LABEL.customer}</span>
            <input type="text" placeholder="Code or name" value={filters.customer ?? ''} onChange={set('customer')} />
          </label>
        )}
        {meta.filters.includes('mode') && (
          <label className="field">
            <span>{FILTER_LABEL.mode}</span>
            <select value={filters.mode ?? ''} onChange={set('mode')}>
              <option value="">Any mode</option>
              {MODES.map((m) => <option key={m} value={m}>{MODE_LABEL[m] ?? m}</option>)}
            </select>
          </label>
        )}
        {meta.filters.includes('status') && !tracker && (
          <label className="field">
            <span>{FILTER_LABEL.status}</span>
            <input type="text" placeholder="Any status" value={filters.status ?? ''} onChange={set('status')} />
          </label>
        )}
        {tracker && (
          <label className="field">
            <span>{FILTER_LABEL.status}</span>
            <select value={shownFilter} onChange={(e) => setShownFilter(e.target.value)} data-testid="report-status-filter">
              <option value="">Any status</option>
              {['PENDING', 'SUBMITTED', 'COURIERED', 'CREDITED', 'CANCELLED'].map((st) => <option key={st} value={st}>{statusText(st)}</option>)}
            </select>
          </label>
        )}
        {meta.filters.includes('route') && (
          <label className="field">
            <span>{FILTER_LABEL.route}</span>
            <input type="text" placeholder="MAA-BLR or MAA" value={filters.route ?? ''} onChange={set('route')} />
          </label>
        )}
        {meta.filters.includes('vendor') && (
          <label className="field">
            <span>{FILTER_LABEL.vendor}</span>
            <input type="text" placeholder="Code or name" value={filters.vendor ?? ''} onChange={set('vendor')} />
          </label>
        )}
        {meta.filters.includes('ageing_bucket') && (
          <label className="field">
            <span>{FILTER_LABEL.ageing_bucket}</span>
            <select value={filters.ageing ?? ''} onChange={set('ageing')}>
              <option value="">Any age</option>
              {AGEING.map((a) => <option key={a} value={a}>{a} days</option>)}
            </select>
          </label>
        )}
        {meta.group_by_keys.length > 0 && (
          <label className="field">
            <span>Roll up</span>
            <select value={filters.group_by ?? ''} onChange={set('group_by')}>
              <option value="">Per LR</option>
              {meta.group_by_keys.filter((k) => k !== 'lr').map((k) =>
                <option key={k} value={k}>{GROUP_LABEL[k] ?? k}</option>)}
            </select>
          </label>
        )}
        {activeFilters.length > 0 && (
          <button className="clear" onClick={() => { setFilters({}); setShownFilter(''); }}>Clear filters</button>
        )}
      </div>

      {error && <LoadState what="this report" error={error} onRetry={() => setTries((t) => t + 1)} busy={loading} />}

      {!error && run && rowCount === 0 && (
        <div className="empty">
          <strong>No rows match.</strong>
          {activeFilters.length === 0
            ? <span> There is nothing in this report yet.</span>
            : <span> These filters produced nothing: {activeFilters.map(([k, v]) => `${FILTER_LABEL[k] ?? k} ${v}`).join(' · ')}.</span>}
        </div>
      )}

      {!error && run && rowCount > 0 && (
        <div className="tablewrap">
          <table className="report">
            <thead>
              <tr>{columns.map((c) => (
                <th key={c} data-col={c} className={alignOf(c)}>{headerOf(c)}</th>
              ))}</tr>
            </thead>
            <tbody>
              {rows.map((row, i) => (
                <tr key={i}>
                  {columns.map((c) => {
                    const raw = row[c];
                    const cls = [alignOf(c), isMono(c, run.report.mono_columns) || alignOf(c) === 'right' ? 'mono' : '']
                      .filter(Boolean).join(' ');
                    if (STATUS_COLUMNS.has(c) && typeof raw === 'string') {
                      // "Paid" is a conclusion drawn from receipts. A company that keeps receivables elsewhere shows the recorded
                      // submission act instead (the report row carries it as submission_state).
                      const shown = receivables ? raw : shownStatus(raw, { submission_date: row.submission_date as string | null, courier_date: row.courier_date as string | null });
                      return <td key={c} data-col={c}><Pill text={statusText(shown)} tone={statusTone(shown)} /></td>;
                    }
                    if (c === 'ageing_bucket' && typeof raw === 'string') {
                      return <td key={c}><Pill text={raw} tone={ageingTone(raw)} /></td>;
                    }
                    if (c === 'threshold_reached') {
                      return <td key={c}>{raw ? <Pill text="Over threshold" tone="warn" /> : <span className="muted">·</span>}</td>;
                    }
                    return <td key={c} data-col={c} className={cls}>{formatCell(c, raw)}</td>;
                  })}
                </tr>
              ))}
            </tbody>
            {Object.keys(totals).length > 0 && (
              <tfoot>
                <tr>
                  {columns.map((c, i) => (
                    <td key={c} data-col={c} className={`${alignOf(c)} ${alignOf(c) === 'right' ? 'mono' : ''}`}>
                      {c in totals ? formatCell(c, totals[c])
                        : i === 0 ? `Total · ${rowCount} ${rowCount === 1 ? 'row' : 'rows'}` : ''}
                    </td>
                  ))}
                </tr>
              </tfoot>
            )}
          </table>
        </div>
      )}

      {run && (
        <p className="footnote">
          Generated {istStamp(run.generated_at) ?? ''}
          {run.report.total_columns.length < run.report.measure_columns.length &&
            ' · the footer adds up only the columns that survive a sum'}
        </p>
      )}
    </section>
  );
}
