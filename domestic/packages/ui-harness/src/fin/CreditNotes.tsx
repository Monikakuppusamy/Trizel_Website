/**
 * Credit notes · the instrument that exists because an issued invoice is never cancelled.
 *
 * ADR-015 §2. Under CGST Act s.34 the tax on an issued invoice has been charged, and the only lawful
 * way to reduce it is a separate document referencing the original. So every correction to an issued
 * invoice is a credit note with its own consecutive serial series — sharing the invoice counter would
 * put gaps in the invoice series, which is the defect consecutive numbering exists to prevent.
 *
 * What this screen must get right, because the operator's choice here is irreversible:
 *   · FULL withdraws the customer's stored copy of the invoice, releases its LRs to be billed again,
 *     and gives the blanket PO its balance back.
 *   · PARTIAL leaves the invoice standing, reduced, with the credit note as a second document
 *     beside it — which is what the recipient's books need.
 * The screen says which one does what BEFORE the operator commits, rather than after.
 *
 * The caps (FN008 cumulative, FN009 per line) are enforced in the database. The form below cannot be
 * made to exceed them, and if it somehow is, the server refuses with its own sentence.
 */
import { useEffect, useState } from 'react';
import {
  ApiError, listCreditNotes, creditableFor, raiseCreditNote, issueCreditNote,
  type CreditNoteRow, type Creditable,
} from './api';
import { Alert, Pill, money, day, Refusal } from './ui';
import { LoadState, useConfirm, useMe } from '../shell';

/** The reasons the schema accepts. A free-text-only reason is how a reporting category dies. */
const REASONS: Array<{ value: string; label: string }> = [
  { value: 'service_not_rendered', label: 'Service not rendered' },
  { value: 'rate_correction', label: 'Rate correction' },
  { value: 'quantity_correction', label: 'Quantity or weight correction' },
  { value: 'duplicate_invoice', label: 'Duplicate invoice' },
  { value: 'tax_correction', label: 'Tax correction' },
  { value: 'customer_dispute', label: 'Customer dispute' },
  { value: 'other', label: 'Other' },
];

