/**
 * The customer's own finance view · P4, ADR-015 §5.
 *
 * `GET /portal/finance` has returned correctly since wave 5 and no component called it. This is that
 * component. It shows a customer what it has been invoiced, what it has paid, what is still open and
 * how much of its blanket PO is left — the arithmetic it currently does by hand against a
 * spreadsheet, which is the thing docs/01 §15 says this platform replaces, seen from the other side.
 *
 * Why sell-side money is allowed on a customer surface at all, in one line: every paise here is a
 * number the carrier has already printed and sent to this customer on a tax invoice. The customer
 * holds the paper. There is no disclosure — only arithmetic.
 *
 * What is NOT here, and cannot be: cost, buy rate, vendor, margin, gross profit. Those columns do
 * not exist in `portal_invoices`, `portal_credit_notes` or `portal_spend_authorisations`, so this
 * screen could not render them if it tried. Revenue minus cost is still not derivable.
 *
 * The tone is the portal's, not the operator's: plain words, no jargon, and no ageing pill shouting
 * at a customer about its own debt. The carrier's AR register is where chasing happens.
 */
import { useEffect, useState } from 'react';
import { getFinance, type PortalFinance } from './api';
import { LoadState } from '../shell';

const INR = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** Integer paise below the API; the single division happens here, at the edge. */
const money = (paise: number | null | undefined) =>
  paise === null || paise === undefined ? '—' : `₹${INR.format(Number(paise) / 100)}`;
const day = (d: string | null | undefined) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }) : '—';

