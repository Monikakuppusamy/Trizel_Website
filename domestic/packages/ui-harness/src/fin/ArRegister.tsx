/**
 * The AR register · the submission tracker docs/01 §15 describes, built the way ADR-015 §4 decided.
 *
 * The distinction this screen exists to hold: `submission_state` records ACTS an operator performed
 * — pending, submitted, couriered — and `submission_status` is COMPUTED from the receipts and the
 * credit notes by `public.provision_submission_status()`. So there are buttons for Submit, Courier
 * and Receipt, and there is deliberately NO control anywhere that sets PAID or CREDITED. Storing
 * PAID as a settable status is how a spreadsheet AR tracker becomes fiction: somebody marks an
 * invoice paid, and the ledger and the tracker part company quietly.
 *
 * Ageing is not computed here either. `ageing_bucket` arrives from `public.ar_ageing_bucket()`, the
 * single definition the exported report also reads, so the two cannot drift.
 */
import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  ApiError, listProvision, provisionSummary, listReceipts,
  markSubmitted, markCouriered, recordReceipt, reverseReceipt,
  type ProvisionRow, type ProvisionSummary, type ReceiptRow, type SubmissionStatus,
} from './api';
import { Alert, Pill, StatusPill, ageingTone, money, day, Refusal, submissionText } from './ui';
import { LoadState, useConfirm, useMe, useReceivables } from '../shell';
import { InvoiceSubmission } from './InvoiceSubmission';

const AGEING = ['0-30', '31-60', '61-90', '90+'] as const;
const STATUSES: SubmissionStatus[] = ['PENDING', 'SUBMITTED', 'COURIERED', 'PAID', 'CREDITED', 'CANCELLED'];

/**
 * Which register this tenant gets. A company that keeps receivables in its own system (Broekman: CargoWise One,
 * OQ-061) gets only the submission tracker; everyone else gets the full AR register. The receipts routes still exist
 * either way: this is a display decision, not a control.
 */
export function ArRegister(props: { reloadKey: number; onOpenInvoice: (id: string) => void }) {
  const receivables = useReceivables();
  return receivables ? <ReceivablesRegister {...props} /> : <InvoiceSubmission {...props} />;
}

