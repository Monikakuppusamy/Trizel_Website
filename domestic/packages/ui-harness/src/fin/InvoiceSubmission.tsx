/**
 * Invoice submission · the register for a company that keeps its receivables elsewhere.
 *
 * Broekman keeps receivables in CargoWise One (open question OQ-061, decided: no receipts or ageing in Trizel), and
 * their Finance GM treats Trizel as an operational module. So for that tenant the AR register becomes this: every
 * invoice, when it was handed to the customer, when the hard copy was couriered, with the reference, the courier and
 * the docket. Nothing on it is money owed: no received, no credited, no outstanding, no ageing, no summary tiles, no
 * receipt entry. The invoice total is shown because it identifies the invoice, not because anything is chased.
 *
 * This is a DISPLAY decision taken for a client. The receipts routes still exist on the server and the tenant switch
 * (`finance.receivables_in_trizel`, read through GET /auth/me `features.receivables`) can be turned back on; it is not
 * a security control. The submission and courier acts are the same acts, on the same routes, as in the full register.
 */
import { Fragment, useCallback, useEffect, useState } from 'react';
import { ApiError, listProvision, type ProvisionRow, type SubmissionStatus } from './api';
import { Alert, StatusPill, money, day, submissionText } from './ui';
import { LoadState, shownStatus, useMe } from '../shell';
import { RowActions } from './ArRegister';

/**
 * The filter offers exactly the statuses a row can SHOW. "Paid" is a conclusion drawn from receipts, which this tenant does not
 * keep here, so a row that is Paid underneath is shown as its recorded step (shownStatus) and is found under THAT filter.
 */
const STATUSES: SubmissionStatus[] = ['PENDING', 'SUBMITTED', 'COURIERED', 'CREDITED', 'CANCELLED'];

export function InvoiceSubmission({ reloadKey, onOpenInvoice }: { reloadKey: number; onOpenInvoice: (id: string) => void }) {
  const [rows, setRows] = useState<ProvisionRow[] | null>(null);
  const [status, setStatus] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const { me } = useMe();
  const mayRecord = !me || me.can.record_receipts;   // the same permission as the submit and courier acts in the full register

  // Every invoice is fetched and the filter is applied to what each row SHOWS: the server filters on the computed status
  // (which would still say PAID), so filtering there would lose a paid invoice shown as Submitted under every choice.
  const load = useCallback(async () => {
    try { setRows((await listProvision({})).entries); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }, []);
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [load, reloadKey]);

  const statusOf = (r: ProvisionRow) => shownStatus(r.submission_status, r) as SubmissionStatus;
  const visible = rows === null ? null : rows.filter((r) => !status || statusOf(r) === status);

  return (
    <section>
      <h1 data-testid="submission-title">Invoice submission</h1>
      <p className="lede">
        Every invoice, when it was submitted to the customer and when the hard copy was couriered, with the reference,
        the courier and the docket number. Receipts, balances and ageing for this company are kept in its accounting
        system, not in Trizel, so they are not shown here.
      </p>

      {error && rows !== null && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="ok">{notice}</Alert>}

      <div className="filters">
        <label>
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="ar-status-filter">
            <option value="">Every status</option>
            {STATUSES.map((s) => <option key={s} value={s}>{submissionText(s)}</option>)}
          </select>
        </label>
      </div>

      <div className="table-wrap">
        <table className="grid" data-testid="ar-table">
          <thead>
            <tr>
              <th>Invoice</th><th>Customer</th><th className="num">Invoice total</th>
              <th>Submitted</th><th>Couriered</th><th>Status</th><th className="sticky-end" />
            </tr>
          </thead>
          <tbody>
            {(visible ?? []).map((r) => {
              const issued = !!r.invoice_number;
              return (
                <Fragment key={r.customer_invoice_id}>
                  <tr data-testid="ar-row">
                    <td className="nowrap">
                      {issued
                        ? <button className="link mono" onClick={() => onOpenInvoice(r.customer_invoice_id)}>{r.invoice_number}</button>
                        : <button className="link" onClick={() => onOpenInvoice(r.customer_invoice_id)} title="This invoice was never issued">Not issued</button>}
                      <div className="cell-sub mono">{day(r.invoice_date)}</div>
                    </td>
                    <td>{r.customer_name}<div className="cell-sub mono">{r.customer_code} · {r.lr_count} LR{r.lr_count === 1 ? '' : 's'}</div></td>
                    <td className="num nowrap">{money(r.grand_total_paise)}</td>
                    <td className="nowrap">
                      {r.submission_date
                        ? <>{day(r.submission_date)}{r.submission_reference && <div className="cell-sub mono">{r.submission_reference}</div>}</>
                        : <span className="muted">Not yet</span>}
                    </td>
                    <td className="nowrap">
                      {r.courier_date
                        ? <>{day(r.courier_date)}
                            {r.courier_vendor && <div className="cell-sub">{r.courier_vendor}</div>}
                            {r.courier_reference && <div className="cell-sub mono">{r.courier_reference}</div>}</>
                        : <span className="muted">Not yet</span>}
                    </td>
                    <td className="nowrap">
                      {/* "Paid" is drawn from receipts, which this tenant does not keep here: show the recorded step instead. */}
                      <StatusPill status={statusOf(r)} />
                    </td>
                    <td className="sticky-end nowrap">
                      {issued && mayRecord && (
                        <button className="ghost" onClick={() => setOpen(open === r.customer_invoice_id ? null : r.customer_invoice_id)}
                                data-testid="ar-actions-toggle">
                          {open === r.customer_invoice_id ? 'Close' : 'Update…'}
                        </button>
                      )}
                    </td>
                  </tr>
                  {open === r.customer_invoice_id && (
                    <tr>
                      <td colSpan={7} style={{ background: 'var(--bg-subtle)' }}>
                        <RowActions row={r} receivables={false}
                                    onDone={(msg) => { setNotice(msg); setOpen(null); load(); }}
                                    onError={(m) => setError(m)} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              );
            })}
          </tbody>
          {visible && visible.length > 0 && (
            <tfoot><tr><td colSpan={7}>{visible.length} invoice{visible.length === 1 ? '' : 's'}</td></tr></tfoot>
          )}
        </table>
        {visible && visible.length === 0 && <div className="empty">No invoice matches this filter.</div>}
        {!rows && <LoadState what="the invoices" error={error} onRetry={() => { setError(null); load(); }} />}
      </div>
    </section>
  );
}
