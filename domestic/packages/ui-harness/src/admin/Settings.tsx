/**
 * AT-PLTX-008 · the tenant Settings screen.
 *
 * THE DESIGN TEST FOR THIS SCREEN was one question, asked of every decision: *what would tenant
 * two need to set here on day one?* Not "what does Broekman want to change" - Broekman is tenant
 * one, and everything Broekman-specific that is a constant in code is a thing tenant two cannot
 * have. So the screen is organised by what a NEW tenant must own before it can print a document,
 * number an LR, bill a kilo or send a notification.
 *
 * IT IS BUILT FROM THE REGISTRY, NOT FROM A FORM. Every group, label, control and option below
 * arrives from the server, which assembles it from packages/domain/src/settingsConfig.ts. There is
 * no list of keys in this file. Register a key in finConfig, docConfig, opsConfig or at runtime
 * with `registerKey`, and it appears here - correct control, correct default, correct description -
 * with no edit to this screen. That is the acceptance criterion, and it is why `renderControl`
 * switches on `k.control` rather than on `k.key`.
 *
 * THREE THINGS IT REFUSES TO HIDE.
 *   1. STORED-BUT-UNREGISTERED keys get their own section. A value the product reads with no
 *      declared type, default or description is a finding, and filtering it out would make the
 *      registry look complete when it is not.
 *   2. ON DEFAULT vs STORED is shown per key, because "the product decided" and "we decided" are
 *      different states and a settings screen that renders them identically is lying about one.
 *   3. THE SUPPLIER IDENTITY carries its own verdict panel. It is the one group whose CORRECTNESS
 *      is a question and not just a value: while the stored identity is still the placeholder, or
 *      while nobody has confirmed it, every generated document carries a red strip - and this
 *      screen says so, in the same words, before anyone prints one.
 */
import { useCallback, useEffect, useState } from 'react';
import { ApiError, getSettings, setSetting, unsetSetting, type SettingKey, type SettingsPage } from './api';
import { LoadState, useReceivables } from '../shell';

/** jsonb comes back as a parsed value; render it the way a person reads it, not as JSON noise. */
function show(v: unknown): string {
  if (v === null || v === undefined) return '—';
  if (typeof v === 'string') return v;
  if (typeof v === 'boolean') return v ? 'yes' : 'no';
  if (typeof v === 'number') return String(v);
  return JSON.stringify(v);
}

/** The inverse: what the operator typed, back to the shape the key's registered parser expects. */
function toValue(k: SettingKey, raw: string): unknown {
  if (k.control === 'boolean') return raw === 'true';
  if (k.control === 'number') return Number(raw);
  if (k.control === 'textarea' && k.default_value !== null && typeof k.default_value === 'object') {
    return JSON.parse(raw);          // an object-valued key; a bad shape is refused by the server
  }
  return raw;
}

function initialDraft(k: SettingKey): string {
  const v = k.effective_value;
  if (v === null || v === undefined) return '';
  if (typeof v === 'object') return JSON.stringify(v, null, 0);
  return String(v);
}

