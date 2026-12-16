/**
 * (e) Master shipments · TRZ-MAS, AT-OPS-014.
 *
 * A master shipment is the flight, and it is what a MAWB attaches to. Assigning that MAWB is what
 * generates the pre-alert, which is go-live criterion 2 — and until this screen existed the entity
 * at the centre of it could only be seen sideways, as a row on the control tower, and the MAWB
 * could only be typed from a handset. An operations team cannot confirm readiness on a chain whose
 * first link has no surface.
 *
 * The list answers the desk's actual question, which is not "what flights exist" but "which flights
 * are waiting on a MAWB": flights with no MAWB come first, because those are the ones with a
 * decision in them, and the rest are ordered by when they flew.
 */
import { useCallback, useEffect, useState } from 'react';
import { getMasters, sendCommand, type MasterShipment, type MawbState, type Reference } from './api';
import { Alert, Badge, Ident, MODE, dateTimeOf, type Tone } from './ui';
import { LoadState } from '../shell';

const MAWB_STATE: Record<MawbState, { text: string; tone: Tone; hint: string }> = {
  none:     { text: 'No MAWB yet', tone: 'warn',    hint: 'The airline has not issued the master air waybill. No pre-alert can go out until it does.' },
  assigned: { text: 'MAWB on',     tone: 'info',    hint: 'The MAWB is recorded and the pre-alert has been generated. It goes out on the next dispatch run.' },
  sent:     { text: 'Pre-alert sent', tone: 'ok',   hint: 'The pre-alert document has been sent to the customer and the destination agent.' },
  orphaned: { text: 'MAWB with no record', tone: 'error', hint: 'This flight carries a MAWB that no assignment explains, so no pre-alert was generated from it. Since 23 August the system cannot produce this state; a row here means something wrote the column directly.' },
};