function ReceivablesRegister({ reloadKey, onOpenInvoice }: { reloadKey: number; onOpenInvoice: (id: string) => void }) {
  const [rows, setRows] = useState<ProvisionRow[] | null>(null);
  const [summary, setSummary] = useState<ProvisionSummary | null>(null);
  const [status, setStatus] = useState('');
  const [ageing, setAgeing] = useState('');
  const [outstandingOnly, setOutstandingOnly] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // Receipts, reversals and the submit/courier acts need invoices.process or better (GET /auth/me
  // can.record_receipts). A seat without it can read the register but is not offered the acts. Unknown counts as yes.
  const { me } = useMe();
  const mayRecord = !me || me.can.record_receipts;

  const load = useCallback(async () => {
    const f = {
      ...(status ? { status } : {}),
      ...(ageing ? { ageing } : {}),
      ...(outstandingOnly ? { outstanding: 'true' } : {}),
    };
    try {
      const [list, sum] = await Promise.all([listProvision(f), provisionSummary(f)]);
      setRows(list.entries); setSummary(sum); setError(null);
    } catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }, [status, ageing, outstandingOnly]);

  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [load, reloadKey]);

  const overdue = (rows ?? []).filter((r) => (r.days_overdue ?? 0) > 0 && r.outstanding_paise > 0);

  return (
    <section>
      <h1>AR register</h1>
      <p className="lede">
        Every invoice on the register, what has been received against it, and how old the balance is. A draft or a
        scrapped invoice is listed too, marked as not issued, so the count here matches the invoice desk. Paid and
        Credited are conclusions drawn from the receipts and the credit notes: nothing on this screen
        sets them, because a tracker that can be told an invoice is paid will eventually disagree with
        the ledger, and it always loses that argument in front of a customer.
      </p>

      {error && rows !== null && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="ok">{notice}</Alert>}

      {summary && (
        <div className="cards">
          <div className="stat">
            <div className="stat-label">Outstanding</div>
            <div className="stat-value" data-testid="ar-outstanding">{money(summary.totals.outstanding_paise)}</div>
            <div className="stat-sub">{summary.totals.invoice_count} invoice{summary.totals.invoice_count === 1 ? '' : 's'} with a balance</div>
          </div>
          {AGEING.map((b) => {
            const row = summary.ageing.find((a) => a.ageing_bucket === b);
            return (
              <div key={b} className={`stat ${b === '90+' && (row?.outstanding_paise ?? 0) > 0 ? 'overdue' : ''}`}>
                <div className="stat-label">{b} days</div>
                <div className="stat-value">{money(row?.outstanding_paise ?? 0)}</div>
                <div className="stat-sub">{row?.invoice_count ?? 0} invoice{(row?.invoice_count ?? 0) === 1 ? '' : 's'}</div>
              </div>
            );
          })}
          {overdue.length > 0 && (
            <div className="stat overdue">
              <div className="stat-label">Past due date</div>
              <div className="stat-value">{overdue.length}</div>
              <div className="stat-sub">oldest {Math.max(...overdue.map((r) => r.days_overdue ?? 0))} days</div>
            </div>
          )}
        </div>
      )}

      <div className="filters">
        <label>
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value)} data-testid="ar-status-filter">
            <option value="">Every status</option>
            {STATUSES.map((s) => <option key={s} value={s}>{submissionText(s)}</option>)}
          </select>
        </label>
        <label>
          <span>Ageing</span>
          <select value={ageing} onChange={(e) => setAgeing(e.target.value)} data-testid="ar-ageing-filter">
            <option value="">Every bucket</option>
            {AGEING.map((a) => <option key={a} value={a}>{a} days</option>)}
          </select>
        </label>
        <label style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <input type="checkbox" checked={outstandingOnly} onChange={(e) => setOutstandingOnly(e.target.checked)} data-testid="ar-outstanding-filter" />
          <span>Only what is still owed</span>
        </label>
      </div>

      <div className="table-wrap">
        <table className="grid" data-testid="ar-table">
          <thead>
            <tr>
              <th>Invoice</th><th>Due</th><th>Customer</th>
              <th className="num">Invoiced · received · credited</th>
              <th className="num">Outstanding</th><th>Ageing</th><th>Status</th><th className="sticky-end" />
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((r) => {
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
                  <td className="mono nowrap">
                    {day(r.due_date)}
                    {(r.days_overdue ?? 0) > 0 && r.outstanding_paise > 0 && (
                      <div style={{ fontSize: '0.7rem' }}><Pill tone="error">{r.days_overdue} d late</Pill></div>
                    )}
                  </td>
                  <td>
                    {r.customer_name}
                    <div className="cell-sub mono">{r.customer_code} · {r.lr_count} LR{r.lr_count === 1 ? '' : 's'}</div>
                  </td>
                  <td className="num nowrap">
                    <div className="cell-stack">
                      <div>{money(r.grand_total_paise)}</div>
                      <div className="cell-sub">{r.paid_paise ? `${money(r.paid_paise)} received` : 'nothing received'}{r.credited_paise ? ` · ${money(r.credited_paise)} credited` : ''}</div>
                    </div>
                  </td>
                  <td className="num nowrap"><strong>{money(r.outstanding_paise)}</strong></td>
                  <td className="nowrap">{r.outstanding_paise > 0 && r.ageing_bucket
                    ? <Pill tone={ageingTone(r.ageing_bucket)}>{r.ageing_bucket}</Pill> : '·'}</td>
                  <td className="nowrap"><StatusPill status={r.submission_status} /></td>
                  <td className="sticky-end nowrap">
                    {issued && mayRecord && (
                      <button className="ghost" onClick={() => setOpen(open === r.customer_invoice_id ? null : r.customer_invoice_id)}
                              data-testid="ar-actions-toggle">
                        {open === r.customer_invoice_id ? 'Close' : 'Record…'}
                      </button>
                    )}
                  </td>
                </tr>
                {open === r.customer_invoice_id && (
                  <tr>
                    <td colSpan={8} style={{ background: 'var(--bg-subtle)' }}>
                      <div className="cell-sub" style={{ padding: '8px 4px 0' }}>
                        {r.lr_numbers.length > 0 && <>LRs <span className="mono">{r.lr_numbers.join(', ')}</span></>}
                        {r.po_reference && <> · PO <span className="mono">{r.po_reference}</span>{r.po_remaining_paise != null && <> ({money(r.po_remaining_paise)} left)</>}</>}
                      </div>
                      <RowActions row={r} onDone={(msg) => { setNotice(msg); setOpen(null); load(); }}
                                  onError={(m) => setError(m)} />
                    </td>
                  </tr>
                )}
              </Fragment>
              );
            })}
          </tbody>
          {rows && rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={3}>{rows.length} listed · {rows.filter((r) => r.outstanding_paise > 0).length} with a balance</td>
                <td className="num nowrap">
                  <div className="cell-stack">
                    <div>{money(rows.reduce((s, r) => s + r.grand_total_paise, 0))}</div>
                    <div className="cell-sub">{money(rows.reduce((s, r) => s + r.paid_paise, 0))} received · {money(rows.reduce((s, r) => s + r.credited_paise, 0))} credited</div>
                  </div>
                </td>
                <td className="num nowrap">{money(rows.reduce((s, r) => s + r.outstanding_paise, 0))}</td>
                <td colSpan={3} />
              </tr>
            </tfoot>
          )}
        </table>
        {rows && rows.length === 0 && <div className="empty">No invoice matches this filter.</div>}
        {!rows && <LoadState what="the register" error={error} onRetry={() => { setError(null); load(); }} />}
      </div>

      <Refusal>
        There is no control here that marks an invoice <strong>Paid</strong> or <strong>Credited</strong>.
        Both are computed by <code>public.provision_submission_status()</code> from the receipts and the
        credit notes, and there is no <code>setStatus</code> in the service or in the schema. Record the
        receipt and the status follows; a bounced cheque is a <em>reversal</em> row, never an edited one.
      </Refusal>
    </section>
  );
}