export function Settings() {
  const [data, setData] = useState<SettingsPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  // The payment term (ar.credit_days) only sets the due date and the ageing of an invoice, so a company that keeps receivables
  // in its own system (Broekman: CargoWise One) is not shown it. The value stays; the screen just does not offer it.
  const receivables = useReceivables();
  const shown = (k: { key: string }) => receivables || k.key !== 'ar.credit_days';

  const load = useCallback(async () => {
    try {
      const d = await getSettings();
      setData(d);
      setError(null);
      const next: Record<string, string> = {};
      for (const g of d.groups) for (const k of g.keys) next[k.key] = initialDraft(k);
      setDrafts(next);
    } catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function act(fn: () => Promise<unknown>, said: string) {
    try { await fn(); setNote(said); setError(null); await load(); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); setNote(null); }
  }

  if (!data) return <div data-testid={error ? 'settings-error' : undefined}><LoadState what="the settings" error={error} onRetry={() => { setError(null); load(); }} /></div>;

  const s = data.supplier;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Settings</h1>
          <p>
            Everything this tenant decides for itself. Driven by what is <strong>registered</strong> in the
            configuration service, not by a form — a key registered anywhere in the domain package appears
            here with its own type, default and description. Changing any of it needs{' '}
            <span className="mono">tenant_settings.manage</span>, which the account owner and the management
            role hold. The server refuses a seat without it; this page does not decide that.
          </p>
        </div>
        <span className={`pill ${data.can_manage ? 'on' : 'off'}`} data-testid="can-manage">
          {data.can_manage ? 'You may change these' : 'Read only for your role'}
        </span>
      </div>

      <div className="chips" data-testid="settings-counts">
        <span className="chip">{data.counts.registered} registered keys</span>
        <span className="chip">{data.counts.stored} stored on this tenant</span>
        <span className="chip">{data.counts.on_default} still on the product default</span>
        {data.counts.customer_overrides > 0 && (
          <span className="chip">{data.counts.customer_overrides} per-customer overrides</span>
        )}
        <span className={`chip ${data.counts.unregistered > 0 ? 'warn' : ''}`}>
          {data.counts.unregistered} stored but unregistered
        </span>
      </div>

      {note && <p className="ok-line" data-testid="settings-note">{note}</p>}
      {error && <p className="error-line" data-testid="settings-error">{error}</p>}

      {/* ── the supplier identity verdict ────────────────────────────────────────────────────── */}
      {/* The one group whose correctness is a question. It says what a document WILL do, before
          anybody generates one, in the same words the document uses. */}
      <section className="card" data-testid="supplier-verdict">
        <div className="card-head">
          <h2>Supplier identity · what a generated document will say</h2>
          <span className={`pill ${s.show_placeholder_banner ? 'off' : 'on'}`} data-testid="banner-verdict">
            {s.show_placeholder_banner ? 'Documents carry the placeholder banner' : 'Documents print clean'}
          </span>
        </div>
        <div className="split">
          <div>
            <table className="grid">
              <tbody>
                <tr><th>Legal name</th><td data-testid="sup-legal_name">{show(s.legal_name)}</td></tr>
                <tr><th>GSTIN</th><td className="mono" data-testid="sup-gstin">{show(s.gstin)}</td></tr>
                <tr><th>PAN</th><td className="mono" data-testid="sup-pan">{show(s.pan)}</td></tr>
                <tr><th>CIN</th><td className="mono" data-testid="sup-cin">{show(s.cin)}</td></tr>
                <tr><th>Address</th><td>{show(s.address)}, {show(s.city)} {show(s.pin)}, {show(s.state)}</td></tr>
              </tbody>
            </table>
          </div>
          <div>
            <p className="small">
              <strong>Two conditions, both required.</strong> The banner comes off a document only when
              the registrations have been <em>changed</em> from the ones this tenant shipped with{' '}
              <em>and</em> somebody has <em>confirmed</em> them. Setting the confirmation flag over
              invented numbers does not clear it — that was reachable in one click before this screen
              existed.
            </p>
            <ul className="perm-list">
              <li>
                Confirmed against the real filings:{' '}
                <span className={`chip ${s.identifiers_verified ? '' : 'warn'}`} data-testid="verified-flag">
                  {s.identifiers_verified ? 'yes' : 'no'}
                </span>
              </li>
              <li>
                Still the placeholder this tenant shipped with:{' '}
                <span className={`chip ${s.is_placeholder ? 'warn' : ''}`} data-testid="placeholder-flag">
                  {s.is_placeholder ? `yes — ${s.placeholder_fields.join(', ')}` : 'no'}
                </span>
              </li>
            </ul>
            {s.show_placeholder_banner && (
              <p className="warn-line" data-testid="supplier-warning">
                Every lorry receipt, air waybill copy, tax invoice and credit note this tenant generates
                carries a red strip and a diagonal watermark until Broekman's real GSTIN, PAN and CIN
                are entered here and confirmed.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* ── the registry, grouped ───────────────────────────────────────────────────────────── */}
      {data.groups.map((g) => (
        <section className="card" key={g.group} data-testid={`group-${g.group.replace(/\s+/g, '-').toLowerCase()}`}>
          <div className="card-head">
            <h2>{g.group}</h2>
            <span className="muted small">{g.keys.filter(shown).length} keys</span>
          </div>
          <table className="grid settings-grid">
            <thead>
              <tr><th>Setting</th><th>Value</th><th>State</th><th>Last changed</th><th /></tr>
            </thead>
            <tbody>
              {g.keys.filter(shown).map((k) => (
                <tr key={k.key} data-testid={`row-${k.key}`}>
                  <td>
                    <div className="strong">{k.label}</div>
                    <div className="mono small muted">{k.key}</div>
                    <div className="chips">
                      {k.assumption && <span className="chip" title="A working assumption, to be confirmed with Broekman">assumed</span>}
                      {k.scope === 'customer' && <span className="chip" title="may also be set per customer">per customer</span>}
                      {k.required && <span className="chip warn" title="read with getRequired: removing it throws, it does not fall back">required</span>}
                    </div>
                    {open === k.key && <p className="small muted">{k.description}</p>}
                  </td>
                  <td>
                    {renderControl(k, drafts[k.key] ?? '', (v) => setDrafts((d) => ({ ...d, [k.key]: v })),
                                   !data.can_manage || !!k.read_only)}
                  </td>
                  <td>
                    <span className={`chip ${k.on_default ? '' : 'on'}`} data-testid={`state-${k.key}`}>
                      {k.on_default ? 'product default' : 'set by this tenant'}
                    </span>
                    {k.on_default && <div className="small muted">{show(k.default_value)}</div>}
                  </td>
                  <td className="small muted" data-testid={`who-${k.key}`}>
                    {k.updated_at ? `${k.updated_at.slice(0, 16).replace('T', ' ')}` : '—'}
                    <div>{k.stored ? (k.updated_by_name ?? 'system') : ''}</div>
                  </td>
                  <td>
                    <button className="ghost small" onClick={() => setOpen(open === k.key ? null : k.key)}>
                      {open === k.key ? 'Hide' : 'Why'}
                    </button>
                    {data.can_manage && !k.read_only && (
                      <>
                        <button
                          className="primary small"
                          data-testid={`save-${k.key}`}
                          onClick={() => act(() => setSetting(k.key, toValue(k, drafts[k.key] ?? '')),
                                             `${k.label} saved.`)}
                        >Save</button>
                        {k.stored && (
                          <button
                            className="ghost small"
                            data-testid={`reset-${k.key}`}
                            title={k.required
                              ? 'This key is read with getRequired: removing it makes the caller fail loudly rather than fall back to the default.'
                              : `Restore the product default (${show(k.default_value)}).`}
                            onClick={() => act(() => unsetSetting(k.key), `${k.label} restored to the product default.`)}
                          >Reset</button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
      ))}

      {/* ── the keys nobody declared ────────────────────────────────────────────────────────── */}
      <section className="card" data-testid="unregistered">
        <div className="card-head">
          <h2>Stored, but not registered</h2>
          <span className={`pill ${data.unregistered.length ? 'off' : 'on'}`}>
            {data.unregistered.length} keys
          </span>
        </div>
        <p className="small">
          Rows this tenant stores that no module declares. They have no type, no default and no
          description, so nothing validates them and nothing can tell you what they do. They are listed
          rather than filtered out: an undeclared key the product reads is a finding, and hiding it would
          make the registry look complete when it is not. Registering one is a few lines in{' '}
          <span className="mono">packages/domain/src/settingsConfig.ts</span> — no migration.
        </p>
        {data.unregistered.length === 0
          ? <p className="ok-line">Every stored key on this tenant is registered.</p>
          : (
            <table className="grid">
              <thead><tr><th>Key</th><th>Stored value</th><th>Last changed</th></tr></thead>
              <tbody>
                {data.unregistered.map((u) => (
                  <tr key={u.key} data-testid={`unreg-${u.key}`}>
                    <td className="mono">{u.key}</td>
                    <td>{show(u.value)}</td>
                    <td className="small muted">{u.updated_by_name ?? 'system'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
      </section>
    </>
  );
}

/**
 * The control comes from `k.control`, which the REGISTRY decided (or which was inferred from the
 * key's default value). Switching on the key name here would put a list of keys back in this file
 * and undo the whole point.
 */
function renderControl(k: SettingKey, draft: string, onChange: (v: string) => void, disabled: boolean) {
  const testid = `input-${k.key}`;
  if (k.control === 'boolean') {
    return (
      <select className="toggle" value={draft || 'false'} disabled={disabled} data-testid={testid}
              onChange={(e) => onChange(e.target.value)}>
        <option value="true">yes</option>
        <option value="false">no</option>
      </select>
    );
  }
  if (k.control === 'select' && k.options) {
    return (
      <select value={draft} disabled={disabled} data-testid={testid} onChange={(e) => onChange(e.target.value)}>
        {k.options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    );
  }
  if (k.control === 'number') {
    return (
      <span className="inline-form">
        <input type="number" className="mono" value={draft} disabled={disabled} data-testid={testid}
               onChange={(e) => onChange(e.target.value)} />
        {k.unit && <span className="muted small">{k.unit}</span>}
      </span>
    );
  }
  if (k.control === 'textarea') {
    return (
      <textarea className="mono" rows={2} value={draft} disabled={disabled} data-testid={testid}
                onChange={(e) => onChange(e.target.value)} />
    );
  }
  return (
    <input className="mono" value={draft} disabled={disabled} data-testid={testid}
           onChange={(e) => onChange(e.target.value)} />
  );
}