export function Finance({ refreshKey }: { refreshKey: number }) {
  const [data, setData] = useState<PortalFinance | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let stale = false;
    getFinance()
      .then((d) => { if (!stale) { setData(d); setError(null); } })
      .catch((e) => { if (!stale) setError(e instanceof Error ? e.message : String(e)); });
    return () => { stale = true; };
  }, [refreshKey, tries]);

  if (!data) return <LoadState what="your account" error={error} onRetry={() => setTries((t) => t + 1)} />;

  const { totals, invoices, credit_notes: creditNotes, spend_authorisations: pos } = data;
  const activePo = pos.find((p) => p.status === 'active');
  // A carrier that keeps receivables in its own system (Broekman: CargoWise One) shows the customer no balance: the
  // server withholds the figures and says so (`receivables`), and this screen hides the places they would sit. Invoices,
  // credit notes and the PO balance (a spend authorisation, not a receivable) stay.
  const receivables = data.receivables !== false;
  // MIXED CARRIERS: some keep receivables in Trizel and some do not. The balance figures cover only the first group, so they must be
  // SAID to, by name; "Nothing outstanding, every invoice is settled" would be false for the others' invoices, and a Paid or Still
  // open figure of 0 would read as covering them. (The carriers come from the server, one boolean each.)
  const carriers = data.carriers ?? [];
  const onNames = carriers.filter((c) => c.receivables).map((c) => c.carrier_name);
  const mixed = receivables && carriers.some((c) => !c.receivables);
  const scope = mixed ? ` (${onNames.join(', ')} only)` : '';

  return (
    <div data-testid="portal-finance">
      <div className="portal-hero">
        <div>
          <h1>Your account</h1>
          <p data-testid="portal-finance-lede">
            {!receivables
              ? 'Your invoices and credit notes from your carrier, with their documents.'
              : totals.open_invoice_count > 0
                ? `${money(totals.outstanding_paise)} open across ${totals.open_invoice_count} invoice${totals.open_invoice_count === 1 ? '' : 's'}${scope}`
                : mixed
                  ? `Nothing outstanding on the invoices from ${onNames.join(', ')}. Your other carriers keep their receivables outside Trizel.`
                  : 'Nothing outstanding, every invoice is settled.'}
          </p>
        </div>
      </div>

      <div className="finance-cards">
        <div className="finance-stat">
          <div className="finance-stat-label">Invoiced</div>
          <div className="finance-stat-value">{money(totals.invoiced_paise)}</div>
          <div className="finance-stat-sub">{totals.invoice_count} invoice{totals.invoice_count === 1 ? '' : 's'}</div>
        </div>
        {receivables && (
        <div className="finance-stat">
          <div className="finance-stat-label">Paid{scope}</div>
          <div className="finance-stat-value">{money(totals.paid_paise)}</div>
        </div>
        )}
        {receivables && totals.credited_paise > 0 && (
          <div className="finance-stat">
            <div className="finance-stat-label">Credited back{scope}</div>
            <div className="finance-stat-value">{money(totals.credited_paise)}</div>
            <div className="finance-stat-sub">{creditNotes.filter((cn) => cn.receivables !== false).length} credit note{creditNotes.filter((cn) => cn.receivables !== false).length === 1 ? '' : 's'}</div>
          </div>
        )}
        {receivables && (
        <div className={`finance-stat ${totals.outstanding_paise > 0 ? 'open' : ''}`}>
          <div className="finance-stat-label">Still open{scope}</div>
          <div className="finance-stat-value" data-testid="portal-outstanding">{money(totals.outstanding_paise)}</div>
        </div>
        )}
        {activePo && (
          <div className="finance-stat">
            <div className="finance-stat-label">Purchase order</div>
            <div className="finance-stat-value">{money(activePo.remaining_paise)}</div>
            <div className="finance-stat-sub">left on {activePo.po_number}</div>
          </div>
        )}
      </div>

      <h2 className="finance-heading">Invoices</h2>
      <div className="finance-table-wrap">
        <table className="finance-table" data-testid="portal-invoices">
          <thead>
            <tr>
              <th>Invoice</th><th>Date</th>{receivables && <th>Due</th>}<th>Shipments</th>
              <th className="num">Amount</th>{receivables && <><th className="num">Paid</th><th className="num">Open</th></>}
            </tr>
          </thead>
          <tbody>
            {invoices.map((inv) => (
              <tr key={inv.customer_invoice_id}>
                <td className="mono">{inv.invoice_number}
                  {inv.po_reference && <div className="finance-sub mono">{inv.po_reference}</div>}
                </td>
                <td>{day(inv.invoice_date)}</td>
                {receivables && <td>{inv.receivables === false ? '·' : day(inv.due_date)}</td>}
                <td className="mono finance-sub">{(inv.lr_numbers ?? []).join(', ') || '—'}</td>
                <td className="num">{money(inv.invoice_total_paise)}</td>
                {receivables && <td className="num">{inv.receivables === false ? '·' : inv.paid_paise ? money(inv.paid_paise) : '·'}</td>}
                {receivables && (
                  <td className="num">
                    {inv.receivables === false ? '·'
                      : (inv.outstanding_paise ?? 0) > 0
                        ? <strong>{money(inv.outstanding_paise)}</strong>
                        : <span className="finance-settled">Settled</span>}
                  </td>
                )}
              </tr>
            ))}
          </tbody>
          {invoices.length > 0 && (
            <tfoot>
              <tr>
                <td colSpan={receivables ? 4 : 3}>{invoices.length} invoice{invoices.length === 1 ? '' : 's'}</td>
                <td className="num">{money(totals.invoiced_paise)}</td>
                {receivables && <><td className="num">{mixed ? '·' : money(totals.paid_paise)}</td><td className="num">{mixed ? '·' : money(totals.outstanding_paise)}</td></>}
              </tr>
            </tfoot>
          )}
        </table>
        {invoices.length === 0 && <div className="quiet">No invoice has been raised on your account yet.</div>}
      </div>

      {creditNotes.length > 0 && (
        <>
          <h2 className="finance-heading">Credit notes</h2>
          <div className="finance-table-wrap">
            <table className="finance-table" data-testid="portal-credit-notes">
              <thead>
                <tr><th>Credit note</th><th>Date</th><th>Against</th><th className="num">Amount</th></tr>
              </thead>
              <tbody>
                {creditNotes.map((cn) => (
                  <tr key={cn.credit_note_id}>
                    <td className="mono">{cn.credit_note_number}</td>
                    <td>{day(cn.credit_note_date)}</td>
                    <td className="mono finance-sub">{cn.against_invoice_number ?? '—'}</td>
                    <td className="num">{money(cn.credit_total_paise)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {pos.length > 0 && (
        <>
          <h2 className="finance-heading">Purchase orders</h2>
          <div className="finance-table-wrap">
            <table className="finance-table" data-testid="portal-pos">
              <thead>
                <tr><th>PO</th><th>Valid to</th><th className="num">Authorised</th>
                  <th className="num">Used</th><th className="num">Left</th><th>Status</th></tr>
              </thead>
              <tbody>
                {pos.map((po) => (
                  <tr key={po.po_number}>
                    <td className="mono">{po.po_number}</td>
                    <td>{day(po.expiry_date)}</td>
                    <td className="num">{money(po.authorised_paise)}</td>
                    <td className="num">{money(po.consumed_paise)}</td>
                    <td className="num"><strong>{money(po.remaining_paise)}</strong></td>
                    <td>{po.status === 'active' ? 'Active' : po.status === 'exhausted' ? 'Fully used' : po.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="finance-note">
            The PO balance above is the same sum your carrier sees. It is read from an append-only ledger
            rather than restated, so what is left here and what is left on their side cannot disagree.
          </p>
        </>
      )}
    </div>
  );
}