export function CreditNotes({
  reloadKey, raiseAgainst, onRaiseHandled, onChanged,
}: {
  reloadKey: number;
  /** An invoice id arriving from the invoice screen's "Raise a credit note". */
  raiseAgainst: string | null;
  onRaiseHandled: () => void;
  onChanged: () => void;
}) {
  const [rows, setRows] = useState<CreditNoteRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { run, dialog } = useConfirm();
  // Issuing needs invoices.create (GET /auth/me can.invoice_write). Unknown counts as yes.
  const { me } = useMe();
  const mayWrite = !me || me.can.invoice_write;

  async function load() {
    try { setRows((await listCreditNotes()).credit_notes); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }
  useEffect(() => { load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [reloadKey]);

  async function onIssue(row: CreditNoteRow) {
    const full = row.scope === 'full';
    // The dialog stays open while the note is issued; a server refusal (a number over the GST limit, say) shows in it.
    const issued: { out: Awaited<ReturnType<typeof issueCreditNote>> | null } = { out: null };
    await run({
      title: `Issue this ${full ? 'full' : 'partial'} credit note?`,
      body: full ? (
        <>
          <p>
            Issuing gives it the next credit note number and reverses invoice <strong className="mono">{row.against_invoice_number}</strong> in full.
            The customer's stored copy of that invoice is withdrawn so they can no longer download it, its LRs are released to be billed again,
            {row.po_reference ? ' and the blanket PO gets its balance back.' : ' and any PO balance it drew is returned.'}
          </p>
          <p>Once issued, a credit note cannot be edited or cancelled.</p>
        </>
      ) : (
        <>
          <p>
            Issuing gives it the next credit note number and reduces invoice <strong className="mono">{row.against_invoice_number}</strong> by the amounts below.
            The invoice itself stays in force, with this credit note as a second document beside it.
          </p>
          <p>Once issued, a credit note cannot be edited or cancelled.</p>
        </>
      ),
      facts: [
        { label: 'Against invoice', value: <span className="mono">{row.against_invoice_number}</span> },
        { label: 'Customer', value: row.customer_name },
        { label: 'Reason', value: REASONS.find((x) => x.value === row.reason_code)?.label ?? row.reason_code },
        { label: 'Taxable value credited', value: <span className="mono">{money(row.taxable_paise)}</span> },
        { label: 'Tax credited', value: <span className="mono">{money(row.total_tax_paise)}</span> },
        { label: 'Credit note total', value: <strong className="mono">{money(row.grand_total_paise)}</strong> },
        ...(row.po_reference ? [{ label: 'Purchase order', value: <span className="mono">{row.po_reference}</span> }] : []),
      ],
      confirmLabel: `Issue credit note for ${money(row.grand_total_paise)}`,
      tone: 'danger',
      irreversible: true,
    }, async () => {
      // Only the server act is inside the dialog: once it has succeeded the dialog closes (no "Try again" on a note that is already
      // issued) and a failure of the refresh that follows is reported as a notice below.
      setBusy(true); setError(null);
      try { issued.out = await issueCreditNote(row.id); } finally { setBusy(false); }
    });
    const outcome = issued.out;
    if (!outcome) return;
    const cn = outcome.credit_note;
    setNotice(
      `Issued as ${cn.credit_note_number}.` +
      (cn.drawdown_reversed_paise ? ` ${money(cn.drawdown_reversed_paise)} returned to ${cn.po_reference}.` : '') +
      (cn.documents_withdrawn ? ` ${cn.documents_withdrawn} stored copy withdrawn from the customer.` : ''),
    );
    try { await load(); onChanged(); }
    catch (e) { setError(`The credit note was issued, but this screen could not refresh: ${e instanceof ApiError ? e.message : String(e)}`); }
  }

  return (
    <section>
      <h1>Credit notes</h1>
      <p className="lede">
        An issued invoice is never cancelled — it is credited. Each credit note references one invoice,
        carries its own consecutive number, and credits each line at the GST rate <em>its invoice line
        carried</em>, not at today's rate: re-deciding the tax could reverse IGST on a supply that was
        billed CGST+SGST, which is money paid to the wrong government.
      </p>

      {error && rows !== null && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="ok">{notice}</Alert>}

      {raiseAgainst && (
        <RaiseCreditNote
          invoiceId={raiseAgainst}
          onCancel={onRaiseHandled}
          onRaised={(cn) => {
            onRaiseHandled();
            setNotice(`Draft credit note raised against ${cn.against_invoice_number}. It has no number until it is issued.`);
            load();
          }}
        />
      )}

      <div className="table-wrap">
        <table className="grid" data-testid="credit-note-table">
          <thead>
            <tr>
              <th>Number</th><th>Date</th><th>Against</th><th>Customer</th><th>Scope</th><th>Reason</th>
              <th className="num">Taxable</th><th className="num">Tax</th><th className="num">Total</th>
              <th>PO returned</th><th>Status</th><th />
            </tr>
          </thead>
          <tbody>
            {(rows ?? []).map((r) => (
              <tr key={r.id} data-testid="credit-note-row">
                <td className="mono nowrap">{r.credit_note_number ?? '- draft -'}</td>
                <td className="mono nowrap">{day(r.credit_note_date)}</td>
                <td className="mono nowrap" style={{ fontSize: '0.74rem' }}>{r.against_invoice_number}</td>
                <td>{r.customer_name}<div className="muted mono" style={{ fontSize: '0.72rem' }}>{r.customer_code}</div></td>
                <td><Pill tone={r.scope === 'full' ? 'error' : 'info'}
                          title={r.scope === 'full'
                            ? 'Withdraws the customer copy, releases the LRs, returns the PO balance'
                            : 'The invoice still stands, reduced'}>
                  {r.scope === 'full' ? 'Full' : 'Partial'}
                </Pill></td>
                <td style={{ fontSize: '0.78rem' }}>{REASONS.find((x) => x.value === r.reason_code)?.label ?? r.reason_code}</td>
                <td className="num">{money(r.taxable_paise)}</td>
                <td className="num">{money(r.total_tax_paise)}</td>
                <td className="num">{money(r.grand_total_paise)}</td>
                <td className="mono" style={{ fontSize: '0.74rem' }}>
                  {r.drawdown_reversed_paise ? `${money(r.drawdown_reversed_paise)}` : '·'}
                  {r.po_reference && <div className="muted" style={{ fontSize: '0.68rem' }}>{r.po_reference}</div>}
                </td>
                <td><Pill tone={r.status === 'issued' ? 'ok' : 'neutral'}>
                  {r.status === 'issued' ? 'Issued' : r.status === 'draft' ? 'Draft' : 'Cancelled'}
                </Pill></td>
                <td>
                  {r.status === 'draft' && mayWrite && (
                    <button className="primary" disabled={busy} onClick={() => onIssue(r)} data-testid="issue-credit-note">
                      Issue
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows && rows.length === 0 && <div className="empty">No credit note has been raised on this account.</div>}
        {!rows && <LoadState what="the credit notes" error={error} onRetry={() => { setError(null); load(); }} />}
      </div>

      <Refusal>
        Issuing a <strong>full</strong> credit note withdraws the customer's stored copy of the invoice —
        the bytes are kept, because a tax invoice is a statutory record and destroying the evidence of
        what was sent is worse than serving it to the wrong reader; what changes is that the customer
        can no longer download it. It also releases the invoice's LRs so they can be billed again,
        without deleting the record of what was billed.
      </Refusal>
      {dialog}
    </section>
  );
}

/**
 * Raising one. The creditable amounts come from the server — invoiced minus already credited, per
 * line — so the form is bounded by the same numbers FN008 and FN009 enforce, rather than by a
 * client-side guess at them.
 */
function RaiseCreditNote({ invoiceId, onRaised, onCancel }: {
  invoiceId: string; onRaised: (cn: CreditNoteRow) => void; onCancel: () => void;
}) {
  const [c, setC] = useState<Creditable | null>(null);
  const [scope, setScope] = useState<'full' | 'partial'>('full');
  const [reasonCode, setReasonCode] = useState('service_not_rendered');
  const [reason, setReason] = useState('');
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    creditableFor(invoiceId)
      .then(setC)
      .catch((e) => setError(e instanceof ApiError ? e.message : String(e)));
  }, [invoiceId]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setError(null);
    try {
      const lines = scope === 'partial'
        ? Object.entries(amounts)
            .map(([id, v]) => ({ invoice_line_id: id, taxable_paise: Math.round(Number(v) * 100) }))
            .filter((l) => Number.isFinite(l.taxable_paise) && l.taxable_paise > 0)
        : undefined;
      if (scope === 'partial' && (!lines || lines.length === 0)) {
        setError('Enter an amount against at least one line, or credit the invoice in full.');
        setBusy(false); return;
      }
      const out = await raiseCreditNote({
        invoice_id: invoiceId, scope, reason_code: reasonCode,
        ...(reason ? { reason } : {}), ...(lines ? { lines } : {}),
      });
      onRaised(out.credit_note);
    } catch (err) { setError(err instanceof ApiError ? err.message : String(err)); }
    finally { setBusy(false); }
  }

  if (error && !c) return <div className="panel"><Alert kind="error">{error}</Alert><button className="ghost" onClick={onCancel}>Close</button></div>;
  if (!c) return <div className="panel"><div className="empty">Loading the invoice…</div></div>;

  return (
    <form className="panel" onSubmit={submit} data-testid="raise-credit-note-form">
      <h2>Credit note against <span className="mono">{c.invoice.invoice_number}</span></h2>
      {error && <Alert kind="error">{error}</Alert>}

      <div className="cards">
        <div className="stat"><div className="stat-label">Invoiced</div><div className="stat-value">{money(c.invoice.grand_total_paise)}</div></div>
        <div className="stat"><div className="stat-label">Already credited</div><div className="stat-value">{money(c.invoice.credited_paise)}</div></div>
        <div className="stat"><div className="stat-label">Still creditable</div><div className="stat-value" data-testid="creditable-remaining">{money(c.invoice.remaining_paise)}</div></div>
      </div>

      <div className="form-row">
        <label className="field">
          <span>Scope</span>
          <select value={scope} onChange={(e) => setScope(e.target.value as 'full' | 'partial')} data-testid="cn-scope">
            <option value="full">Full · reverse the whole invoice</option>
            <option value="partial">Partial · credit specific lines</option>
          </select>
        </label>
        <label className="field">
          <span>Reason</span>
          <select value={reasonCode} onChange={(e) => setReasonCode(e.target.value)} data-testid="cn-reason-code">
            {REASONS.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </label>
        <label className="field" style={{ flex: 1 }}>
          <span>Note (optional)</span>
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="what the customer was told" data-testid="cn-reason" />
        </label>
      </div>

      {/* What this choice DOES, said before it is made rather than after. */}
      <p className="field-note">
        {scope === 'full' ? (
          <><strong>Full.</strong> On issue this withdraws the customer's stored copy of{' '}
            {c.invoice.invoice_number}, releases its LRs so they can be billed again, and returns
            {' '}{money(c.invoice.remaining_paise)} to the blanket PO. The invoice no longer stands.</>
        ) : (
          <><strong>Partial.</strong> {c.invoice.invoice_number} still stands, reduced, and this credit
            note is a second document beside it. The customer's copy of the invoice is not withdrawn.</>
        )}
      </p>

      {scope === 'partial' && (
        <div className="table-wrap" style={{ marginTop: 12 }}>
          <table className="grid">
            <thead>
              <tr><th className="num">#</th><th>Charge</th><th>Description</th><th className="num">Invoiced</th>
                <th className="num">Credited</th><th className="num">Creditable</th><th className="num">Credit now (₹)</th></tr>
            </thead>
            <tbody>
              {c.lines.map((l) => (
                <tr key={l.invoice_line_id}>
                  <td className="num">{l.line_no}</td>
                  <td className="mono" style={{ fontSize: '0.74rem' }}>{l.charge_code}</td>
                  <td>{l.description}</td>
                  <td className="num">{money(l.invoiced_paise)}</td>
                  <td className="num">{money(l.credited_paise)}</td>
                  <td className="num">{money(l.remaining_paise)}</td>
                  <td className="num">
                    <input className="num mono" style={{ width: 110, minWidth: 0 }}
                           inputMode="decimal" placeholder="0.00"
                           disabled={l.remaining_paise <= 0}
                           value={amounts[l.invoice_line_id] ?? ''}
                           onChange={(e) => setAmounts({ ...amounts, [l.invoice_line_id]: e.target.value })}
                           data-testid="cn-line-amount" />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="form-row" style={{ marginTop: 14 }}>
        <button className="primary" type="submit" disabled={busy} data-testid="cn-submit">
          {busy ? 'Raising…' : 'Raise draft credit note'}
        </button>
        <button className="ghost" type="button" onClick={onCancel}>Cancel</button>
      </div>

      <Refusal>
        A draft credit note reverses nothing. Issuing it is what takes the next number in the credit-note
        series, reverses the PO drawdown and — for a full credit — withdraws the customer's copy. The
        GST treatment is copied from the invoice and a trigger (<code>FN007</code>) refuses any row where
        it differs.
      </Refusal>
    </form>
  );
}
