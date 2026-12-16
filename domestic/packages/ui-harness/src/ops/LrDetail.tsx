/**
 * (d) LR detail · the nine sections of docs/01 §6.2 that have tables today, plus the event timeline.
 *
 * The timeline is `domain_events` for this LR, in order, with who did it and from where (web or the
 * field app). That is the audit spine docs/01 §6.1 asks for: "every transition must record timestamp,
 * actor and note" — read back here rather than reconstructed from status columns.
 */
import { useEffect, useState } from 'react';
import {
  getRating, sendCommand,
  type GrossProfit, type LrDetail as LrDetailShape, type LrRating, type RatingChargeLine, type RatingCostLine,
  type Reference, type TimelineEvent,
} from './api';
import { Alert, Badge, Ident, MODE, PAYMENT, StatusBadge, dateOf, dateTimeOf, statusText, type Tone } from './ui';
import { formatCell } from '../rpt/format';
import { useCanRunOps, useConfirm } from '../shell';
import { closeLr } from './ControlTower';
import { InsuranceCard } from './LrInsuranceCard';

/** Event names in the operator's language. Unknown types fall back to the raw name, never hidden. */
const EVENT_TEXT: Record<string, string> = {
  BOOKING_CREATED: 'Booking received',
  BOOKING_CONVERTED: 'Booking converted to this LR',
  LR_CREATED: 'LR created',
  LR_ASSIGNED: 'Driver assigned',
  VEHICLE_NUMBER_NOTIFICATION: 'Vehicle number sent to the customer',
  LR_LINKED_TO_MASTER: 'Put on a flight',
  PICKUP_COMPLETED: 'Picked up',
  CUSTOMER_REFS_UPDATED: 'Customer references updated',
  WEIGHT_UPDATED: 'Weight updated',
  TRUCK_DEPARTED: 'Truck left for the airport',
  AIRPORT_RECEIVED: 'Arrived at the airport',
  MAWB_ASSIGNED: 'MAWB assigned',
  PRE_ALERT_GENERATED: 'Pre-alert generated',
  FLIGHT_DEPARTED: 'Departed',
  FLIGHT_ARRIVED: 'Arrived at destination',
  DELIVERY_STARTED: 'Out for delivery',
  DELIVERY_COMPLETED: 'Delivered',
  POD_CAPTURED: 'POD photo taken',
  POD_RECEIVED: 'POD received',
  LR_CLOSED: 'Closed',
};

/** One line of plain detail per event, from its payload. Never a JSON dump on screen. */
function eventDetail(e: TimelineEvent): string | null {
  const p = e.payload ?? {};
  switch (e.event_type) {
    case 'LR_ASSIGNED': return `${p.driver_name ?? 'A driver'}, vehicle ${p.vehicle_number ?? '—'}${p.reassigned ? ' (changed)' : ''}`;
    case 'VEHICLE_NUMBER_NOTIFICATION': return `${p.vehicle_number ?? '—'} to ${p.customer_name ?? 'the customer'}`;
    case 'LR_LINKED_TO_MASTER': return p.rerouted ? `Moved from ${p.previous_flight_number ?? '—'} to ${p.flight_number ?? '—'}` : `Flight ${p.flight_number ?? '—'}`;
    case 'WEIGHT_UPDATED': return `${p.kg ?? '—'} kg from the ${p.source ?? '—'}${p.chargeable ? ` · chargeable ${p.chargeable} kg (divisor ${p.divisor})` : ''}`;
    case 'PICKUP_COMPLETED': return `${p.actual_pieces ?? '—'} pcs, ${p.actual_gross_weight ?? '—'} kg${p.picked_up_at ? ` · confirmed ${dateTimeOf(p.picked_up_at)}` : ''}`;
    case 'FLIGHT_DEPARTED': return `${p.flight_number ?? '—'}${p.mawb ? ` · MAWB ${p.mawb}` : ''}`;
    case 'FLIGHT_ARRIVED': return `${p.flight_number ?? '—'}`;
    case 'DELIVERY_COMPLETED': return `Received by ${p.recipient_name ?? '—'}`;
    case 'DELIVERY_STARTED': return p.driver_name ? `With ${p.driver_name}${p.vehicle_number ? ` (${p.vehicle_number})` : ''}` : null;
    case 'MAWB_ASSIGNED': return `MAWB ${p.mawb_number ?? '—'}`;
    case 'PRE_ALERT_GENERATED': return `MAWB ${p.mawb ?? '—'}`;
    case 'LR_CREATED': return p.lr_number ? `${p.lr_number}${p.booking_id ? ' from a booking' : ''}` : null;
    default: return typeof p.note === 'string' ? p.note : null;
  }
}

