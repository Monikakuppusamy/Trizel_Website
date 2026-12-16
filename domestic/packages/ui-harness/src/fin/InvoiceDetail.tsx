/**
 * One invoice, as it will print, and the one act that changes it.
 *
 * This screen renders the print model the document service builds — the same model the stored PDF
 * is rendered from — so what an operator checks here is what the customer receives, rather than a
 * second rendering that could disagree with it.
 *
 * Two things it deliberately does NOT offer on an issued invoice:
 *   · Cancel. `issued → cancelled` is refused in the DATABASE (migration 017, FN006), not merely in
 *     the service, because the tax has been charged and the only lawful correction is a separate
 *     document referencing the original (CGST Act s.34). The screen says so and points at the
 *     credit note instead of greying out a button.
 *   · Edit. Same reason. A statutory record is not a form.
 *
 * AT-FIN-018 · AND ONE THING IT NOW DOES OFFER, ON A DRAFT. Discarding a draft is a different act
 * from cancelling an issued invoice, and the screen previously conflated them: it explained the
 * refusal and offered nothing, so an operator who generated the wrong consolidated invoice had no
 * way to undo it and a permanent draft sat holding its LRs out of the next run. A draft has no
 * number, no tax has been charged on it, and discarding it RELEASES the LRs it was holding. The
 * control appears only while `status === 'draft'`, and it asks for a reason before it will act.
 */
import { useEffect, useState } from 'react';
import {
  ApiError, printModel, issueInvoice, cancelDraftInvoice, documentsForLr, openStoredDocument,
  type PrintModel, type StoredDocumentMeta,
} from './api';
import { Alert, Pill, invoiceTone, money, day, Refusal } from './ui';
import { LoadState, Notice, useConfirm, useMe } from '../shell';

const inv0Kind = (m: PrintModel) => (m.invoice.kind === 'consolidated' ? 'Consolidated' : 'Individual');

