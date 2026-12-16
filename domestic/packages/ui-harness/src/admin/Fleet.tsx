/**
 * AT-OPS-015 · the fleet · TRZ-FLT.
 *
 * Broekman cannot run a UAT if adding a driver requires an engineer. This is that screen, and it
 * is also the place where the thing nobody had written down becomes visible.
 *
 * ONE HUMAN, THREE ROWS. A driver who carries a handset is four rows in four tables:
 *   public.drivers               what they are to OPERATIONS  · printed on the lorry receipt
 *   public.field_personas        the demo HANDSET identity    · the OTP sign-in resolves this
 *   public.accounts_memberships  the AUTHORITY                · dom062 makes the persona its projection
 *   auth.users                   the login the other two hang off
 * Nothing joined the first to the other two before dom093. The driver table shows all three
 * answers in one row, on purpose: a screen that shows one of them and hides the rest is how a
 * person ends up half-deleted.
 *
 * THERE IS NO DELETE BUTTON, and that is the subject rather than an omission. A driver who has
 * carried a lorry receipt or signed a POD cannot be erased without leaving that history with no
 * name on it. The row shows exactly what would be orphaned, and offers deactivation instead —
 * which also retires the handset, because a retired driver whose app still signs in is the same
 * half-deleted person from the other direction.
 *
 * WHO MAY DO THIS. `reference_data.manage`, and the grant list was measured rather than trusted
 * (dom093 header): four roles, all inside the operator. The OPS DESK holds reference_data.VIEW and
 * not .manage, so it reads this screen and cannot write it — a founder decision the build states
 * rather than makes.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  ApiError, createDriver, createVehicle, getFleet, linkDriverLogin, setDriverActive,
  setVehicleActive, unlinkDriverLogin, updateDriver,
  type FleetDriver, type FleetPage, type FleetVehicle,
} from './api';
import { LoadState, useConfirm } from '../shell';

function Chip({ on, children }: { on: boolean; children: React.ReactNode }) {
  return <span className={`pill ${on ? 'on' : 'off'}`}>{children}</span>;
}

/** What a delete would orphan, spelled out rather than left as a foreign-key name. */
function History({ d }: { d: FleetDriver }) {
  if (d.history_total === 0) return <span className="muted">none yet</span>;
  const parts: string[] = [];
  if (d.lorry_receipts) parts.push(`${d.lorry_receipts} LR`);
  if (d.transport_legs) parts.push(`${d.transport_legs} legs`);
  if (d.documents_signed) parts.push(`${d.documents_signed} signed`);
  if (d.events_recorded) parts.push(`${d.events_recorded} events`);
  return <span className="mono">{parts.join(' · ')}</span>;
}