/**
 * The three acts, and the receipts already recorded.
 *
 * Submission is ordered — an invoice cannot be couriered before it is submitted — and the server
 * refuses out-of-order with `SubmissionOutOfOrderError`. This screen shows the acts already done
 * rather than pre-empting that refusal with a disabled button: the reason belongs to the server, and
 * a screen that guesses at it is a second rule to keep in step.
 */
export function RowActions({ row, onDone, onError, receivables = true }: {
  row: ProvisionRow; onDone: (msg: string) => void; onError: (m: string) => void;
  /** false for a tenant that keeps receivables elsewhere: only the submission and courier acts are offered. */
  receivables?: boolean;
}) {
  const [subRef, setSubRef] = useState('');
  const [courierVendor, setCourierVendor] = useState('');
  const [courierRef, setCourierRef] = useState('');
  const [receipts, setReceipts] = useState<ReceiptRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('neft');
  const [reference, setReference] = useState('');
  const [kind, setKind] = useState<'receipt' | 'reversal'>('receipt');
  const { ask, dialog } = useConfirm();

  useEffect(() => {
    if (!receivables) return;
    listReceipts(row.customer_invoice_id).then(setReceipts).catch(() => setReceipts([]));
  }, [row.customer_invoice_id, receivables]);

  const run = async (what: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try { await fn(); onDone(`${what} recorded against ${row.invoice_number}.`); }
    catch (e) { onError(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  };

  /** The date is not entered here, so the server stamps today; the reference (and the courier and docket) are optional. Say so before it does. */
  async function markAct(act: 'submitted' | 'couriered') {
    const ref = (act === 'submitted' ? subRef : courierRef).trim();
    const vendor = courierVendor.trim();
    const yes = await ask({
      title: act === 'submitted' ? 'Mark this invoice as submitted?' : 'Mark this invoice as couriered?',
      body: (
        <p>
          This records that invoice <strong className="mono">{row.invoice_number}</strong> {act === 'submitted' ? 'was handed to the customer' : 'was sent to the customer by courier'},
          dated today{ref ? <>, reference <strong className="mono">{ref}</strong></> : ', with no reference'}
          {act === 'couriered' && vendor ? <>, by <strong>{vendor}</strong></> : null}. There is no control on this screen to take it back.
        </p>
      ),
      facts: [
        { label: 'Invoice', value: <span className="mono">{row.invoice_number}</span> },
        { label: 'Customer', value: row.customer_name },
        { label: 'Invoice total', value: <span className="mono">{money(row.grand_total_paise)}</span> },
      ],
      confirmLabel: act === 'submitted' ? 'Mark submitted' : 'Mark couriered',
      irreversible: true,
    });
    if (!yes) return;
    if (act === 'submitted') await run('Submission', () => markSubmitted(row.customer_invoice_id, ref ? { reference: ref } : {}));
    else await run('Courier', () => markCouriered(row.customer_invoice_id, { ...(ref ? { reference: ref } : {}), ...(vendor ? { vendor } : {}) }));
  }

  async function onMoney(e: React.FormEvent) {
    e.preventDefault();
    // Rupees on screen, integer paise on the wire. The single multiplication happens here, at the
    // edge, and is rounded rather than truncated so 1234.565 does not silently become 1234.56.
    const paise = Math.round(Number(amount) * 100);
    if (!Number.isFinite(paise) || paise <= 0) { onError('Enter an amount in rupees.'); return; }
    const body = { amount_paise: paise, method, ...(reference ? { reference } : {}) };
    const isReceipt = kind === 'receipt';
    const after = isReceipt ? row.outstanding_paise - paise : row.outstanding_paise + paise;
    const yes = await ask({
      title: isReceipt ? 'Record this receipt?' : 'Record this reversal?',
      body: isReceipt ? (
        <p>
          This adds a receipt row to the ledger for invoice <strong className="mono">{row.invoice_number}</strong>. The ledger only ever adds rows:
          if the amount is wrong, the way back is a reversal row, and both stay on the record.
        </p>
      ) : (
        <p>
          This records a bounced or returned payment against invoice <strong className="mono">{row.invoice_number}</strong> as an opposing row.
          The original receipt stays on the record, and the outstanding balance goes up by this amount.
        </p>
      ),
      facts: [
        { label: 'Invoice', value: <span className="mono">{row.invoice_number}</span> },
        { label: 'Customer', value: row.customer_name },
        { label: isReceipt ? 'Amount received' : 'Amount reversed', value: <strong className="mono">{money(paise)}</strong> },
        { label: 'Method', value: method.toUpperCase() },
        { label: 'Reference', value: reference ? <span className="mono">{reference}</span> : 'None entered' },
        { label: 'Outstanding now', value: <span className="mono">{money(row.outstanding_paise)}</span> },
        { label: 'Outstanding after', value: <span className="mono">{money(after)}</span> },
      ],
      confirmLabel: isReceipt ? `Record ${money(paise)} received` : `Record ${money(paise)} reversed`,
      tone: isReceipt ? 'primary' : 'danger',
      // no "cannot be undone" line: the body already says how it is answered, with a row that stays beside it
    });
    if (!yes) return;
    await run(kind === 'receipt' ? 'Receipt' : 'Reversal',
      () => (kind === 'receipt' ? recordReceipt(row.customer_invoice_id, body) : reverseReceipt(row.customer_invoice_id, body)));
  }

  return (
    <div style={{ padding: '12px 4px' }}>
      <div className="form-row" style={{ marginBottom: 12 }}>
        <div>
          <div className="stat-label">Submission</div>
          <div style={{ display: 'flex', gap: 14, marginTop: 6, alignItems: 'flex-end', flexWrap: 'wrap' }}>
            {row.submission_date
              ? <Pill tone="ok" title={row.submission_reference ?? undefined}>Submitted {day(row.submission_date)}{row.submission_reference ? ` · ${row.submission_reference}` : ''}</Pill>
              : (
                <span className="inline-controls">
                  <label className="field"><span>Reference (optional)</span>
                    <input className="mono" value={subRef} onChange={(e) => setSubRef(e.target.value)} placeholder="Acknowledgement or receipt no." data-testid="ar-submit-reference" />
                  </label>
                  <button className="ghost" disabled={busy} data-testid="ar-submit" onClick={() => markAct('submitted')}>Mark submitted</button>
                </span>
              )}
            {row.courier_date
              ? <Pill tone="ok" title={row.courier_reference ?? undefined}>Couriered {day(row.courier_date)}{row.courier_vendor ? ` · ${row.courier_vendor}` : ''}{row.courier_reference ? ` · ${row.courier_reference}` : ''}</Pill>
              : (
                <span className="inline-controls">
                  <label className="field"><span>Courier (optional)</span>
                    <input value={courierVendor} onChange={(e) => setCourierVendor(e.target.value)} placeholder="Courier company" data-testid="ar-courier-vendor" />
                  </label>
                  <label className="field"><span>Docket no. (optional)</span>
                    <input className="mono" value={courierRef} onChange={(e) => setCourierRef(e.target.value)} placeholder="Docket or AWB" data-testid="ar-courier-reference" />
                  </label>
                  <button className="ghost" disabled={busy} data-testid="ar-courier" onClick={() => markAct('couriered')}>Mark couriered</button>
                </span>
              )}
          </div>
        </div>
      </div>

      {receivables && (<>
      <form className="form-row" onSubmit={onMoney} data-testid="ar-receipt-form">
        <label className="field">
          <span>Record</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as 'receipt' | 'reversal')} data-testid="ar-receipt-kind">
            <option value="receipt">A receipt</option>
            <option value="reversal">A reversal · bounced</option>
          </select>
        </label>
        <label className="field">
          <span>Amount (₹)</span>
          <input className="num" value={amount} onChange={(e) => setAmount(e.target.value)}
                 inputMode="decimal" placeholder="0.00" data-testid="ar-receipt-amount" />
        </label>
        <label className="field">
          <span>Method</span>
          <select value={method} onChange={(e) => setMethod(e.target.value)} data-testid="ar-receipt-method">
            {['neft', 'rtgs', 'imps', 'upi', 'cheque', 'cash', 'adjustment'].map((mth) => <option key={mth} value={mth}>{mth.toUpperCase()}</option>)}
          </select>
        </label>
        <label className="field">
          <span>Reference</span>
          <input className="mono" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UTR / cheque no." data-testid="ar-receipt-reference" />
        </label>
        <button className="primary" type="submit" disabled={busy} data-testid="ar-receipt-submit">
          {busy ? 'Recording…' : kind === 'receipt' ? 'Record receipt' : 'Record reversal'}
        </button>
        <div className="muted" style={{ fontSize: '0.76rem', alignSelf: 'center' }}>
          {money(row.outstanding_paise)} outstanding
        </div>
      </form>

      {receipts && receipts.length > 0 && (
        <table className="grid" style={{ marginTop: 12, background: 'var(--white)' }} data-testid="ar-receipts">
          <thead><tr><th>Date</th><th>Kind</th><th>Method</th><th>Reference</th><th className="num">Amount</th><th>Remarks</th></tr></thead>
          <tbody>
            {receipts.map((rc) => (
              <tr key={rc.id}>
                <td className="mono">{day(rc.receipt_date)}</td>
                <td>{rc.direction === 'reversal' ? <Pill tone="error">Reversal</Pill> : <Pill tone="ok">Receipt</Pill>}</td>
                <td className="mono" style={{ fontSize: '0.74rem' }}>{rc.method.toUpperCase()}</td>
                <td className="mono" style={{ fontSize: '0.74rem' }}>{rc.reference ?? '·'}</td>
                <td className="num">{rc.direction === 'reversal' ? `− ${money(rc.amount_paise)}` : money(rc.amount_paise)}</td>
                <td className="muted" style={{ fontSize: '0.78rem' }}>{rc.remarks ?? '·'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {receipts && receipts.length === 0 && (
        <p className="field-note">Nothing received against this invoice yet.</p>
      )}
      </>)}
      {dialog}
    </div>
  );
}