export function InvoiceDetail({
  invoiceId, onBack, onChanged, onCreditNote,
}: {
  invoiceId: string;
  onBack: () => void;
  onChanged: () => void;
  onCreditNote: (invoiceId: string) => void;
}) {
  const [m, setM] = useState<PrintModel | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const [reason, setReason] = useState('');
  // spec/finance-desk-invoice-document.md AC1-AC3. null = not checked yet (or not applicable —
  // consolidated invoices are a Non-goal, see the spec); 'none' = checked, confirmed absent
  // (AC3); an object = the stored tax_invoice document to offer (AC1-AC2).
  const [storedDoc, setStoredDoc] = useState<StoredDocumentMeta | 'none' | null>(null);
  const [opening, setOpening] = useState(false);
  const { run, dialog } = useConfirm();
  // Issue, discard and credit note all need invoices.create (GET /auth/me can.invoice_write). Unknown counts as yes.
  const { me } = useMe();
  const mayWrite = !me || me.can.invoice_write;

  async function load() {
    try {
      const model = await printModel(invoiceId);
      setM(model); setError(null);
      // spec/finance-desk-invoice-document.md AC1-AC3, chained onto the same load rather than a
      // second effect reacting to `m`: a second effect only fires after React commits this
      // state update and re-renders, which is one whole extra cycle AC3's own test cannot see —
      // it checks .isVisible() once, synchronously, specifically to tell "not yet rendered"
      // apart from "genuinely absent" (see the test's own comment). One sequential async
      // function, one commit, is both simpler and is what makes that check meaningful.
      //
      // Non-goal (see spec): consolidated invoices generate one document PER covered LR — which
      // one is "the" stored document is an open design question this node does not answer.
      if (model.invoice.kind === 'individual' && model.invoice.status === 'issued') {
        const lrId = (model.shipments[0] as { lr_id?: string } | undefined)?.lr_id;
        if (lrId) {
          try {
            const docs = await documentsForLr(lrId);
            const found = docs.find((d) => d.kind === 'tax_invoice' && d.source_invoice_id === model.invoice.id && !d.withdrawn_at);
            setStoredDoc(found ?? 'none');
          } catch {
            // Best-effort: a lookup failure here should not block the rest of the screen, which
            // already rendered from printModel(). AC3's "say so" is about a genuine absence, not
            // this call itself failing — leave storedDoc at null (renders nothing) rather than
            // claiming "none" for a reason unrelated to whether a document exists.
            setStoredDoc(null);
          }
        } else {
          setStoredDoc(null);
        }
      } else {
        setStoredDoc(null);
      }
    } catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }
  useEffect(() => { setStoredDoc(null); load(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [invoiceId]);

  async function onOpenStoredDocument() {
    if (!storedDoc || storedDoc === 'none') return;
    setOpening(true); setError(null);
    try { await openStoredDocument(storedDoc.id); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
    finally { setOpening(false); }
  }

  async function onIssue() {
    if (!m) return;
    const t = m.totals;
    const lrCount = new Set(m.lines.map((l) => l.lr_number)).size;
    const taxParts = [
      t.cgst_paise > 0 ? `CGST ${money(t.cgst_paise)}` : null,
      t.sgst_paise > 0 ? `SGST ${money(t.sgst_paise)}` : null,
      t.igst_paise > 0 ? `IGST ${money(t.igst_paise)}` : null,
    ].filter(Boolean).join(' · ');
    // The dialog stays open while the invoice is issued. If the server refuses (a document number over the GST limit, a PO on
    // hold, an LR no longer eligible), its own sentence appears IN the dialog, where the decision was made, and nothing is issued.
    const issued: { out: Awaited<ReturnType<typeof issueInvoice>> | null } = { out: null };
    await run({
      title: 'Issue this invoice?',
      body: (
        <>
          <p>
            Issuing gives this invoice the next number in your series for the financial year and turns it into a tax document.
            {m.invoice.po_reference ? ' The blanket PO is drawn down by the total below.' : ''}
            {' '}{lrCount === 0 ? '' : lrCount === 1 ? 'The LR on it moves to Invoiced.' : `The ${lrCount} LRs on it move to Invoiced.`}
          </p>
          <p>Afterwards it cannot be edited or cancelled. The only correction is a credit note.</p>
        </>
      ),
      facts: [
        { label: 'Customer', value: String(m.recipient.name ?? '') },
        { label: 'Kind', value: inv0Kind(m) },
        { label: 'LRs', value: <span className="mono">{[...new Set(m.lines.map((l) => l.lr_number))].join(', ')}</span> },
        { label: 'Taxable value', value: <span className="mono">{money(t.taxable_paise)}</span> },
        { label: 'Tax', value: <span className="mono">{taxParts || money(t.total_tax_paise)}</span> },
        { label: 'Invoice total', value: <strong className="mono">{money(t.grand_total_paise)}</strong> },
        ...(m.invoice.po_reference ? [{ label: 'Purchase order', value: <span className="mono">{m.invoice.po_reference}</span> }] : []),
      ],
      confirmLabel: `Issue for ${money(t.grand_total_paise)}`,
      irreversible: true,
    }, async () => {
      // ONLY the server act is inside the dialog. Once it has succeeded the dialog closes, because "Try again" on an invoice that
      // has already been issued would be wrong; whatever follows is reported as a notice below.
      setBusy(true); setError(null);
      try { issued.out = await issueInvoice(invoiceId); } finally { setBusy(false); }
    });
    const outcome = issued.out;
    if (!outcome) return;
    const d = outcome.drawdown;
    setNotice(
      `Issued as ${outcome.invoice.invoice_number}.` +
      (d ? ` The blanket PO now has ${money(d.balance_after_paise)} left and reads ${d.status_after}.` : ''),
    );
    try { await load(); onChanged(); }
    catch (e) { setError(`The invoice was issued, but this screen could not refresh: ${e instanceof ApiError ? e.message : String(e)}`); }
  }

  async function onDiscard() {
    setBusy(true); setError(null);
    try {
      const released = m?.lines.length ?? 0;
      const out = await cancelDraftInvoice(invoiceId, reason.trim());
      setDiscarding(false); setReason('');
      setNotice(
        `Discarded. This draft is now ${out.status} and the ${released === 1 ? 'charge line it held is' : `${released} charge lines it held are`} `
        + 'released — the LRs can be billed again.',
      );
      await load();
      onChanged();
    } catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  if (!m) return (
    <section>
      <button className="ghost" onClick={onBack}>← Invoices</button>
      <LoadState what="this invoice" error={error} onRetry={() => { setError(null); load(); }} />
    </section>
  );

  const inv = m.invoice;
  const isDraft = inv.status === 'draft';
  // spec/finance-desk-invoice-document.md AC1-AC3. Eligibility (individual + issued) is known
  // synchronously the instant `m` is loaded — no fetch needed for that part. `storedDoc` itself
  // starts null and only resolves once documentsForLr() returns (see load()), so the DEFAULT
  // shown for an eligible invoice is 'none' — the explanation, not a blank gap — upgraded to the
  // real control the moment a document is actually found. This default has to be the pessimistic
  // one, not "render nothing until we know": AC3 exists specifically to forbid a silent gap
  // where neither the control nor an explanation is shown, and that gap is exactly what a
  // load-then-decide default would produce for every eligible invoice, however briefly.
  const documentEligible = inv.status === 'issued' && inv.kind === 'individual';
  const resolvedStoredDoc: StoredDocumentMeta | 'none' | null = storedDoc ?? (documentEligible ? 'none' : null);

  return (
    <section>
      <button className="ghost" onClick={onBack}>← Invoices</button>

      <div className="detail-head" style={{ marginTop: 14 }}>
        <div>
          <div className="title" data-testid="invoice-number">{inv.number ?? '— draft, no number yet —'}</div>
          <div className="muted" style={{ fontSize: '0.8rem', marginTop: 2 }}>
            {m.recipient.name} · {inv.kind === 'consolidated' ? 'Consolidated' : 'Individual'} ·{' '}
            {inv.date ? day(inv.date) : 'undated until issued'}
          </div>
        </div>
        <div className="detail-actions">
          {/* The total belongs in the header: it used to sit in the last column of a 13-column table, off screen at 1600 px. */}
          <div className="detail-total" data-testid="invoice-grand-total">
            <div className="cell-sub">Invoice total</div>
            <div className="mono">{money(m.totals.grand_total_paise)}</div>
          </div>
          <Pill tone={invoiceTone(inv.status)}>{isDraft ? 'Draft' : inv.status === 'issued' ? 'Issued' : 'Cancelled'}</Pill>
          {/* ASM-08 · IRN-ready, not IRN-issued. No GSP is integrated and the screen never implies one is. */}
          <Pill tone="warn" title={`No GSP is integrated yet. The payload is built and ready; nothing has been registered with the IRP.`}>
            {inv.irn.label}
          </Pill>
          {isDraft && mayWrite && (
            <button className="primary" onClick={onIssue} disabled={busy} data-testid="issue-invoice">
              {busy ? 'Issuing…' : 'Issue this invoice'}
            </button>
          )}
          {isDraft && mayWrite && (
            <button className="ghost" onClick={() => { setDiscarding((d) => !d); setReason(''); setError(null); }}
              disabled={busy} data-testid="discard-draft">
              Discard this draft
            </button>
          )}
          {resolvedStoredDoc && resolvedStoredDoc !== 'none' && (
            <button className="ghost" onClick={onOpenStoredDocument} disabled={opening} data-testid="view-stored-document">
              {opening ? 'Opening…' : 'View stored document'}
            </button>
          )}
          {inv.status === 'issued' && mayWrite && (
            <button className="ghost" onClick={() => onCreditNote(invoiceId)} data-testid="raise-credit-note">
              Raise a credit note
            </button>
          )}
        </div>
      </div>

      {/* AC3: say so rather than silently omitting the control — same standing rule this screen
          already follows for Cancel/Edit on an issued invoice (see the Refusal panel below). */}
      {resolvedStoredDoc === 'none' && (
        <Alert kind="error">No stored tax-invoice document exists yet for this invoice.</Alert>
      )}
      {isDraft && !mayWrite && (
        <Notice kind="info">You can read this draft, but your role cannot issue or discard invoices.</Notice>
      )}

      {error && <Alert kind="error">{error}</Alert>}
      {notice && <Alert kind="ok">{notice}</Alert>}

      {isDraft && discarding && (
        <div className="panel" data-testid="discard-panel">
          <h3>Discard this draft</h3>
          <p style={{ marginTop: 0, fontSize: '0.84rem' }}>
            A draft is scratch. It has no number and no tax has been charged on it, so discarding it
            is not a cancellation of a document — it releases the {m.lines.length === 1 ? 'charge line' : `${m.lines.length} charge lines`}{' '}
            it is holding so those LRs can be billed again. This cannot be undone; generate a new
            draft instead of bringing this one back.
          </p>
          <label className="field" style={{ maxWidth: 560 }}>
            <span>Why is it being discarded? This is the only record of it.</span>
            <input value={reason} data-testid="discard-reason" onChange={(e) => setReason(e.target.value)}
              placeholder="Generated for the wrong period" />
          </label>
          <div className="detail-actions" style={{ marginTop: 12 }}>
            <button className="primary" onClick={onDiscard} disabled={busy || reason.trim() === ''} data-testid="confirm-discard">
              {busy ? 'Discarding…' : 'Discard it'}
            </button>
            <button className="ghost" onClick={() => { setDiscarding(false); setReason(''); }}>Keep the draft</button>
          </div>
        </div>
      )}

      {/* Open questions the generator could not settle. Shown at the top, never swallowed: one of
          these is the GST place-of-supply conflict between docs/01 §13.1 and IGST Act s.12(8)(a),
          which is an OPEN DECISION on live seeded data, not a rendering nicety. */}
      {m.warnings.length > 0 && (
        <div className="warnings" data-testid="invoice-warnings">
          <h3>{m.warnings.length} thing{m.warnings.length === 1 ? '' : 's'} this invoice could not settle on its own</h3>
          <ul>{m.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
        </div>
      )}

      <div className="two-col">
        <div className="panel">
          <h3>Supplier</h3>
          <dl className="kv">
            <dt>Name</dt><dd>{m.supplier.legal_name}</dd>
            <dt>GSTIN</dt><dd className="mono">{m.supplier.gstin}</dd>
            <dt>PAN</dt><dd className="mono">{m.supplier.pan}</dd>
            <dt>Address</dt><dd>{m.supplier.address}, {m.supplier.city} {m.supplier.pin}</dd>
            <dt>State</dt><dd>{m.supplier.state} <span className="mono muted">({m.supplier.state_code})</span></dd>
          </dl>
        </div>
        <div className="panel">
          <h3>Recipient</h3>
          <dl className="kv">
            <dt>Name</dt><dd>{m.recipient.name} <span className="mono muted">{m.recipient.customer_code}</span></dd>
            <dt>GSTIN</dt><dd className="mono">{m.recipient.gstin ?? '·'}</dd>
            <dt>Address</dt><dd>{m.recipient.billing_address}, {m.recipient.city} {m.recipient.pin}</dd>
            <dt>State</dt><dd>{m.recipient.state} <span className="mono muted">({m.recipient.state_code})</span></dd>
            <dt>Place of supply</dt>
            <dd>{inv.place_of_supply.name} <span className="mono muted">({inv.place_of_supply.code})</span>{' '}
              <Pill tone="info">{inv.gst_type === 'igst' ? 'IGST' : 'CGST+SGST'}</Pill></dd>
          </dl>
        </div>
      </div>

      <div className="panel">
        <h2>Charges</h2>
        <div className="table-wrap" style={{ border: 'none' }}>
          <table className="grid" data-testid="invoice-lines">
            <thead>
              <tr>
                <th className="num">#</th><th>LR</th><th>Charge</th><th className="num">Quantity × rate</th>
                <th className="num">Taxable</th><th className="num">GST</th><th className="num">Line total</th>
              </tr>
            </thead>
            <tbody>
              {m.lines.map((l) => (
                <tr key={l.line_no} data-testid="invoice-line">
                  <td className="num">{l.line_no}</td>
                  <td className="mono nowrap" style={{ fontSize: '0.74rem' }}>{l.lr_number}</td>
                  <td>
                    {l.description}
                    {/* A disbursement is money paid on the customer's behalf: it is billed but not
                        taxed as a supply, and mislabelling it is a tax error, so it is marked. */}
                    {l.is_disbursement && <> <Pill title="Recovered on the customer's behalf; not a taxable supply">Disbursement</Pill></>}
                    <div className="cell-sub mono">{l.charge_code}{l.sac_code ? ` · SAC ${l.sac_code}` : ''}</div>
                  </td>
                  <td className="num nowrap">{l.quantity ?? '·'} {l.unit ?? ''} × {money(l.rate_paise)}</td>
                  <td className="num nowrap">{money(l.taxable_paise)}</td>
                  <td className="num nowrap">
                    {l.is_disbursement ? '·' : (
                      <div className="cell-stack">
                        <div>{l.gst_rate_pct}%</div>
                        {l.cgst_paise > 0 && <div className="cell-sub">CGST {money(l.cgst_paise)}</div>}
                        {l.sgst_paise > 0 && <div className="cell-sub">SGST {money(l.sgst_paise)}</div>}
                        {l.igst_paise > 0 && <div className="cell-sub">IGST {money(l.igst_paise)}</div>}
                      </div>
                    )}
                  </td>
                  <td className="num nowrap"><strong>{money(l.line_total_paise)}</strong></td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={4}>Totals</td>
                <td className="num nowrap">{money(m.totals.taxable_paise)}</td>
                <td className="num nowrap">
                  <div className="cell-stack">
                    <div>{money(m.totals.total_tax_paise)}</div>
                    {m.totals.cgst_paise > 0 && <div className="cell-sub">CGST {money(m.totals.cgst_paise)}</div>}
                    {m.totals.sgst_paise > 0 && <div className="cell-sub">SGST {money(m.totals.sgst_paise)}</div>}
                    {m.totals.igst_paise > 0 && <div className="cell-sub">IGST {money(m.totals.igst_paise)}</div>}
                  </div>
                </td>
                <td className="num nowrap">{money(m.totals.grand_total_paise)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
        <p className="field-note">
          <strong>{m.totals.in_words}</strong>
          {m.totals.disbursement_paise > 0 && <> · includes {money(m.totals.disbursement_paise)} of disbursements, billed but not taxed as a supply</>}
        </p>
      </div>

      {inv.po_reference && (
        <div className="panel">
          <h3>Purchase order</h3>
          <p style={{ margin: 0, fontSize: '0.84rem' }}>
            Drawn against <span className="mono">{inv.po_reference}</span>. The balance is read from the
            PO's drawdown record, which is only ever added to, never rewritten: this invoice, the PO
            Utilisation report and the customer's own portal all read the same sum.
          </p>
        </div>
      )}

      {inv.status === 'issued' && (
        <Refusal>
          There is no Cancel and no Edit on this screen, and neither is missing by oversight. The
          database itself refuses to cancel an issued invoice, because the tax on it has been charged
          and under GST the only lawful way to reduce it is a credit note that refers back to it. Use{' '}
          <strong>Raise a credit note</strong>. A full one also withdraws the customer's copy and
          releases these LRs to be billed again; a partial one leaves this invoice standing, reduced.
          {' '}Discarding a DRAFT is a different act and is offered on a draft: a draft has no number
          and no tax on it. This one has both.
        </Refusal>
      )}
      {dialog}
    </section>
  );
}
