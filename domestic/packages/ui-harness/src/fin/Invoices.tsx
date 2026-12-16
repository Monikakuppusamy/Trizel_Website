/**
 * The invoice desk · every customer invoice, and the two ways one is raised.
 *
 * `raise` and `issue` are two acts, deliberately: a draft is Broekman's working paper and carries no
 * number, and issuing is what consumes an invoice number, draws down the blanket PO and makes the
 * document a statutory record. A single "create and send" button would collapse a decision an
 * operator is entitled to make into a side effect.
 */
import { useEffect, useState } from 'react';
import {
  ApiError, listInvoices, raiseIndividual, raiseConsolidated, billableLrs, billingCustomers,
  type BillableLr, type CustomerOption, type InvoiceRow, type InvoiceStatus,
} from './api';
import { Alert, Pill, invoiceTone, money, day, Refusal } from './ui';
import { LoadState, useMe } from '../shell';

const STATUSES: Array<{ value: '' | InvoiceStatus; label: string }> = [
  { value: '', label: 'Every status' },
  { value: 'draft', label: 'Draft' },
  { value: 'issued', label: 'Issued' },
  { value: 'cancelled', label: 'Cancelled' },
];

export function Invoices({ onOpen, reloadKey }: { onOpen: (id: string) => void; reloadKey: number }) {
  const [rows, setRows] = useState<InvoiceRow[] | null>(null);
  const [status, setStatus] = useState<'' | InvoiceStatus>('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [showRaise, setShowRaise] = useState(false);
  /** Raising a draft needs invoices.create; a seat without it is not offered the form (GET /auth/me). Unknown counts as yes. */
  const { me } = useMe();
  const mayRaise = !me || me.can.invoice_write;

  async function load() {
    try { setRows(await listInvoices(status ? { status } : {})); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [status, reloadKey]);

  const drafts = (rows ?? []).filter((r) => r.status === 'draft').length;

  return (
    <section>
      <h1>Invoices</h1>
      <p className="lede">
        Every customer invoice on this account. A draft carries no number and binds nothing; issuing
        it takes the next number in the account's series for the financial year, draws down the
        blanket PO if the customer has one, and moves its LRs to <span className="mono">invoiced</span>.
      </p>

      {error && rows !== null && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="ok">{notice}</Alert>}

      <div className="filters">
        <label>
          <span>Status</span>
          <select value={status} onChange={(e) => setStatus(e.target.value as '' | InvoiceStatus)} data-testid="invoice-status-filter">
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </label>
        {mayRaise ? (
          <button className="primary" onClick={() => setShowRaise((v) => !v)} data-testid="raise-invoice-toggle">
            {showRaise ? 'Close' : 'Raise an invoice'}
          </button>
        ) : (
          <span className="muted" style={{ fontSize: '0.8rem' }} data-testid="raise-not-allowed">Your role cannot raise invoices.</span>
        )}
        {drafts > 0 && (
          <span className="muted" style={{ marginLeft: 'auto', fontSize: '0.8rem' }}>
            <span className="mono">{drafts}</span> draft{drafts === 1 ? '' : 's'} waiting to be issued
          </span>
        )}
      </div>

      {showRaise && mayRaise && (
        <RaiseInvoice
          onRaised={(inv) => {
            setShowRaise(false);
            setNotice(`Draft raised for ${inv.customer_name}. It has no number until it is issued.`);
            load();
            onOpen(inv.id);
          }}
        />
      )}

      <div className="table-wrap">
        <table className="grid" data-testid="invoice-table">
          <thead>
            <tr>
              <th>Number</th><th>Date</th><th>Customer</th><th>Kind</th>
              <th className="num">LRs</th><th>GST</th><th>PO</th>
              <th className="num">Taxable</th><th className="num">Tax</th><th className="num">Total</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id} data-testid="invoice-row">
                <td className="nowrap">
                  <button className="link mono" onClick={() => onOpen(r.id)} data-testid="open-invoice">
                    {r.invoice_number ?? '— draft —'}
                  </button>
                </td>
                <td className="mono nowrap">{day(r.invoice_date)}</td>
                <td>{r.customer_name}<div className="muted mono" style={{ fontSize: '0.72rem' }}>{r.customer_code}</div></td>
                <td>{r.kind === 'consolidated' ? 'Consolidated' : 'Individual'}</td>
                <td className="num">{r.lr_count}</td>
                {/* The tax split is a fact about the route, not a preference: IGST across states,
                    CGST+SGST within one. Shown because an operator checks it against the paper. */}
                <td><Pill tone="info" title={`${r.origin_state ?? '?'} → ${r.destination_state ?? '?'} · place of supply ${r.place_of_supply ?? '?'}`}>
                  {r.gst_type === 'igst' ? 'IGST' : 'CGST+SGST'}
                </Pill></td>
                <td className="mono nowrap" style={{ fontSize: '0.74rem' }}>{r.po_reference ?? '·'}</td>
                <td className="num">{money(r.taxable_paise)}</td>
                <td className="num">{money(r.total_tax_paise)}</td>
                <td className="num">{money(r.grand_total_paise)}</td>
                <td><Pill tone={invoiceTone(r.status)}>{r.status === 'draft' ? 'Draft' : r.status === 'issued' ? 'Issued' : 'Cancelled'}</Pill></td>
              </tr>
            ))}
          </tbody>
          {rows && rows.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={7}>{rows.length} invoice{rows.length === 1 ? '' : 's'}</td>
                <td className="num">{money(rows.reduce((s, r) => s + r.taxable_paise, 0))}</td>
                <td className="num">{money(rows.reduce((s, r) => s + r.total_tax_paise, 0))}</td>
                <td className="num">{money(rows.reduce((s, r) => s + r.grand_total_paise, 0))}</td>
                <td />
              </tr>
            </tfoot>
          )}
        </table>
        {rows && rows.length === 0 && <div className="empty">No invoice matches this filter.</div>}
        {!rows && <LoadState what="the invoices" error={error} onRetry={() => { setError(null); load(); }} />}
      </div>
    </section>
  );
}