export function MasterShipments({ reference, refreshKey, onOpen, onChanged }: {
  reference: Reference;
  refreshKey: number;
  onOpen: (id: string) => void;
  onChanged: (serverVersion?: number) => void;
}) {
  const [rows, setRows] = useState<MasterShipment[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState({ flight_number: '', carrier_id: '', origin_location_id: '', destination_location_id: '', mode: 'air_a2a', etd: '', eta: '' });

  const load = useCallback(async () => {
    try { setRows(await getMasters()); setError(null); } catch (e) { setError(String((e as Error).message)); }
  }, []);
  useEffect(() => { load(); }, [load, refreshKey]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null); setOk(null);
    try {
      const r = await sendCommand('CreateMasterShipment', 'master_shipment', null, {
        flight_number: form.flight_number,
        carrier_id: form.carrier_id || null,
        origin_location_id: form.origin_location_id || null,
        destination_location_id: form.destination_location_id || null,
        mode: form.mode,
        // datetime-local gives a wall-clock string with no zone; new Date() reads it as the
        // operator's own, which is what they typed. The server stores the instant.
        etd: form.etd ? new Date(form.etd).toISOString() : null,
        eta: form.eta ? new Date(form.eta).toISOString() : null,
      });
      if (r.result === 'REJECTED') { setError(r.reason); return; }
      setOk(`${r.flight_number} is on the board as job ${r.job_number}. It has no MAWB yet — assign one when the airline issues it.`);
      setCreating(false);
      setForm({ flight_number: '', carrier_id: '', origin_location_id: '', destination_location_id: '', mode: 'air_a2a', etd: '', eta: '' });
      await load(); onChanged(r.server_version as number);
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(false); }
  };

  const all = rows ?? [];
  const waiting = all.filter((m) => m.mawb_state === 'none');
  const done = all.filter((m) => m.mawb_state !== 'none');
  const orphans = all.filter((m) => m.mawb_state === 'orphaned');

  const table = (list: MasterShipment[], testid: string) => (
    <table data-testid={testid}>
      <thead><tr>
        <th>Job</th><th>Flight</th><th>Route</th><th>MAWB</th><th className="t-num">LRs</th><th className="t-num">Pieces</th>
        <th className="t-num">Weight</th><th>Pre-alert</th><th>Departed</th><th />
      </tr></thead>
      <tbody>
        {list.map((m) => {
          const s = MAWB_STATE[m.mawb_state];
          return (
            <tr key={m.id} data-testid={`master-${m.flight_number}`}>
              <td data-testid={`job-number-${m.flight_number}`}><Ident>{m.job_number}</Ident></td>
              <td>
                <Ident>{m.flight_number ?? '—'}</Ident>
                <div className="hint">{m.carrier_name ?? 'Carrier not set'} · {MODE[m.mode] ?? m.mode}</div>
              </td>
              <td>
                <Ident>{m.origin_code ?? '—'} → {m.dest_code ?? '—'}</Ident>
                <div className="hint">{m.origin_city ?? ''}{m.dest_city ? ` to ${m.dest_city}` : ''}</div>
              </td>
              <td>
                {m.mawb_number ? <Ident>{m.mawb_number}</Ident> : <span className="hint">—</span>}
                <div style={{ marginTop: 5 }}><Badge tone={s.tone} title={s.hint}>{s.text}</Badge></div>
              </td>
              <td className="t-num num">{m.lr_count}</td>
              <td className="t-num num">{m.pieces}</td>
              <td className="t-num num">{m.weight_kg} kg</td>
              <td>
                {m.pre_alert_reference
                  ? <><Ident>{m.pre_alert_reference}</Ident><div className="hint">{m.dispatch_count} recipient{m.dispatch_count === 1 ? '' : 's'}</div></>
                  : <span className="hint">{!m.pre_alert_visible ? 'Not shown for your role' : m.mawb_number ? 'Not generated' : 'Waiting on the MAWB'}</span>}
              </td>
              <td>{dateTimeOf(m.atd ?? m.etd)}{m.atd ? '' : <div className="hint">scheduled</div>}</td>
              <td>
                {/* .row-actions is display:flex, which takes a <td> out of the table layout and
                    leaves the row's bottom border stopping short of the button. The other screens
                    put it on a <div> INSIDE the cell; this one does the same. */}
                <div className="row-actions">
                  <button className="secondary" data-testid={`open-${m.flight_number}`} onClick={() => onOpen(m.id)}>Open</button>
                </div>
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Master shipments</h1>
          <p>
            {all.length === 0 ? 'No flights on the board.'
              : `${all.length} flight${all.length === 1 ? '' : 's'}. ${waiting.length === 0
                ? 'Every one of them carries a MAWB.'
                : `${waiting.length} ${waiting.length === 1 ? 'is' : 'are'} still waiting for a MAWB, and no pre-alert goes out until it arrives.`}`}
          </p>
        </div>
        <button className="primary" data-testid="new-flight" onClick={() => { setCreating((c) => !c); setOk(null); setError(null); }}>
          {creating ? 'Cancel' : 'Book a flight'}
        </button>
      </div>

      {error && rows !== null && <Alert kind="error">{error}</Alert>}
      {ok && <Alert kind="ok">{ok}</Alert>}
      {orphans.length > 0 && (
        <Alert kind="error">
          {orphans.length} flight{orphans.length === 1 ? '' : 's'} carr{orphans.length === 1 ? 'ies' : 'y'} a MAWB that no assignment explains,
          so no pre-alert was generated from it. Something wrote the column directly.
        </Alert>
      )}

      {creating && (
        <div className="card" data-testid="new-flight-form">
          <div className="card-head"><h3>Book a flight</h3><span className="label">No MAWB here</span></div>
          <div className="card-body">
            <p className="hint" style={{ marginBottom: 14 }}>
              A flight is booked first and gets its MAWB when the airline issues it. There is deliberately no MAWB
              field on this form: assigning one is what generates the pre-alert, so it is its own act with its own
              record, on the flight's own page.
            </p>
            <form className="stack" onSubmit={create}>
              <div className="grid3">
                <label className="field"><span>Flight number</span>
                  <input value={form.flight_number} data-testid="f-flight" required placeholder="AI-505"
                    onChange={(e) => setForm({ ...form, flight_number: e.target.value })} />
                </label>
                <label className="field"><span>Airline</span>
                  <select value={form.carrier_id} data-testid="f-carrier" onChange={(e) => setForm({ ...form, carrier_id: e.target.value })}>
                    <option value="">Not set</option>
                    {reference.carriers.map((c) => <option key={c.id} value={c.id}>{c.carrier_name}</option>)}
                  </select>
                </label>
                <label className="field"><span>Service</span>
                  <select value={form.mode} data-testid="f-mode" onChange={(e) => setForm({ ...form, mode: e.target.value })}>
                    <option value="air_a2a">Airport to airport</option>
                    <option value="air_d2d">Door to door</option>
                  </select>
                </label>
              </div>
              <div className="grid2">
                <label className="field"><span>From</span>
                  <select value={form.origin_location_id} data-testid="f-origin" onChange={(e) => setForm({ ...form, origin_location_id: e.target.value })}>
                    <option value="">Not set</option>
                    {reference.airports.map((a) => <option key={a.id} value={a.id}>{a.location_code} · {a.city_name}</option>)}
                  </select>
                </label>
                <label className="field"><span>To</span>
                  <select value={form.destination_location_id} data-testid="f-dest" onChange={(e) => setForm({ ...form, destination_location_id: e.target.value })}>
                    <option value="">Not set</option>
                    {reference.airports.map((a) => <option key={a.id} value={a.id}>{a.location_code} · {a.city_name}</option>)}
                  </select>
                </label>
              </div>
              <div className="grid2">
                <label className="field"><span>Scheduled departure</span>
                  <input type="datetime-local" value={form.etd} data-testid="f-etd" onChange={(e) => setForm({ ...form, etd: e.target.value })} />
                </label>
                <label className="field"><span>Scheduled arrival</span>
                  <input type="datetime-local" value={form.eta} data-testid="f-eta" onChange={(e) => setForm({ ...form, eta: e.target.value })} />
                </label>
              </div>
              <div className="inline">
                <button className="primary" type="submit" disabled={busy} data-testid="f-submit">{busy ? 'Booking…' : 'Book the flight'}</button>
                <button className="ghost small" type="button" onClick={() => setCreating(false)}>Cancel</button>
              </div>
            </form>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-head"><h3>Waiting for a MAWB</h3><span className="label">{waiting.length} flight{waiting.length === 1 ? '' : 's'}</span></div>
        {rows === null ? <LoadState what="the flights" error={error} onRetry={() => { setError(null); load(); }} />
          : waiting.length === 0 ? <div className="empty">Every flight on the board carries a MAWB.</div>
          : table(waiting, 'masters-waiting')}
      </div>

      <div className="card">
        <div className="card-head"><h3>MAWB assigned</h3><span className="label">{done.length} flight{done.length === 1 ? '' : 's'}</span></div>
        {rows === null ? <LoadState what="the flights" error={error} onRetry={() => { setError(null); load(); }} />
          : done.length === 0 ? <div className="empty">No flight carries a MAWB yet.</div>
          : table(done, 'masters-assigned')}
      </div>
    </>
  );
}