export function Fleet() {
  const [page, setPage] = useState<FleetPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [tab, setTab] = useState<'drivers' | 'vehicles'>('drivers');
  const [newDriver, setNewDriver] = useState({ full_name: '', phone: '', licence_number: '' });
  const [newVehicle, setNewVehicle] = useState({ vehicle_number: '', vehicle_type: '' });
  const [linking, setLinking] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ driver_id: string; full_name: string; phone: string; licence_number: string } | null>(null);

  const load = useCallback(async () => {
    try { setPage(await getFleet()); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const { run, dialog } = useConfirm();

  async function act(what: string, fn: () => Promise<unknown>) {
    try { await fn(); setError(null); setNote(what); await load(); }
    catch (e) { setNote(null); setError(e instanceof ApiError ? e.message : String(e)); }
  }

  /** The same act, but it first says in plain words what will change, and stays open (busy) until it has been sent. */
  const confirmed = (request: Parameters<typeof run>[0], what: string, fn: () => Promise<unknown>) =>
    run(request, () => act(what, fn));

  if (!page) return <LoadState what="the fleet" error={error} onRetry={() => { setError(null); load(); }} />;

  const may = page.can_manage;

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Fleet</h1>
          <p>
            The drivers and vehicles the operations desk picks from. A driver who carries the app is
            <b> three rows in three tables</b> — the operational record here, a handset identity, and a
            platform seat — and this page shows all three, because the disagreements between them are
            invisible everywhere else.
          </p>
        </div>
        {!may && (
          <span className="pill off" title="reference_data.manage">
            Read only · your role does not hold reference_data.manage
          </span>
        )}
      </div>

      {page.drift.length > 0 && (
        <div className="banner warn">
          <b>{page.drift.length} person(s) on this account are described by rows that do not agree.</b>{' '}
          {page.drift.map((x) => `${x.who} — ${x.problem}: ${x.detail}`).join(' ')}
        </div>
      )}

      <div className="tabs">
        <button className={tab === 'drivers' ? 'current' : ''} onClick={() => setTab('drivers')}>
          Drivers <span className="muted num">{page.drivers.length}</span>
        </button>
        <button className={tab === 'vehicles' ? 'current' : ''} onClick={() => setTab('vehicles')}>
          Vehicles <span className="muted num">{page.vehicles.length}</span>
        </button>
      </div>

      {error && <p className="error-line">{error}</p>}
      {note && <p className="muted">{note}</p>}

      {tab === 'drivers' && (
        <section className="card">
          <div className="card-head">
            <h3>Drivers</h3>
            <span className="muted num">{page.drivers.filter((d) => d.is_active).length} in service</span>
          </div>
          <div className="card-body">
            <table className="grid">
              <thead>
                <tr>
                  <th>Name</th><th>Phone (lorry receipt)</th><th>Licence</th>
                  <th>Seat</th><th>Handset</th><th>History</th><th>Status</th><th />
                </tr>
              </thead>
              <tbody>
                {page.drivers.map((d) => (
                  <tr key={d.driver_id} className={d.is_active ? undefined : 'held'}>
                    <td className="strong">
                      {d.full_name}
                      {d.problems.length > 0 && <div className="muted">{d.problems.join('; ')}</div>}
                    </td>
                    <td className="mono">{d.phone}</td>
                    <td className="mono">{d.licence_number ?? '·'}</td>
                    {/* accounts_memberships · the authority (dom062) */}
                    <td>{d.account_role
                      ? <span className="mono role-chip">{d.account_role}</span>
                      : <span className="muted">no seat · subcontracted</span>}</td>
                    {/* field_personas · the demo handset identity, and whether its number agrees */}
                    <td>
                      {d.persona
                        ? <>
                            <Chip on={!!d.persona_active}>{d.persona_active ? 'app enabled' : 'app retired'}</Chip>
                            {d.persona_phone && d.persona_phone !== d.phone &&
                              <div className="mono muted">signs in on {d.persona_phone}</div>}
                          </>
                        : <span className="muted">no app login</span>}
                    </td>
                    <td><History d={d} /></td>
                    <td><Chip on={d.is_active}>{d.is_active ? 'In service' : 'Out of service'}</Chip></td>
                    <td>
                      {may && (
                        <>
                          <button className="ghost" onClick={() => setEditing({
                            driver_id: d.driver_id, full_name: d.full_name, phone: d.phone,
                            licence_number: d.licence_number ?? '',
                          })}>Edit</button>{' '}
                          <button className="ghost"
                                  onClick={() => (d.is_active
                                    ? confirmed({
                                        title: `Take ${d.full_name} out of service?`,
                                        body: <p>{d.full_name} will no longer be offered when a driver is chosen for new work. Their past work stays on record, and you can return them to service here at any time.</p>,
                                        facts: [{ label: 'Driver', value: d.full_name }],
                                        confirmLabel: 'Take out of service', tone: 'danger',
                                      }, `${d.full_name} is now out of service.`, () => setDriverActive(d.driver_id, false))
                                    : act(`${d.full_name} is now in service.`, () => setDriverActive(d.driver_id, true)))}>
                            {d.is_active ? 'Take out of service' : 'Return to service'}
                          </button>{' '}
                          {d.user_id
                            ? <button className="ghost"
                                      onClick={() => confirmed({
                                        title: `Remove ${d.full_name}'s app login?`,
                                        body: <p>{d.full_name} will no longer be able to sign in to the field app as this driver until a login is given again. The driver record and everything already done on it stay as they are.</p>,
                                        facts: [{ label: 'Driver', value: d.full_name }],
                                        confirmLabel: 'Remove the app login', tone: 'danger',
                                      }, `${d.full_name} no longer has an app login.`, () => unlinkDriverLogin(d.driver_id))}>Remove app login</button>
                            : <button className="ghost" onClick={() => setLinking(d.driver_id)}>Give app login</button>}
                          {/* No delete button anywhere on this page. dom093's trigger refuses one at
                              the table too, so this is a statement of the rule and not the rule. */}
                          <div className="muted">
                            {d.may_delete ? 'never worked · deletable' : 'has history · cannot be erased'}
                          </div>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {linking && (
              <div className="card inline">
                <div className="card-head"><h4>Give this driver an app login</h4></div>
                <div className="card-body">
                  <p className="footnote">
                    One act, not three. It writes the driver record, the handset identity and the phone
                    number they sign in on together, or none of them. Only seats whose platform role
                    projects to the <span className="mono">driver</span> persona are offered — that list is
                    derived from the role, not typed here — and seating somebody in the first place is
                    the <b>People</b> screen.
                  </p>
                  <table className="grid">
                    <thead><tr><th>Person</th><th>Seat</th><th>Already a driver record?</th><th /></tr></thead>
                    <tbody>
                      {page.candidates.map((c) => (
                        <tr key={c.user_id}>
                          <td className="strong">{c.display_name}<div className="mono muted">{c.email}</div></td>
                          <td><span className="mono role-chip">{c.account_role}</span></td>
                          <td>{c.already_linked ? <span className="muted">yes · {c.linked_to}</span> : <span className="muted">no</span>}</td>
                          <td>
                            <button className="primary" disabled={c.already_linked}
                                    onClick={() => { const id = linking; setLinking(null);
                                      act(`${c.display_name} now signs in as the driver on that record.`,
                                          () => linkDriverLogin(id!, c.user_id)); }}>
                              Link
                            </button>
                          </td>
                        </tr>
                      ))}
                      {page.candidates.length === 0 &&
                        <tr><td colSpan={4} className="muted">Nobody on this account holds a role that presents the driver persona.</td></tr>}
                    </tbody>
                  </table>
                  <button className="ghost" onClick={() => setLinking(null)}>Cancel</button>
                </div>
              </div>
            )}

            {editing && (
              <div className="card inline">
                <div className="card-head"><h4>Edit driver</h4></div>
                <div className="card-body">
                  <label className="field"><span className="label">Name</span>
                    <input value={editing.full_name} onChange={(e) => setEditing({ ...editing, full_name: e.target.value })} /></label>
                  <label className="field"><span className="label">Phone</span>
                    <input value={editing.phone} onChange={(e) => setEditing({ ...editing, phone: e.target.value })} /></label>
                  <label className="field"><span className="label">Licence</span>
                    <input value={editing.licence_number} onChange={(e) => setEditing({ ...editing, licence_number: e.target.value })} /></label>
                  <p className="footnote">
                    Changing the phone number moves the handset number with it when this driver has a
                    login, because the lorry receipt prints one column and the sign-in resolves the other.
                  </p>
                  <button className="primary" onClick={() => { const e0 = editing; setEditing(null);
                    act(`${e0.full_name} updated.`, () => updateDriver(e0)); }}>Save</button>{' '}
                  <button className="ghost" onClick={() => setEditing(null)}>Cancel</button>
                </div>
              </div>
            )}

            {may && (
              <div className="card inline">
                <div className="card-head"><h4>Add a driver</h4></div>
                <div className="card-body">
                  <p className="footnote">
                    Without a login, which is the normal case: most drivers are subcontracted and never
                    hold an app account. Giving one the app is a separate act, above.
                  </p>
                  <label className="field"><span className="label">Name</span>
                    <input value={newDriver.full_name} onChange={(e) => setNewDriver({ ...newDriver, full_name: e.target.value })} /></label>
                  <label className="field"><span className="label">Phone</span>
                    <input value={newDriver.phone} onChange={(e) => setNewDriver({ ...newDriver, phone: e.target.value })} /></label>
                  <label className="field"><span className="label">Licence</span>
                    <input value={newDriver.licence_number} onChange={(e) => setNewDriver({ ...newDriver, licence_number: e.target.value })} /></label>
                  <button className="primary" onClick={() => act(`${newDriver.full_name} added.`, async () => {
                    await createDriver({ full_name: newDriver.full_name, phone: newDriver.phone,
                                         licence_number: newDriver.licence_number || undefined });
                    setNewDriver({ full_name: '', phone: '', licence_number: '' });
                  })}>Add driver</button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {tab === 'vehicles' && (
        <section className="card">
          <div className="card-head">
            <h3>Vehicles</h3>
            <span className="muted num">{page.vehicles.filter((v) => v.is_active).length} on the road</span>
          </div>
          <div className="card-body">
            <table className="grid">
              <thead><tr><th>Registration</th><th>Type</th><th>History</th><th>Status</th><th /></tr></thead>
              <tbody>
                {page.vehicles.map((v: FleetVehicle) => (
                  <tr key={v.vehicle_id} className={v.is_active ? undefined : 'held'}>
                    <td className="mono strong">{v.vehicle_number}</td>
                    <td>{v.vehicle_type ?? '·'}</td>
                    <td className="mono">{v.history_total === 0 ? <span className="muted">none yet</span>
                      : `${v.lorry_receipts} LR${v.transport_legs ? ` · ${v.transport_legs} legs` : ''}`}</td>
                    <td><Chip on={v.is_active}>{v.is_active ? 'On the road' : 'Off the road'}</Chip></td>
                    <td>
                      {may && (
                        <button className="ghost"
                                onClick={() => (v.is_active
                                  ? confirmed({
                                      title: `Take ${v.vehicle_number} off the road?`,
                                      body: <p>{v.vehicle_number} will no longer be offered when a vehicle is chosen for new work. Its past work stays on record, and you can put it back on the road here at any time.</p>,
                                      facts: [{ label: 'Vehicle', value: <span className="mono">{v.vehicle_number}</span> }],
                                      confirmLabel: 'Take off the road', tone: 'danger',
                                    }, `${v.vehicle_number} is now off the road.`, () => setVehicleActive(v.vehicle_id, false))
                                  : act(`${v.vehicle_number} is now on the road.`, () => setVehicleActive(v.vehicle_id, true)))}>
                          {v.is_active ? 'Take off the road' : 'Return to the road'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            {may && (
              <div className="card inline">
                <div className="card-head"><h4>Add a vehicle</h4></div>
                <div className="card-body">
                  <label className="field"><span className="label">Registration</span>
                    <input value={newVehicle.vehicle_number}
                           onChange={(e) => setNewVehicle({ ...newVehicle, vehicle_number: e.target.value })} /></label>
                  <label className="field"><span className="label">Type</span>
                    <input value={newVehicle.vehicle_type}
                           onChange={(e) => setNewVehicle({ ...newVehicle, vehicle_type: e.target.value })} /></label>
                  <p className="footnote">
                    Registrations are upper-cased on the way in: the registration is unique per account
                    and two spellings of one number are one lorry.
                  </p>
                  <button className="primary" onClick={() => act(`${newVehicle.vehicle_number.toUpperCase()} added.`, async () => {
                    await createVehicle({ vehicle_number: newVehicle.vehicle_number,
                                          vehicle_type: newVehicle.vehicle_type || undefined });
                    setNewVehicle({ vehicle_number: '', vehicle_type: '' });
                  })}>Add vehicle</button>
                </div>
              </div>
            )}
          </div>
        </section>
      )}
      {dialog}
    </>
  );
}
