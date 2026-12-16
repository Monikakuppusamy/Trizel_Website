/**
 * AT-PLTX-005 + AT-WEBQ-013 · reference data.
 *
 * "an ops user can search and select a domestic airport (e.g. typing 'MAA' surfaces Chennai) from
 * the reference screen; a non-admin persona is refused the management view server-side."
 *
 * Two honesty notes the screen states rather than hides:
 *   · CITIES AND STATES ARE DERIVED from public.locations.state_province, because migration 003
 *     recorded that the platform has no states or regions table anywhere. Showing them as if they
 *     were a maintained list would be a lie about the schema.
 *   · A WEIGHT BRACKET IS NEVER AN ORPHAN. domestic_rate_weight_brackets_one_parent makes every
 *     bracket belong to exactly one rate line or vendor rate, so this screen EDITS brackets and
 *     does not offer a create button that could not work.
 */
import { useCallback, useEffect, useState } from 'react';
import { ApiError, editBracket, getReference, rupees, upsertAirport, upsertChargeCode, type ReferenceData } from './api';
import { LoadState, useConfirm } from '../shell';

export function Reference() {
  const [data, setData] = useState<ReferenceData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState({ location_code: '', description: '', city_name: '', state_province: '' });
  const [code, setCode] = useState({ charge_code: '', display_name: '', sac_code: '', gst_rate_pct: '18' });

  const load = useCallback(async () => {
    try { setData(await getReference()); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const { run, dialog } = useConfirm();

  async function act(fn: () => Promise<unknown>, said: string) {
    try { await fn(); setNote(said); setError(null); await load(); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); setNote(null); }
  }

  if (!data) return <LoadState what="the reference data" error={error} onRetry={() => { setError(null); load(); }} />;

  const needle = q.trim().toUpperCase();
  const airports = needle
    ? data.airports.filter((a) => [a.location_code, a.city_name, a.state_province, a.description]
        .some((v) => (v ?? '').toUpperCase().includes(needle)))
    : data.airports;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Reference data</h1>
          <p>
            The lists every LR, rate card and invoice picks from. Maintained here by anyone holding{' '}
            <span className="mono">reference_data.manage</span>; readable by anyone holding{' '}
            <span className="mono">reference_data.view</span>. A session with neither is refused by the
            server, not by this page.
          </p>
        </div>
        <span className={`pill ${data.can_manage ? 'on' : 'off'}`}>
          {data.can_manage ? 'You may edit these' : 'Read only for your role'}
        </span>
      </div>

      {note && <p className="ok-line">{note}</p>}
      {error && <p className="error-line">{error}</p>}

      <section className="card">
        <div className="card-head">
          <h3>Domestic airports</h3>
          <span className="muted num">{airports.length} of {data.airports.length}</span>
          <input className="search" placeholder="Search a code, city or state, try MAA"
                 value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div className="card-body">
          <table className="grid">
            <thead><tr><th>Code</th><th>Airport</th><th>City</th><th>State</th><th>Active</th></tr></thead>
            <tbody>
              {airports.map((a) => (
                <tr key={a.id}>
                  <td className="mono strong">{a.location_code}</td>
                  <td>{a.description}</td>
                  <td>{a.city_name}</td>
                  <td>{a.state_province}</td>
                  <td>{a.is_active ? 'Yes' : 'No'}</td>
                </tr>
              ))}
              {airports.length === 0 && <tr><td colSpan={5} className="muted">Nothing matches “{q}”.</td></tr>}
            </tbody>
          </table>

          {data.can_manage && (
            <form className="inline-form" onSubmit={(e) => { e.preventDefault();
              act(() => upsertAirport({ ...draft, is_active: true }), `Saved ${draft.location_code}.`); }}>
              <input className="mono" placeholder="IXM" maxLength={10} required
                     value={draft.location_code} onChange={(e) => setDraft({ ...draft, location_code: e.target.value.toUpperCase() })} />
              <input placeholder="Madurai Airport" value={draft.description} onChange={(e) => setDraft({ ...draft, description: e.target.value })} />
              <input placeholder="Madurai" value={draft.city_name} onChange={(e) => setDraft({ ...draft, city_name: e.target.value })} />
              <input placeholder="Tamil Nadu" list="states" value={draft.state_province} onChange={(e) => setDraft({ ...draft, state_province: e.target.value })} />
              <datalist id="states">{data.states.map((s) => <option key={s} value={s} />)}</datalist>
              <button className="primary" type="submit">Add or update</button>
            </form>
          )}
          <p className="footnote">
            Only Indian airports can be added. A change here applies to every LR and rate card that picks from this list.
          </p>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Charge codes and their SAC mapping</h3>
          <span className="muted num">{data.charge_codes.length}</span>
        </div>
        <div className="card-body">
          <table className="grid">
            <thead><tr><th>Code</th><th>Name</th><th>SAC</th><th className="num">GST %</th><th>Treatment</th><th>Active</th></tr></thead>
            <tbody>
              {data.charge_codes.map((c) => (
                <tr key={c.id}>
                  <td className="mono strong">{c.charge_code}</td>
                  <td>{c.display_name}</td>
                  <td className="mono">{c.sac_code ?? <span className="muted">·</span>}</td>
                  <td className="num">{Number(c.gst_rate_pct).toFixed(2)}</td>
                  <td>{c.is_disbursement ? <span className="pill">Disbursement</span> : 'Taxable'}</td>
                  <td>{c.is_active ? 'Yes' : 'No'}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data.can_manage && (
            <form className="inline-form" onSubmit={(e) => { e.preventDefault();
              act(() => upsertChargeCode({ charge_code: code.charge_code, display_name: code.display_name,
                sac_code: code.sac_code || null, gst_rate_pct: Number(code.gst_rate_pct) }), `Saved ${code.charge_code}.`); }}>
              <input className="mono" placeholder="DEMURRAGE" required value={code.charge_code}
                     onChange={(e) => setCode({ ...code, charge_code: e.target.value.toUpperCase() })} />
              <input placeholder="Demurrage" required value={code.display_name} onChange={(e) => setCode({ ...code, display_name: e.target.value })} />
              <input className="mono" placeholder="996531" value={code.sac_code} onChange={(e) => setCode({ ...code, sac_code: e.target.value })} />
              <input className="mono num" style={{ width: 70 }} value={code.gst_rate_pct} onChange={(e) => setCode({ ...code, gst_rate_pct: e.target.value })} />
              <button className="primary" type="submit">Add or update</button>
            </form>
          )}
          <p className="footnote">
            A disbursement carries no SAC and 0% GST; a taxable line must carry a SAC. A wrong
            combination is refused with the reason.
          </p>
        </div>
      </section>

      <section className="card">
        <div className="card-head">
          <h3>Weight brackets</h3>
          <span className="muted num">{data.weight_brackets.length}</span>
        </div>
        <div className="card-body">
          <table className="grid">
            <thead><tr><th>Side</th><th>Name</th><th className="num">From kg</th><th className="num">To kg</th><th className="num">Rate ₹</th><th className="num">Minimum ₹</th><th>Active</th>{data.can_manage && <th />}</tr></thead>
            <tbody>
              {data.weight_brackets.map((b) => (
                <tr key={b.id}>
                  <td><span className={`pill ${b.side === 'buy' ? 'buy' : ''}`}>{b.side === 'buy' ? 'Buy' : 'Sell'}</span></td>
                  <td>{b.bracket_name ?? <span className="muted">·</span>}</td>
                  <td className="num mono">{Number(b.weight_from_kg).toFixed(3)}</td>
                  <td className="num mono">{b.weight_to_kg === null ? '∞' : Number(b.weight_to_kg).toFixed(3)}</td>
                  <td className="num mono">{rupees(b.rate_paise)}</td>
                  <td className="num mono">{rupees(b.minimum_charge_paise)}</td>
                  <td>{b.is_active ? 'Yes' : 'No'}</td>
                  {data.can_manage && (
                    <td>
                      <button className="ghost" onClick={() => (b.is_active
                        ? run({
                            title: 'Deactivate this weight bracket?',
                            body: <p>An inactive bracket is left out when rates are worked out for new LRs, so shipments in this weight range may price differently or find no rate. Invoices already issued are not changed, and you can reactivate the bracket here.</p>,
                            facts: [
                              { label: 'Side', value: b.side === 'buy' ? 'Buy' : 'Sell' },
                              { label: 'Weight range', value: <span className="mono">{Number(b.weight_from_kg).toFixed(3)} to {b.weight_to_kg === null ? 'no upper limit' : Number(b.weight_to_kg).toFixed(3)} kg</span> },
                              { label: 'Rate', value: <span className="mono">{rupees(b.rate_paise)}</span> },
                            ],
                            confirmLabel: 'Deactivate the bracket', tone: 'danger',
                          }, () => act(() => editBracket({ id: b.id, is_active: false }), `Deactivated the ${Number(b.weight_from_kg)}kg bracket.`))
                        : act(() => editBracket({ id: b.id, is_active: true }), `Reactivated the ${Number(b.weight_from_kg)}kg bracket.`))}>
                        {b.is_active ? 'Deactivate' : 'Reactivate'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="footnote">
            A bracket always belongs to one rate line or one vendor rate, so there is no
            “new bracket” here: creating one is creating a rate line, on the rate card screen.
          </p>
        </div>
      </section>

      <section className="card">
        <div className="card-head"><h3>Cities and states</h3><span className="muted num">{data.cities.length} · {data.states.length}</span></div>
        <div className="card-body">
          <p className="footnote">
            <b>Derived, not maintained.</b> These lists are read from the airports above. Editing a city or a
            state means editing the airport rows that carry it.
          </p>
          <div className="chips">{data.states.map((s) => <span key={s} className="chip">{s}</span>)}</div>
          <div className="chips">{data.cities.map((c) => (
            <span key={c.city_name} className="chip">
              {c.city_name} <span className="mono muted">{c.location_codes.join(' ')}</span>
              {c.airport_codes.length === 0 && <span className="muted"> · no airport</span>}
            </span>
          ))}</div>
        </div>
      </section>
      {dialog}
    </>
  );
}
