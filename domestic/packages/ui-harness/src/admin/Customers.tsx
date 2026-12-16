/**
 * AT-COM-002 / AT-COM-003 · the customer list and detail, and the form that puts a GSTIN in.
 *
 * WHAT DID NOT EXIST. No customer screen existed anywhere in this product. Wave 7 promoted a
 * customer's GST identity out of a JSONB blob onto columns behind eleven CHECK constraints, and
 * the only way to create one was a seed script.
 *
 * THREE THINGS THIS SCREEN REFUSES TO DO, each of which was the easier option:
 *
 * 1 · IT DOES NOT VALIDATE. Not one character of GSTIN grammar is implemented here. dom070's
 *     constraints are the only authority on whether a value is acceptable, and a copy in this file
 *     would be a second one — the exact shape wave 7 spent a migration removing. What the screen
 *     does instead is show the database's refusal UNDER THE BOX THAT CAUSED IT, translated by
 *     dom086 from the constraint name the server reports. So a wrong GSTIN is refused by the thing
 *     that will always refuse it, and the person is told which box and why.
 *
 * 2 · IT DOES NOT KEEP ITS OWN LIST OF STATES. The picker is built from `/cus/reference`, which
 *     serves packages/domain/src/gstStateCodes.ts — the same list the invoice renderer resolves a
 *     place-of-supply code from, and the one `public.gst_state_code` is asserted entry-by-entry to
 *     agree with. A hand-typed <option> list would be a third copy, and dom070's
 *     `gstin_state_chk` refuses precisely what two copies disagree about. For the same reason the
 *     registration types and invoice formats come from the CHECK constraints themselves.
 *
 * 3 · IT DOES NOT HIDE THE DELETE. The button is present, it is labelled for what it does, and
 *     pressing it shows the server's own 409 — what exists against the customer, and that
 *     deactivation is the act that is available. A missing button teaches nobody the rule; this
 *     one teaches it once, in the place where the question comes up.
 *
 * The two facts an operations person actually needs on the list — is this customer active, and can
 * it be invoiced at all — are columns, not something to be discovered by trying to invoice.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CustomerError, createCustomer, getCustomer, getCustomerReference, getCustomers,
  setCustomerStatus, updateCustomer,
  type CustomerDetail, type CustomerList, type CustomerReference, type CustomerRow,
} from './cusApi';
import { LoadState, useConfirm } from '../shell';

type Draft = {
  customer_code: string; customer_name: string;
  primary_contact_name: string; primary_contact_email: string; primary_contact_phone: string;
  legal_name: string; gstin: string; pan: string;
  billing_address: string; billing_city: string; billing_pin: string;
  state_of_supply: string; registration_type: string; invoice_format: string;
};

const EMPTY: Draft = {
  customer_code: '', customer_name: '',
  primary_contact_name: '', primary_contact_email: '', primary_contact_phone: '',
  legal_name: '', gstin: '', pan: '',
  billing_address: '', billing_city: '', billing_pin: '',
  state_of_supply: '', registration_type: 'regular', invoice_format: 'individual',
};

const STATUS_PILL: Record<string, string> = {
  active: 'pill on', inactive: 'pill off', pending: 'pill', suspended: 'pill bad',
};

export function Customers() {
  const [ref, setRef] = useState<CustomerReference | null>(null);
  const [list, setList] = useState<CustomerList | null>(null);
  const [q, setQ] = useState('');
  const [status, setStatus] = useState('');
  const [detail, setDetail] = useState<CustomerDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  /** The server's refusal, per field. Cleared on every submit so a fixed box stops complaining. */
  const [fieldErrors, setFieldErrors] = useState<Record<string, { message: string; example: string | null }>>({});
  const [mode, setMode] = useState<'none' | 'create' | 'edit'>('none');
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [refusal, setRefusal] = useState<{ message: string; hint: string | null } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (search: string, st: string) => {
    try { setList(await getCustomers(search || undefined, st || undefined)); setError(null); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }, []);

  useEffect(() => { getCustomerReference().then(setRef).catch(() => { /* the list reports */ }); }, []);
  useEffect(() => { load(q, status); }, [q, status, load]);

  /** One place where a thrown CustomerError becomes what the screen shows. */
  function surface(e: unknown) {
    if (e instanceof CustomerError) {
      if (e.field && e.field !== '*') setFieldErrors((f) => ({ ...f, [e.field!]: { message: e.message, example: e.example } }));
      else setError(e.message);
      if (e.hint) setError((prev) => (prev ? `${prev} ${e.hint}` : e.hint));
      return;
    }
    setError(e instanceof Error ? e.message : String(e));
  }

  async function open(id: string) {
    try { setDetail(await getCustomer(id)); setMode('none'); setRefusal(null); setError(null); setNotice(null); }
    catch (e) { surface(e); }
  }

  function startEdit(d: CustomerDetail) {
    setDraft({
      customer_code: d.customer.customer_code,
      customer_name: d.customer.customer_name,
      primary_contact_name: d.customer.primary_contact_name ?? '',
      primary_contact_email: d.customer.primary_contact_email ?? '',
      primary_contact_phone: d.customer.primary_contact_phone ?? '',
      legal_name: d.tax_identity?.legal_name ?? '',
      gstin: d.tax_identity?.gstin ?? '',
      pan: d.tax_identity?.pan ?? '',
      billing_address: d.tax_identity?.billing_address ?? '',
      billing_city: d.tax_identity?.billing_city ?? '',
      billing_pin: d.tax_identity?.billing_pin ?? '',
      state_of_supply: d.tax_identity?.state_of_supply ?? '',
      registration_type: d.tax_identity?.registration_type ?? 'regular',
      invoice_format: d.tax_identity?.invoice_format ?? 'individual',
    });
    setFieldErrors({}); setError(null); setNotice(null); setMode('edit');
  }

  const identityPayload = () => ({
    legal_name: draft.legal_name || null,
    gstin: draft.gstin || null,
    pan: draft.pan || null,
    billing_address: draft.billing_address,
    billing_city: draft.billing_city || null,
    billing_pin: draft.billing_pin || null,
    state_of_supply: draft.state_of_supply,
    registration_type: draft.registration_type,
    invoice_format: draft.invoice_format,
  });

  /** True when the operator has typed anything the tax-identity table would hold. An untouched
   *  identity block is NOT sent: dom070 allows a customer with no identity on file, and inventing
   *  an empty one would put a row on a tax document that nobody filled in. */
  const identityTouched = () =>
    !!(draft.gstin || draft.pan || draft.billing_address || draft.state_of_supply || draft.legal_name);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true); setFieldErrors({}); setError(null); setNotice(null);
    try {
      if (mode === 'create') {
        const d = await createCustomer({
          customer_code: draft.customer_code || undefined,
          customer_name: draft.customer_name,
          primary_contact_name: draft.primary_contact_name || undefined,
          primary_contact_email: draft.primary_contact_email || undefined,
          primary_contact_phone: draft.primary_contact_phone || undefined,
          tax_identity: identityTouched() ? identityPayload() : undefined,
        });
        setDetail(d); setMode('none'); setNotice(`${d.customer.customer_code} created.`);
      } else if (mode === 'edit' && detail) {
        const d = await updateCustomer(detail.customer.customer_id, {
          customer_name: draft.customer_name,
          primary_contact_name: draft.primary_contact_name || null,
          primary_contact_email: draft.primary_contact_email || null,
          primary_contact_phone: draft.primary_contact_phone || null,
          ...(identityTouched() ? { tax_identity: identityPayload() } : {}),
        });
        setDetail(d); setMode('none'); setNotice(`${d.customer.customer_code} saved.`);
      }
      await load(q, status);
    } catch (err) { surface(err); }
    finally { setBusy(false); }
  }

  const { run, dialog } = useConfirm();

  /** Deactivating asks first (it takes the customer off new work); activating again is harmless and does not. */
  function toggleStatus(d: CustomerDetail) {
    if (d.customer.customer_status !== 'active') return doToggleStatus(d);
    return run({
      title: `Deactivate ${d.customer.customer_name}?`,
      body: <p>{d.customer.customer_name} will stop appearing on new work, such as new bookings and LRs. Everything already issued to them (shipments, invoices and credit notes) stays exactly as it is, and you can activate the customer again here.</p>,
      facts: [{ label: 'Customer', value: <span>{d.customer.customer_name} <span className="mono muted">{d.customer.customer_code}</span></span> }],
      confirmLabel: 'Deactivate the customer', tone: 'danger',
    }, () => doToggleStatus(d));
  }

  async function doToggleStatus(d: CustomerDetail) {
    const next = d.customer.customer_status === 'active' ? 'inactive' : 'active';
    try {
      const out = await setCustomerStatus(d.customer.customer_id, next);
      // The reload FIRST, then the notice: `open` clears the notice (a stale message beside a
      // freshly loaded record is worse than none), so setting it before the reload would show the
      // reassurance for a few milliseconds and then throw it away. It was written that way first,
      // and the screenshot is what caught it.
      await open(d.customer.customer_id);
      await load(q, status);
      setNotice(`${d.customer.customer_code}: ${out.from} to ${out.to}. Nothing already issued was removed - ${out.kept.shipments} shipment(s), ${out.kept.invoices} invoice(s) and ${out.kept.credit_notes} credit note(s) stay exactly where they are.`);
    } catch (e) { surface(e); }
  }

  const stateCodeFor = useMemo(() => {
    const byName = new Map((ref?.states ?? []).map((s) => [s.name.toLowerCase(), s.code]));
    return (name: string) => byName.get(name.trim().toLowerCase()) ?? null;
  }, [ref]);

  if (!list) return <LoadState what="the customers" error={error} onRetry={() => { setError(null); load(q, status); }} />;

  const canManage = list.can_manage;

  const field = (
    key: keyof Draft, label: string, opts?: { mono?: boolean; placeholder?: string; hint?: string; wide?: boolean; disabled?: boolean },
  ) => {
    const err = fieldErrors[key as string];
    return (
      <label className={`field cus-field${opts?.wide ? ' cus-wide' : ''}`}>
        <span className="label">{label}</span>
        <input
          className={`${opts?.mono ? 'mono' : ''}${err ? ' bad' : ''}`}
          value={draft[key]}
          disabled={opts?.disabled}
          placeholder={opts?.placeholder}
          onChange={(e) => {
            const v = e.target.value;
            setDraft((d) => ({ ...d, [key]: v }));
            setFieldErrors((f) => { const n = { ...f }; delete n[key as string]; return n; });
          }} />
        {err
          ? <span className="cus-field-error">{err.message}{err.example ? <> <span className="muted">Example: <span className="mono">{err.example}</span></span></> : null}</span>
          : opts?.hint ? <span className="cus-field-hint">{opts.hint}</span> : null}
      </label>
    );
  };

  const form = (
    <form className="card cus-form" onSubmit={submit}>
      <div className="card-head">
        <h3>{mode === 'create' ? 'New customer' : `Edit ${draft.customer_code}`}</h3>
        <button type="button" className="ghost" onClick={() => { setMode('none'); setFieldErrors({}); }}>Cancel</button>
      </div>
      <div className="card-body">
        <p className="cus-legend">
          Nothing on this form is checked here. Every rule below belongs to the database
          (<span className="mono">customer_tax_identities</span>, migration dom070) and a refusal appears
          under the box that caused it, in the words migration dom086 gives it.
        </p>

        <h4 className="cus-h">The customer</h4>
        <div className="cus-grid">
          {field('customer_code', 'Code', { mono: true, disabled: mode === 'edit',
            hint: mode === 'edit' ? 'A code cannot be changed: it is printed on every document already issued.' : 'Leave blank and the platform allocates one.' })}
          {field('customer_name', 'Trading name', { wide: true })}
          {field('primary_contact_name', 'Primary contact')}
          {field('primary_contact_email', 'Contact email')}
          {field('primary_contact_phone', 'Contact phone', { mono: true })}
        </div>

        <h4 className="cus-h">GST identity</h4>
        <p className="cus-legend">
          Optional. A customer with no GSTIN is a real customer and is stored without one — the list
          marks it not invoiceable and the tax-invoice generator refuses it, rather than printing a
          blank field.
        </p>
        <div className="cus-grid">
          {field('legal_name', 'Legal name', { wide: true, hint: 'As registered, if it differs from the trading name. This is what appears on the invoice.' })}
          {field('gstin', 'GSTIN', { mono: true, placeholder: '33AAACP1234P1ZL',
            hint: draft.state_of_supply && stateCodeFor(draft.state_of_supply)
              ? `A ${draft.state_of_supply} GSTIN begins ${stateCodeFor(draft.state_of_supply)}.`
              : 'Fifteen characters. Typed in lower case, it is stored upper case.' })}
          {field('pan', 'PAN', { mono: true, placeholder: 'AAACP1234P',
            hint: draft.gstin.length >= 12 ? `The GSTIN above embeds ${draft.gstin.slice(2, 12).toUpperCase()}.` : 'Ten characters, and the GSTIN contains it.' })}

          <label className="field cus-field">
            <span className="label">State of supply</span>
            <select value={draft.state_of_supply}
                    className={fieldErrors.state_of_supply ? 'bad' : ''}
                    onChange={(e) => { const v = e.target.value; setDraft((d) => ({ ...d, state_of_supply: v }));
                                       setFieldErrors((f) => { const n = { ...f }; delete n.state_of_supply; return n; }); }}>
              <option value="">—</option>
              {(ref?.states ?? []).map((s) => <option key={s.code} value={s.name}>{s.code} · {s.name}</option>)}
            </select>
            {fieldErrors.state_of_supply
              ? <span className="cus-field-error">{fieldErrors.state_of_supply.message}</span>
              : <span className="cus-field-hint">The place of supply for a registered customer (IGST Act s.12(8)(a)). The code is derived, never typed.</span>}
          </label>

          {field('billing_address', 'Billing address', { wide: true })}
          {field('billing_city', 'City')}
          {field('billing_pin', 'PIN', { mono: true, placeholder: '600002' })}

          <label className="field cus-field">
            <span className="label">Registration</span>
            <select value={draft.registration_type}
                    className={fieldErrors.registration_type ? 'bad' : ''}
                    onChange={(e) => setDraft((d) => ({ ...d, registration_type: e.target.value }))}>
              {(ref?.registration_types ?? ['regular']).map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            {fieldErrors.registration_type
              ? <span className="cus-field-error">{fieldErrors.registration_type.message}</span>
              : <span className="cus-field-hint">From the CHECK constraint itself, not a list typed here.</span>}
          </label>

          <label className="field cus-field">
            <span className="label">Billing</span>
            <select value={draft.invoice_format}
                    className={fieldErrors.invoice_format ? 'bad' : ''}
                    onChange={(e) => setDraft((d) => ({ ...d, invoice_format: e.target.value }))}>
              {(ref?.invoice_formats ?? ['individual']).map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
            {fieldErrors.invoice_format
              ? <span className="cus-field-error">{fieldErrors.invoice_format.message}</span>
              : <span className="cus-field-hint">One invoice per shipment, or one per period.</span>}
          </label>
        </div>

        <div className="inline-form">
          <button className="primary" type="submit" disabled={busy || !draft.customer_name}>
            {mode === 'create' ? 'Create customer' : 'Save'}
          </button>
          {busy && <span className="muted">Working…</span>}
        </div>
      </div>
    </form>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Customers</h1>
          <p>
            The master record behind every lorry receipt and every tax invoice. The GST identity here
            is what the invoice generator reads — <span className="mono">customer_tax_identities</span>,
            not a free-form field — and a customer without one cannot be sent a tax invoice at all.
          </p>
        </div>
        {canManage && mode !== 'create' && (
          <button className="primary" onClick={() => { setDraft(EMPTY); setDetail(null); setFieldErrors({}); setRefusal(null); setMode('create'); }}>
            New customer
          </button>
        )}
      </div>

      {!canManage && (
        <div className="banner">
          You hold <span className="mono">customers.view</span> on this account, so this page is read
          only. Creating, correcting and deactivating a customer needs <span className="mono">customers.manage</span> —
          and the database refuses those writes independently of this screen.
        </div>
      )}

      <div className="tabs">
        {[{ key: '', label: `All (${list.statuses.reduce((n, s) => n + s.count, 0)})` },
          ...list.statuses.map((s) => ({ key: s.status, label: `${s.status} (${s.count})` }))].map((t) => (
          <button key={t.key || 'all'} className={t.key === status ? 'current' : ''}
                  onClick={() => { setStatus(t.key); setDetail(null); }}>{t.label}</button>
        ))}
      </div>

      {error && <p className="error-line">{error}</p>}
      {notice && <p className="ok-line">{notice}</p>}

      {mode !== 'none' ? form : null}

      <div className="split cus-split">
        <section className="card">
          <div className="card-head">
            <h3>Directory</h3>
            <span className="muted num">{list.count}</span>
            <input className="search" placeholder="code, name, legal name or GSTIN"
                   value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
          <div className="card-body">
            <table className="grid">
              <thead><tr><th>Code</th><th>Name</th><th>GSTIN</th><th>State</th><th>Status</th><th>Invoiceable</th></tr></thead>
              <tbody>
                {list.customers.map((c: CustomerRow) => (
                  <tr key={c.customer_id} className={detail?.customer.customer_id === c.customer_id ? 'held' : undefined}
                      onClick={() => open(c.customer_id)} style={{ cursor: 'pointer' }}>
                    <td className="mono strong">{c.customer_code}</td>
                    <td>{c.customer_name}{c.legal_name && c.legal_name !== c.customer_name && <div className="muted small">{c.legal_name}</div>}</td>
                    <td className="mono">{c.gstin ?? <span className="muted">—</span>}</td>
                    <td>{c.state_code ? <span className="mono">{c.state_code}</span> : null} {c.state_of_supply ?? <span className="muted">—</span>}</td>
                    <td><span className={STATUS_PILL[c.customer_status] ?? 'pill'}>{c.customer_status}</span></td>
                    <td>{c.invoiceable ? <span className="pill on">yes</span> : <span className="pill bad">no</span>}</td>
                  </tr>
                ))}
                {list.customers.length === 0 && <tr><td colSpan={6} className="muted">No customer matches that.</td></tr>}
              </tbody>
            </table>
          </div>
        </section>

        {detail && (
          <section className="card">
            <div className="card-head">
              <div>
                <h3>{detail.customer.customer_name}</h3>
                <span className="muted mono small">{detail.customer.customer_code}</span>{' '}
                <span className={STATUS_PILL[detail.customer.customer_status] ?? 'pill'}>{detail.customer.customer_status}</span>
              </div>
              {detail.can_manage && (
                <div className="row-actions">
                  <button className="ghost" onClick={() => startEdit(detail)}>Edit</button>
                  <button className="ghost" onClick={() => toggleStatus(detail)}>
                    {detail.customer.customer_status === 'active' ? 'Deactivate' : 'Activate'}
                  </button>
                  {/* Not a button that fires a real DELETE only to display the server's refusal: the rule is
                      fixed (a customer is never erased), so the control is disabled and says why. */}
                  <button className="ghost" disabled aria-describedby="cus-no-delete" data-testid="customer-delete-disabled">Delete</button>
                </div>
              )}
            </div>
            <div className="card-body">
              {detail.can_manage && (
                <p id="cus-no-delete" className="muted small" style={{ margin: '0 0 12px' }}>
                  A customer cannot be deleted: its shipments, invoices and credit notes must stay readable. Deactivate it instead,
                  and it stops appearing on new work while everything already issued to it stays as it is.
                </p>
              )}
              {refusal && detail.dependents && (
                <div className="warn-line cus-refusal">
                  <b>Refused.</b> {refusal.message} {refusal.hint}
                  <div className="chips">
                    <span className="chip">{detail.dependents.shipments} shipments</span>
                    <span className="chip">{detail.dependents.invoices} invoices</span>
                    <span className="chip">{detail.dependents.credit_notes} credit notes</span>
                    <span className="chip">{detail.dependents.bookings} bookings</span>
                    <span className="chip">{detail.dependents.provisions} provision entries</span>
                    <span className="chip warn">{detail.dependents.would_cascade.tax_identity} GST identity, {detail.dependents.would_cascade.contacts} contacts, {detail.dependents.would_cascade.rate_cards} rate cards and {detail.dependents.would_cascade.spend_authorisations} blanket POs would have gone too</span>
                  </div>
                </div>
              )}

              {detail.invoiceable
                ? <p className="ok-line">A tax invoice can be issued to this customer.</p>
                : <p className="warn-line">{detail.not_invoiceable_because}</p>}

              <h4 className="cus-h">GST identity</h4>
              {detail.tax_identity ? (
                <dl className="pairs">
                  <dt>Legal name</dt><dd>{detail.tax_identity.legal_name ?? <span className="muted">same as trading name</span>}</dd>
                  <dt>GSTIN</dt><dd className="mono">{detail.tax_identity.gstin ?? <span className="muted">none</span>}</dd>
                  <dt>PAN</dt><dd className="mono">{detail.tax_identity.pan ?? <span className="muted">none</span>}</dd>
                  <dt>State of supply</dt>
                  <dd>{detail.tax_identity.state_of_supply} <span className="muted">· code <span className="mono">{detail.tax_identity.state_code}</span>, generated from the state, not typed</span></dd>
                  <dt>Registration</dt><dd>{detail.tax_identity.registration_type}</dd>
                  <dt>Billing</dt><dd>{detail.tax_identity.invoice_format}</dd>
                  <dt>Address</dt>
                  <dd>{detail.tax_identity.billing_address}{detail.tax_identity.billing_city ? `, ${detail.tax_identity.billing_city}` : ''}{detail.tax_identity.billing_pin ? ` — ${detail.tax_identity.billing_pin}` : ''}</dd>
                </dl>
              ) : (
                <p className="muted">No GST identity on file. Nothing was invented for this customer; the invoice generator refuses it.</p>
              )}

              <h4 className="cus-h">Contacts</h4>
              <dl className="pairs">
                <dt>Primary</dt>
                <dd>{detail.customer.primary_contact_name ?? <span className="muted">—</span>}
                  {detail.customer.primary_contact_email && <> · {detail.customer.primary_contact_email}</>}
                  {detail.customer.primary_contact_phone && <> · <span className="mono">{detail.customer.primary_contact_phone}</span></>}</dd>
              </dl>
              {detail.contacts.length > 0 ? (
                <table className="grid">
                  <thead><tr><th>Kind</th><th>Name</th><th>Email</th><th>Phone</th><th>Default</th></tr></thead>
                  <tbody>
                    {detail.contacts.map((c) => (
                      <tr key={c.id}>
                        <td><span className="pill">{c.kind}</span></td>
                        <td>{c.name}</td><td>{c.email ?? '—'}</td><td className="mono">{c.phone ?? '—'}</td>
                        <td>{c.is_default ? <span className="pill on">default</span> : ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="muted">No notification contacts. Notifications for this customer have nowhere to go.</p>}

              <h4 className="cus-h">History against this customer</h4>
              {detail.dependents ? (
                <div className="chips">
                  <span className="chip">{detail.dependents.shipments} shipments</span>
                  <span className="chip">{detail.dependents.invoices} invoices</span>
                  <span className="chip">{detail.dependents.credit_notes} credit notes</span>
                  <span className="chip">{detail.dependents.bookings} bookings</span>
                  <span className="chip">{detail.dependents.provisions} provision entries</span>
                </div>
              ) : (
                // dom114 made the counts a customers.manage act, because they are the erasure
                // question. Saying which permission they need is the honest rendering: five zeros
                // would read as "this customer has never traded", which is a different claim and
                // might be false.
                <p className="muted">
                  What has been billed against this customer is part of the erasure question, and
                  reading it needs <span className="mono">customers.manage</span>. Your role holds
                  <span className="mono"> customers.view</span>, so this is not shown rather than
                  shown as nothing.
                </p>
              )}
              <p className="footnote">
                A customer is deactivated, never erased. Deactivating stops it appearing on new work
                and leaves everything above exactly where it is; that rule is enforced by a policy
                and a trigger on the table (migration dom085), not by this page.
              </p>
            </div>
          </section>
        )}
      </div>
      {dialog}
    </>
  );
}