/* ───────────────────── TRZ-MONEY · AT-FIN-023 + AT-DECA-004 ─────────────────────
 * The money panel. Until wave 10 this screen had no reference to a charge line, a cost line or
 * gross profit anywhere in its 337 lines: the desk could move a shipment through twelve states
 * and never learn what it earned.
 *
 * Money is rendered through the REPORTS formatter (`formatCell`), the same one the finance desk
 * borrows, so a figure an operator reads here and the same figure in an exported report cannot
 * round or group differently. Paise are integers all the way down; the single division by 100
 * happens inside that formatter.
 *
 * AT-DECA-004 asks for "the auto-rated sell lines with their rate provenance", so PROVENANCE is a
 * column and not a tooltip. Three states, and the difference between them is the audit question
 * docs/01 §9 step 6 exists to answer:
 *   · auto-rated from an agreed card    → the card's own code, which nobody typed
 *   · overridden                        → the reason, which the CHECK constraint made mandatory
 *   · typed by hand                     → said plainly, because it is the one nobody approved
 */

/** `rate_line:<uuid>` is not provenance an operator can act on; the card's code is. */
function sellProvenance(l: RatingChargeLine): { text: string; tone: Tone; detail: string | null } {
  if (l.override_reason) return { text: 'Overridden', tone: 'warn', detail: l.override_reason };
  if (l.is_auto_rated && l.rate_card_code) {
    return { text: 'Rate card', tone: 'ok', detail: l.rate_card_name ? `${l.rate_card_code} · ${l.rate_card_name}` : l.rate_card_code };
  }
  if (l.is_auto_rated) {
    // Auto-rated but the source does not resolve to a live card: either a seeded fixture or a
    // card deleted since. Shown as what it is rather than dressed up as an agreed rate.
    return { text: 'Auto-rated', tone: 'info', detail: l.rate_source ?? null };
  }
  return { text: 'Typed by hand', tone: 'neutral', detail: l.rate_source && l.rate_source !== 'manual' ? l.rate_source : null };
}

function buyProvenance(l: RatingCostLine): { text: string; tone: Tone; detail: string | null } {
  if (l.override_reason) return { text: 'Overridden', tone: 'warn', detail: l.override_reason };
  if (l.is_auto_rated && l.vendor_rate_cost_code) {
    return { text: 'Vendor rate', tone: 'ok', detail: `${l.vendor_rate_cost_code}${l.vendor_rate_basis ? ` · ${l.vendor_rate_basis}` : ''}` };
  }
  if (l.is_auto_rated) return { text: 'Auto-rated', tone: 'info', detail: l.rate_source ?? null };
  return { text: 'Typed by hand', tone: 'neutral', detail: l.rate_source && l.rate_source !== 'manual' ? l.rate_source : null };
}

const rupees = (paise: number | null | undefined) => formatCell('amount_paise', paise);

/**
 * A negative margin is not a styling accident, so it is the one thing on this panel that is
 * allowed to be loud. `gp_pct` is null when revenue is zero — undefined, never 0%.
 */
function gpTone(gp: GrossProfit): Tone {
  if (gp.gross_profit_paise < 0) return 'error';
  if (gp.gp_pct !== null && gp.gp_pct < 10) return 'warn';
  return 'ok';
}