/**
 * Raising a draft. Two kinds, because the client bills two ways: one invoice for one LR, or one
 * invoice for every eligible LR of one customer over a period.
 *
 * The consolidated form asks for the route states only as an OPTIONAL narrowing. It does not offer
 * to set the GST treatment: `determineGst()` decides that from the route, and a screen that let an
 * operator pick IGST would be offering to bill tax to the wrong government.
 */
function RaiseInvoice({ onRaised }: { onRaised: (inv: InvoiceRow) => void }) {
  const [kind, setKind] = useState<'individual' | 'consolidated'>('individual');
  const [lr, setLr] = useState<BillableLr | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [customers, setCustomers] = useState<CustomerOption[] | null>(null);
  const [customersError, setCustomersError] = useState<string | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Only the consolidated form needs the customer list, so it is read when that kind is first chosen.
  useEffect(() => {
    if (kind !== 'consolidated' || customers) return;
    billingCustomers().then(setCustomers).catch((e) => setCustomersError(e instanceof ApiError ? e.message : String(e)));
  }, [kind, customers]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const inv = kind === 'individual'
        ? await raiseIndividual(lr!.id)
        : await raiseConsolidated({ customer_id: customerId, period_start: from, period_end: to });
      onRaised(inv);
    } catch (err) {
      // The server's own sentence. Every one of these is a rule with a reason —
      // LrAlreadyInvoicedError, BillingHeldError, NoEligibleLrsError, MixedRouteError — and
      // rephrasing them here would put a second vocabulary in front of the same rule.
      setError(err instanceof ApiError ? err.message : String(err));
    } finally { setBusy(false); }
  }

  return (
    <form className="panel" onSubmit={submit} data-testid="raise-invoice-form">
      <h2>Raise an invoice</h2>
      {error && <Alert kind="error">{error}</Alert>}

      <div className="form-row" style={{ alignItems: 'flex-start' }}>
        <label className="field">
          <span>Kind</span>
          <select value={kind} onChange={(e) => setKind(e.target.value as 'individual' | 'consolidated')} data-testid="raise-kind">
            <option value="individual">Individual · one LR</option>
            <option value="consolidated">Consolidated · one customer, one period</option>
          </select>
        </label>

        {kind === 'individual' ? (
          <LrPicker value={lr} onPick={setLr} />
        ) : (
          <>
            <label className="field" style={{ flex: 1, minWidth: 260 }}>
              <span>Customer</span>
              <select value={customerId} onChange={(e) => setCustomerId(e.target.value)} required data-testid="raise-customer"
                disabled={!customers}>
                <option value="">{customers ? 'Choose a customer' : customersError ? 'Could not load customers' : 'Loading customers…'}</option>
                {(customers ?? []).map((c) => <option key={c.id} value={c.id}>{c.customer_name} ({c.customer_code})</option>)}
              </select>
              {customersError && <span className="field-note" style={{ color: 'var(--error)' }}>{customersError}</span>}
            </label>
            <label className="field">
              <span>Period from</span>
              <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required data-testid="raise-from" />
            </label>
            <label className="field">
              <span>Period to</span>
              <input type="date" value={to} onChange={(e) => setTo(e.target.value)} required data-testid="raise-to" />
            </label>
          </>
        )}

        <button className="primary" type="submit" disabled={busy || (kind === 'individual' ? !lr : !customerId)} data-testid="raise-submit"
          style={{ alignSelf: 'flex-end' }}>
          {busy ? 'Raising…' : 'Raise draft'}
        </button>
      </div>

      <Refusal>
        The GST treatment is not offered here. <code>determineGst()</code> settles it from the route:
        IGST across states, CGST+SGST within one. An operator who could override it could bill
        tax to the wrong government. Eligibility is the server's too: an LR that is already invoiced,
        or whose customer is on billing hold, is refused with the reason.
      </Refusal>
    </form>
  );
}

/**
 * Pick the LR to bill by what a person knows (its number, the customer, the consignee), from the LRs the
 * server says could be billed right now. The id it needs is carried in the chosen row; nobody types one.
 */
function LrPicker({ value, onPick }: { value: BillableLr | null; onPick: (l: BillableLr | null) => void }) {
  const [text, setText] = useState('');
  const [result, setResult] = useState<{ lrs: BillableLr[]; withheld: number; more: boolean; scan_truncated: boolean; limit: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  // search as the person types, after a short pause so each keystroke is not a request
  useEffect(() => {
    let stale = false;
    const t = setTimeout(() => {
      billableLrs(text)
        .then((r) => { if (!stale) { setResult(r); setError(null); } })
        .catch((e) => { if (!stale) setError(e instanceof ApiError ? e.message : String(e)); });
    }, text ? 250 : 0);
    return () => { stale = true; clearTimeout(t); };
  }, [text, tries]);

  if (value) {
    return (
      <div className="field" style={{ flex: 1, minWidth: 280 }} data-testid="raise-lr-chosen">
        <span>LR to bill</span>
        <div className="picked">
          <div>
            <div className="mono">{value.lr_number}</div>
            <div className="cell-sub">{value.customer_name} · {value.origin_state} to {value.destination_state}</div>
          </div>
          <button type="button" className="ghost" onClick={() => onPick(null)} data-testid="raise-lr-change">Change</button>
        </div>
      </div>
    );
  }

  return (
    <div className="field" style={{ flex: 1, minWidth: 320 }}>
      <span>LR to bill</span>
      <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Search by LR number, customer or consignee"
        autoComplete="off" data-testid="raise-lr-search" />
      {error && <LoadState what="the LRs" error={error} onRetry={() => { setError(null); setTries((n) => n + 1); }} />}
      {!error && !result && <span className="field-note">Loading the LRs that can be billed…</span>}
      {!error && result && result.lrs.length === 0 && (
        <span className="field-note" data-testid="raise-lr-none">
          {text ? 'No billable LR matches that.' : 'No LR is ready to bill right now.'}
        </span>
      )}
      {!error && result && result.lrs.length > 0 && (
        <ul className="picker" role="listbox" aria-label="LRs that can be billed" data-testid="raise-lr-list">
          {result.lrs.map((l) => (
            <li key={l.id}>
              <button type="button" role="option" aria-selected={false} onClick={() => onPick(l)} data-testid="raise-lr-option">
                <span className="mono">{l.lr_number}</span>
                <span className="cell-sub">{l.customer_name} · {l.origin_state} to {l.destination_state}{l.delivered_on ? ` · delivered ${day(String(l.delivered_on).slice(0, 10))}` : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {!error && result && (result.more || result.scan_truncated) && (
        <span className="field-note" data-testid="raise-lr-more">Showing the first {result.limit}; there are more. Type more of the LR number or the customer to narrow the list.</span>
      )}
      {!error && result && result.withheld > 0 && (
        <span className="field-note">{result.withheld} delivered LR{result.withheld === 1 ? ' was' : 's were'} skipped while building this list because {result.withheld === 1 ? 'it cannot' : 'they cannot'} be billed yet, for example because the charge lines are incomplete.</span>
      )}
    </div>
  );
}