export function MoneyPanel({ lrId, statusKey }: { lrId: string; statusKey: string }) {
  const [rating, setRating] = useState<LrRating | null>(null);
  const [failed, setFailed] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    setFailed(null);
    // CLEARED FIRST, and on a money screen that is not a nicety. Without it, opening a second LR
    // leaves the previous shipment's revenue, cost and GP on screen under the NEW LR's number for
    // as long as the fetch takes - an operator reading a margin against the wrong consignment.
    // Found by re-reading this file rather than by a test: no `.tsx` here is type-checked and the
    // browser walkthrough opened one LR per session, so nothing would have caught it.
    setRating(null);
    getRating(lrId).then((r) => { if (live) setRating(r); }).catch((e) => { if (live) setFailed(String((e as Error).message)); });
    return () => { live = false; };
  }, [lrId, statusKey]);

  if (failed) {
    return (
      <div className="card" data-testid="money">
        <div className="card-head"><h3>What this shipment is worth</h3></div>
        <div className="card-body"><Alert kind="error">{failed}</Alert></div>
      </div>
    );
  }
  if (!rating) {
    return (
      <div className="card" data-testid="money">
        <div className="card-head"><h3>What this shipment is worth</h3></div>
        <div className="empty">Loading the priced lines…</div>
      </div>
    );
  }

  const charges = rating.charge_lines ?? [];
  const costs = rating.cost_lines ?? [];
  const gp = rating.gross_profit;

  return (
    <div className="card" data-testid="money">
      <div className="card-head">
        <h3>What this shipment is worth</h3>
        {gp
          ? <Badge tone={gpTone(gp)} title="Revenue less cost. Disbursements are pass-through and excluded from revenue.">
              <span data-testid="gp-headline">GP {rupees(gp.gross_profit_paise)}{gp.gp_pct === null ? '' : ` · ${gp.gp_pct.toFixed(1)}%`}</span>
            </Badge>
          : <span className="label" data-testid="gp-withheld">Gross profit not shown to this seat</span>}
      </div>

      {gp && (
        <div className="card-body" style={{ paddingBottom: 0 }}>
          <div className="kpis" style={{ marginBottom: 16 }}>
            <div className="kpi">
              <div className="kpi-value num" data-testid="money-revenue">{rupees(gp.revenue_paise)}</div>
              <div className="kpi-label">Revenue · {gp.sources.sell_lines} sell line{gp.sources.sell_lines === 1 ? '' : 's'}</div>
            </div>
            <div className="kpi">
              <div className="kpi-value num" data-testid="money-cost">{rupees(gp.cost_paise)}</div>
              <div className="kpi-label">Cost · {gp.sources.buy_lines} buy line{gp.sources.buy_lines === 1 ? '' : 's'}</div>
            </div>
            <div className="kpi">
              <div className={`kpi-value num${gp.gross_profit_paise < 0 ? '' : ' attention'}`}
                   style={gp.gross_profit_paise < 0 ? { color: 'var(--error)' } : undefined} data-testid="money-gp">
                {rupees(gp.gross_profit_paise)}
              </div>
              <div className="kpi-label">Gross profit · {gp.gp_pct === null ? 'no revenue, so no percentage' : `${gp.gp_pct.toFixed(1)}%`}</div>
            </div>
          </div>
          <p className="hint" style={{ marginBottom: 16 }}>
            Derived, never stored. {gp.sources.sell_auto_rated} of {gp.sources.sell_lines} sell line
            {gp.sources.sell_lines === 1 ? '' : 's'} and {gp.sources.buy_auto_rated} of {gp.sources.buy_lines} buy line
            {gp.sources.buy_lines === 1 ? '' : 's'} came from an agreed rate rather than a keyboard.
          </p>
        </div>
      )}

      {/* ── the sell side ── */}
      <div className="card-head" style={{ borderTop: '1px solid var(--border)' }}>
        <span className="label">Charges · what the customer is billed</span>
        {rating.sell_visible && <span className="hint" style={{ marginLeft: 'auto' }}>{charges.length} line{charges.length === 1 ? '' : 's'}</span>}
      </div>
      {!rating.sell_visible ? (
        <div className="empty" data-testid="sell-withheld">
          Charges are not shown to this seat.<br />
          <span className="hint">The field roles carry no money permission at all.</span>
        </div>
      ) : charges.length === 0 ? (
        <div className="empty" data-testid="sell-empty">Nothing priced yet. This LR has no charge lines.</div>
      ) : (
        <table data-testid="charge-lines">
          <thead>
            <tr>
              <th>#</th><th>Charge</th><th>Where the rate came from</th>
              <th className="t-num">Qty</th><th className="t-num">Rate</th><th className="t-num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {charges.map((l) => {
              const p = sellProvenance(l);
              return (
                <tr key={l.id} data-testid={`charge-${l.charge_code}`}>
                  <td className="hint num">{l.line_no}</td>
                  <td>
                    <Ident>{l.charge_code}</Ident>
                    <div className="hint">{l.description}{l.is_disbursement ? ' · disbursement, excluded from revenue' : ''}</div>
                  </td>
                  <td>
                    <Badge tone={p.tone}>{p.text}</Badge>
                    {p.detail && <div className="hint">{p.detail}</div>}
                  </td>
                  <td className="t-num num">{l.quantity} {l.unit.toLowerCase()}</td>
                  <td className="t-num num">{rupees(l.rate_paise)}</td>
                  <td className="t-num num" style={{ fontWeight: 600 }}>{rupees(l.amount_paise)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}

      {/* ── the buy side. docs/01 §10: internal to Broekman, never a customer's to see ── */}
      <div className="card-head" style={{ borderTop: '1px solid var(--border)' }}>
        <span className="label">Costs · what we pay out</span>
        {rating.cost_visible
          ? <span className="hint" style={{ marginLeft: 'auto' }}>{costs.length} line{costs.length === 1 ? '' : 's'} · internal only</span>
          : <span className="hint" style={{ marginLeft: 'auto' }}>internal only</span>}
      </div>
      {!rating.cost_visible ? (
        <div className="empty" data-testid="cost-withheld">
          Cost and gross profit are not shown to this seat.<br />
          <span className="hint">
            Buy-side figures need {rating.cost_permissions.map((perm, i) => (
              <span key={perm}>{i > 0 ? ' or ' : ''}<Ident>{perm}</Ident></span>
            ))} on this account. The server sent no cost at all, so nothing here is merely hidden.
          </span>
        </div>
      ) : costs.length === 0 ? (
        <div className="empty" data-testid="cost-empty">No costs recorded against this LR yet.</div>
      ) : (
        <table data-testid="cost-lines">
          <thead>
            <tr>
              <th>#</th><th>Cost</th><th>Vendor</th><th>Where the rate came from</th>
              <th className="t-num">Qty</th><th className="t-num">Rate</th><th className="t-num">Amount</th>
            </tr>
          </thead>
          <tbody>
            {costs.map((l) => {
              const p = buyProvenance(l);
              return (
                <tr key={l.id} data-testid={`cost-${l.cost_code}`}>
                  <td className="hint num">{l.line_no}</td>
                  <td>
                    <Ident>{l.cost_code}</Ident>
                    <div className="hint">{l.description}{l.is_late ? ' · arrived after invoicing' : ''}</div>
                  </td>
                  <td>
                    {l.vendor_name ?? '—'}
                    {l.vendor_code && <div className="hint"><Ident>{l.vendor_code}</Ident>{l.vendor_category ? ` · ${l.vendor_category.replace(/_/g, ' ')}` : ''}</div>}
                  </td>
                  <td>
                    <Badge tone={p.tone}>{p.text}</Badge>
                    {p.detail && <div className="hint">{p.detail}</div>}
                  </td>
                  <td className="t-num num">{l.quantity} {l.unit.toLowerCase()}</td>
                  <td className="t-num num">{rupees(l.rate_paise)}</td>
                  <td className="t-num num" style={{ fontWeight: 600 }}>{rupees(l.amount_paise)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </div>
  );
}

export function LrDetailScreen({ lr, reference, onBack, onChanged, onOpenLr }: {
  lr: LrDetailShape; reference: Reference; onBack: () => void;
  onChanged: (serverVersion?: number) => void; onOpenLr: (id: string) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [driverId, setDriverId] = useState('');
  const [vehicleId, setVehicleId] = useState('');
  const [linking, setLinking] = useState(false);
  const [flightId, setFlightId] = useState('');
  const { ask, dialog } = useConfirm();
  const can = useCanRunOps();

  const run = async (key: string, command: string, entityType: 'lr' | 'master_shipment', entityId: string, payload: Record<string, unknown> = {}, said?: string) => {
    setBusy(key); setError(null); setOk(null);
    try {
      const r = await sendCommand(command, entityType, entityId, payload);
      if (r.result === 'REJECTED') { setError(r.reason); return; }
      setOk(said ?? 'Done.');
      setAssigning(false); setLinking(false);
      onChanged((r as any).server_version);
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(null); }
  };

  // An action the server would refuse this role is not offered (GET /auth/me); the route still decides.
  const assignable = lr.status === 'draft' || lr.status === 'assigned';
  const linkable = ['draft', 'assigned', 'picked_up', 'in_transit_airport', 'at_airport'].includes(lr.status);
  const canAssign = assignable && can('AssignDriver');
  const canLink = linkable && can('LinkToMaster');
  const nextActionAll =
    lr.status === 'picked_up' ? { label: 'Truck left for the airport', command: 'DepartForAirport' }
    : lr.status === 'at_airport' ? { label: 'Mark departed', command: 'DepartAirport' }
    : lr.status === 'departed' ? { label: 'Mark arrived', command: 'ArriveDestination' }
    : lr.status === 'arrived' ? { label: 'Send out for delivery', command: 'DispatchForDelivery' }
    : lr.status === 'invoiced' ? { label: 'Close this LR', command: 'CloseLR' }
    : null;
  const nextAction = nextActionAll && can(nextActionAll.command) ? nextActionAll : null;
  /** This role could act on an LR in this state, but the server does not let it: say so rather than show nothing. */
  const roleBlocks = (nextActionAll !== null && nextAction === null) || (assignable && !canAssign) || (linkable && !canLink);

  return (
    <>
      <div className="page-head">
        <div>
          <button className="ghost small" onClick={onBack} style={{ marginBottom: 6, paddingLeft: 0 }}>← Back to the board</button>
          <h1><Ident>{lr.lr_number}</Ident></h1>
          <p>
            {lr.consignor_name} to {lr.consignee_name} · billed to {lr.customer_name ?? '—'} · raised {dateOf(lr.lr_date)}
          </p>
        </div>
        <div className="inline" style={{ marginLeft: 'auto' }}>
          <StatusBadge status={lr.status} />
          {lr.flight_number && <Badge tone="info"><span className="mono">{lr.flight_number}</span></Badge>}
        </div>
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {ok && <Alert kind="ok">{ok}</Alert>}

      <div className="detail">
        <div className="stack">

          <div className="card">
            <div className="card-head">
              <h3>What happens next</h3>
              <span className="label">This LR is {statusText(lr.status).toLowerCase()}</span>
            </div>
            <div className="card-body">
              <div className="row-actions">
                {nextAction && (
                  <button className="primary" data-testid={`next-${nextAction.command}`} disabled={busy === 'next'}
                    onClick={async () => {
                      if (nextAction.command === 'CloseLR' && !(await ask(closeLr(lr)))) return;
                      run('next', nextAction.command, 'lr', lr.id, {}, `${lr.lr_number} is now ${nextAction.command === 'CloseLR' ? 'closed' : 'moved on'}.`);
                    }}>
                    {busy === 'next' ? 'Working…' : nextAction.label}
                  </button>
                )}
                {canAssign && <button className="secondary" data-testid="open-assign" onClick={() => setAssigning(!assigning)}>
                  {lr.driver_name ? 'Change the driver' : 'Assign a driver'}
                </button>}
                {canLink && <button className="secondary" data-testid="open-link" onClick={() => setLinking(!linking)}>
                  {lr.flight_number ? 'Move to another flight' : 'Put on a flight'}
                </button>}
                {!nextAction && !canAssign && !canLink && (
                  <span className="hint">
                    {roleBlocks ? 'You can look at this LR, but your role does not move it on.'
                      : lr.status === 'pod_received' ? 'Waiting on Finance to raise the invoice.'
                      : lr.status === 'closed' ? 'This LR is finished.'
                      : lr.status === 'delivered' ? 'Waiting for the POD from the delivery team.'
                      : 'The field app moves this one next.'}
                  </span>
                )}
              </div>

              {assigning && (
                <div className="grid3" style={{ marginTop: 14, alignItems: 'end' }}>
                  <label className="field"><span>Driver</span>
                    <select value={driverId} onChange={(e) => setDriverId(e.target.value)} data-testid="assign-driver">
                      <option value="">Pick a driver</option>
                      {reference.drivers.map((d) => <option key={d.id} value={d.id}>{d.full_name}</option>)}
                    </select>
                  </label>
                  <label className="field"><span>Vehicle</span>
                    <select value={vehicleId} onChange={(e) => setVehicleId(e.target.value)} data-testid="assign-vehicle">
                      <option value="">Pick a vehicle</option>
                      {reference.vehicles.map((v) => <option key={v.id} value={v.id}>{v.vehicle_number}</option>)}
                    </select>
                  </label>
                  <button className="primary" data-testid="assign-confirm" disabled={!driverId || !vehicleId || busy === 'assign'}
                    onClick={() => run('assign', 'AssignDriver', 'lr', lr.id, { driver_id: driverId, vehicle_id: vehicleId },
                      'Driver assigned. The customer has been told the vehicle number.')}>
                    {busy === 'assign' ? 'Assigning…' : 'Assign'}
                  </button>
                </div>
              )}

              {linking && (
                <div className="grid2" style={{ marginTop: 14, alignItems: 'end' }}>
                  <label className="field"><span>Flight</span>
                    <select value={flightId} onChange={(e) => setFlightId(e.target.value)} data-testid="link-flight">
                      <option value="">Pick a flight</option>
                      {reference.flights.filter((f) => f.id !== lr.master_shipment_id).map((f) => (
                        <option key={f.id} value={f.id}>{f.flight_number} · {f.origin_code} → {f.dest_code}{f.mawb_number ? ` · MAWB ${f.mawb_number}` : ''}</option>
                      ))}
                    </select>
                  </label>
                  <button className="primary" data-testid="link-confirm" disabled={!flightId || busy === 'link'}
                    onClick={() => run('link', 'LinkToMaster', 'lr', lr.id, { master_shipment_id: flightId }, 'This LR is on the flight.')}>
                    {busy === 'link' ? 'Linking…' : 'Put it on this flight'}
                  </button>
                </div>
              )}
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h3>The shipment</h3></div>
            <div className="card-body">
              <div className="grid2" style={{ gap: 24 }}>
                <dl className="dl">
                  <dt>LR number</dt><dd><Ident>{lr.lr_number}</Ident></dd>
                  <dt>LR date</dt><dd>{dateOf(lr.lr_date)}</dd>
                  <dt>Service mode</dt><dd>{MODE[lr.mode] ?? lr.mode}</dd>
                  <dt>Payment</dt><dd>{PAYMENT[lr.payment_mode] ?? lr.payment_mode}</dd>
                  <dt>Route</dt><dd><Ident>{lr.origin_code ?? '—'} → {lr.dest_code ?? '—'}</Ident> <span className="hint">{lr.origin_city} to {lr.dest_city}</span></dd>
                  {/* F5, 24-25 Aug walkthrough: this used to key off booking_po_number, so a real
                      booking with no PO number yet (a phone call is a request, not a measurement -
                      see Take a booking's own hint) read as "Walk-in, no booking", which is false.
                      booking_id is what actually says whether a booking exists. */}
                  <dt>Booking</dt><dd>{lr.booking_id
                    ? <>{lr.booking_po_number ? <>PO <Ident>{lr.booking_po_number}</Ident> </> : 'No PO number yet '}
                        <span className="hint">({lr.booking_source === 'portal' ? 'from the portal' : 'taken by ops'})</span></>
                    : 'Walk-in, no booking'}</dd>
                </dl>
                <dl className="dl">
                  <dt>Flight</dt><dd>{lr.flight_number ? <Ident>{lr.flight_number}</Ident> : 'Not on a flight yet'}</dd>
                  <dt>MAWB</dt><dd>{lr.ms_mawb ? <Ident>{lr.ms_mawb}</Ident> : 'Not assigned'}</dd>
                  <dt>Driver</dt><dd>{lr.driver_name ?? 'Not assigned'}{lr.driver_phone ? <span className="hint"> · {lr.driver_phone}</span> : null}</dd>
                  <dt>Vehicle</dt><dd>{lr.vehicle_number ? <Ident>{lr.vehicle_number}</Ident> : 'Not assigned'}</dd>
                  <dt>Pickup planned</dt><dd>{dateOf(lr.pickup_date)}</dd>
                  <dt>Pickup confirmed</dt><dd>{lr.picked_up_at ? dateTimeOf(lr.picked_up_at) : 'Not yet'}</dd>
                  {/* REQ-PLT-06: shown only when a value was actually captured - the form only
                      offers this field for customers configured for it (lr.sfr_field.enabled). */}
                  {lr.sfr_number && <><dt>SFR number</dt><dd><Ident>{lr.sfr_number}</Ident></dd></>}
                </dl>
              </div>
            </div>
          </div>

          <MoneyPanel lrId={lr.id} statusKey={`${lr.status}:${lr.timeline.length}:${lr.chargeable_weight ?? ''}`} />

          <div className="card">
            <div className="card-head"><h3>Parties</h3></div>
            <div className="card-body">
              <div className="grid2" style={{ gap: 24 }}>
                <div>
                  <span className="label">Consignor</span>
                  <dl className="dl" style={{ marginTop: 8 }}>
                    <dt>Name</dt><dd>{lr.consignor_name}</dd>
                    <dt>Address</dt><dd>{lr.consignor_address ?? '—'}</dd>
                    <dt>PIN</dt><dd><Ident>{lr.consignor_pin ?? '—'}</Ident></dd>
                    <dt>GSTIN</dt><dd><Ident>{lr.consignor_gstin ?? '—'}</Ident></dd>
                  </dl>
                </div>
                <div>
                  <span className="label">Consignee</span>
                  <dl className="dl" style={{ marginTop: 8 }}>
                    <dt>Name</dt><dd>{lr.consignee_name}</dd>
                    <dt>Address</dt><dd>{lr.consignee_address ?? '—'}</dd>
                    <dt>PIN</dt><dd><Ident>{lr.consignee_pin ?? '—'}</Ident></dd>
                    <dt>GSTIN</dt><dd><Ident>{lr.consignee_gstin ?? '—'}</Ident></dd>
                  </dl>
                </div>
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-head"><h3>Cargo</h3><span className="label">{lr.commodity ?? '—'}</span></div>
            <table>
              <thead><tr><th>Weight</th><th className="t-num">Declared</th><th className="t-num">At pickup</th><th className="t-num">At the airport</th><th className="t-num">Airline confirmed</th><th className="t-num">Chargeable</th></tr></thead>
              <tbody>
                <tr>
                  <td>Gross kg</td>
                  <td className="t-num num">{lr.gross_weight_declared ?? '—'}</td>
                  <td className="t-num num">{lr.gross_weight_actual ?? '—'}</td>
                  <td className="t-num num">{lr.airport_weight ?? '—'}</td>
                  <td className="t-num num">{lr.airline_confirmed_weight ?? '—'}</td>
                  <td className="t-num num" style={{ fontWeight: 600 }}>{lr.chargeable_weight ?? '—'}</td>
                </tr>
              </tbody>
            </table>
            {lr.packages.length > 0 && (
              <table>
                <thead><tr><th>Packages</th><th className="t-num">Pieces</th><th className="t-num">L cm</th><th className="t-num">B cm</th><th className="t-num">H cm</th></tr></thead>
                <tbody>
                  {lr.packages.map((p, i) => (
                    <tr key={i}>
                      <td>{p.packaging ?? 'Package'}</td>
                      <td className="t-num num">{p.pieces}</td>
                      <td className="t-num num">{p.length_cm}</td>
                      <td className="t-num num">{p.breadth_cm}</td>
                      <td className="t-num num">{p.height_cm}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <div className="card">
            <div className="card-head"><h3>Customer references</h3></div>
            {lr.refs.length === 0 ? <div className="empty">None captured yet.</div> : (
              <table>
                <thead><tr><th>Customer invoice</th><th>E-Way Bill</th><th>Parts</th><th>Captured</th></tr></thead>
                <tbody>
                  {lr.refs.map((r, i) => (
                    <tr key={i}>
                      <td><Ident>{r.customer_invoice_number ?? '—'}</Ident></td>
                      <td><Ident>{r.e_way_bill_number ?? '—'}</Ident></td>
                      <td>
                        {r.part_numbers.length === 0 ? '—' : r.part_numbers.map((p, j) => (
                          <div key={j}><Ident>{p}</Ident> <span className="hint">× {r.quantities[j] ?? '—'}</span></div>
                        ))}
                      </td>
                      <td className="hint">{dateTimeOf(r.captured_at)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>

          <InsuranceCard lr={lr} />

          {lr.documents.length > 0 && (
            <div className="card">
              <div className="card-head"><h3>Documents</h3></div>
              <table>
                <thead><tr><th>Kind</th><th className="t-num">Size</th><th>Taken</th><th>Device</th></tr></thead>
                <tbody>
                  {lr.documents.map((d) => (
                    <tr key={d.id}>
                      <td>{d.kind === 'pod_photo' ? 'POD photo' : d.kind}</td>
                      <td className="t-num num">{Math.round(d.byte_size / 1024)} KB</td>
                      <td>{dateTimeOf(d.captured_at)}</td>
                      <td className="hint mono">{d.device_id ? d.device_id.slice(0, 8) : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="card" data-testid="timeline">
          <div className="card-head">
            <h3>What has happened</h3>
            <span className="label">{lr.timeline.length} entries</span>
          </div>
          <div className="card-body">
            <div className="timeline">
              {lr.timeline.map((e) => (
                <div className="tl-item" key={e.id} data-testid={`event-${e.event_type}`}>
                  <span className={`tl-dot ${e.source}`} />
                  <div className="tl-head">
                    <span className="tl-type">{EVENT_TEXT[e.event_type] ?? e.event_type}</span>
                    <span className="tl-when">{dateTimeOf(e.occurred_at)}</span>
                    <Badge tone={e.source === 'mobile' ? 'ok' : 'neutral'}>{e.source === 'mobile' ? 'Field app' : e.source === 'web' ? 'Desk' : 'System'}</Badge>
                  </div>
                  {eventDetail(e) && <div className="tl-note">{eventDetail(e)}</div>}
                  {e.actor_name && <div className="hint">{e.actor_name}</div>}
                </div>
              ))}
            </div>
            <p className="hint" style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
              Every step is kept with its time and who did it. Corrections are added as new entries; nothing here is rewritten.
            </p>
          </div>
        </div>
      </div>
      {dialog}
    </>
  );
}
