/**
 * (c) Master shipment board · the control tower.
 *
 * The thesis is calm control (22-Aug decision): exceptions come to the operator, healthy shipments
 * stay quiet, and there is no refresh button — the page keeps itself current from the change feed.
 *
 * Left: today's flights as rows, the LRs riding each one as status chips inside it.
 * Right: "Needs a decision", fed by /ops/board exceptions (weight variance, POD overdue, bookings
 * waiting) computed from tenant-configured thresholds — not numbers compiled into this screen.
 * Top: the KPI strip.
 *
 * Every action on this screen is one of the ops commands; nothing here writes to a table directly.
 */
import { useState } from 'react';
import { sendCommand, type Board, type BoardFlight, type BoardLr } from './api';
import { Alert, Badge, Ident, LiveDot, StatusBadge, agoOf, dateOf, statusTone, timeOf } from './ui';
import { useCanRunOps, useConfirm, type ConfirmRequest } from '../shell';

type RunFn = (key: string, command: string, entityType: 'lr' | 'master_shipment', entityId: string,
  payload?: Record<string, unknown>, request?: ConfirmRequest) => Promise<void>;

/** What the operator can do next for an LR in this state, named as an action not a state change. */
function nextActions(lr: BoardLr): Array<{ label: string; command: string; payload?: Record<string, unknown> }> {
  switch (lr.status) {
    case 'picked_up':        return [{ label: 'Left for the airport', command: 'DepartForAirport' }];
    case 'at_airport':       return [{ label: 'Mark departed', command: 'DepartAirport' }];
    case 'departed':         return [{ label: 'Mark arrived', command: 'ArriveDestination' }];
    case 'arrived':          return [{ label: 'Send out for delivery', command: 'DispatchForDelivery' }];
    case 'invoiced':         return [{ label: 'Close', command: 'CloseLR' }];
    default:                 return [];
  }
}

export function ControlTower({ board, onOpenLr, onOpenBookings, onChanged, live }: {
  board: Board;
  onOpenLr: (lrId: string) => void;
  onOpenBookings: () => void;
  onChanged: (serverVersion?: number) => void;
  live: { checking: boolean; lastCheck: Date | null };
}) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set(board.flights.filter((f) => f.is_today).map((f) => f.id)));
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const { ask, dialog } = useConfirm();
  const can = useCanRunOps();

  const toggle = (id: string) => setExpanded((prev) => {
    const next = new Set(prev);
    next.has(id) ? next.delete(id) : next.add(id);
    return next;
  });

  const run = async (key: string, command: string, entityType: 'lr' | 'master_shipment', entityId: string, payload: Record<string, unknown> = {}) => {
    setBusy(key); setError(null); setNote(null);
    try {
      const r = await sendCommand(command, entityType, entityId, payload);
      if (r.result === 'REJECTED') { setError(r.reason); return; }
      if (command === 'DepartAirport' && entityType === 'master_shipment') {
        const moved = (r as any).moved as string[]; const skipped = (r as any).skipped as Array<{ lr_number: string; status: string }>;
        setNote(`${moved.length} ${moved.length === 1 ? 'LR is' : 'LRs are'} away on ${(r as any).flight_number}.` +
          (skipped.length ? ` ${skipped.map((s) => `${s.lr_number} is still ${s.status}`).join('; ')}.` : ''));
      }
      onChanged((r as any).server_version);
    } catch (e) { setError(String((e as Error).message)); }
    finally { setBusy(null); }
  };

  /** The same call, but it stops to ask first when the act cannot be taken back (see ../shell/ConfirmDialog). */
  const runAsking: RunFn = async (key, command, entityType, entityId, payload, request) => {
    if (request && !(await ask(request))) return;
    return run(key, command, entityType, entityId, payload);
  };

  const flagged = new Set(board.exceptions.filter((e) => e.lr_id).map((e) => e.lr_id!));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Control tower</h1>
          <p>Today's flights and everything riding on them. Anything that needs you is on the right.</p>
        </div>
        <LiveDot checking={live.checking} lastCheck={live.lastCheck} />
      </div>

      {error && <Alert kind="error">{error}</Alert>}
      {note && <Alert kind="ok">{note}</Alert>}

      <div className="kpis" data-testid="kpis">
        <Kpi value={board.kpis.flights_today} label="Flights today" />
        <Kpi value={board.kpis.active_lrs} label="LRs in progress" />
        <Kpi value={board.kpis.bookings_waiting} label="Bookings to convert" attention={board.kpis.bookings_waiting > 0} />
        <Kpi value={board.kpis.pod_pending} label="PODs overdue" attention={board.kpis.pod_pending > 0} />
        <Kpi value={board.kpis.needs_decision} label="Needs a decision" attention={board.kpis.needs_decision > 0} />
      </div>

      <div className="board">
        <div>
          {board.flights.length === 0 && <div className="card"><div className="empty">No flights are open.</div></div>}
          {board.flights.map((f) => (
            <Flight key={f.id} flight={f} open={expanded.has(f.id)} onToggle={() => toggle(f.id)}
              flagged={flagged} onOpenLr={onOpenLr} busy={busy} run={runAsking} can={can} />
          ))}

          {board.unassigned_lrs.length > 0 && (
            <div className="card" style={{ marginTop: 12 }} data-testid="unassigned">
              <div className="card-head">
                <h3>Not on a flight yet</h3>
                <span className="label">{board.unassigned_lrs.length} LRs</span>
              </div>
              <div className="flight-lrs" style={{ border: 'none' }}>
                {board.unassigned_lrs.map((lr) => (
                  <LrChip key={lr.id} lr={lr} flagged={flagged.has(lr.id)} onOpen={() => onOpenLr(lr.id)} busy={busy} run={runAsking} can={can} />
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="card rail" data-testid="decisions-rail">
          <div className="card-head">
            <h3>Needs a decision</h3>
            <span className="label">{board.exceptions.length}</span>
          </div>
          {board.exceptions.length === 0 ? (
            <div className="rail-quiet">
              <span className="big">✓</span>
              Nothing needs you right now.
            </div>
          ) : board.exceptions.map((e, i) => (
            <div className="rail-item" key={i} data-testid={`exception-${e.kind}-${i}`}>
              <div className="rail-row">
                <span className="stripe" style={{ background: e.severity === 'critical' ? 'var(--error)' : e.severity === 'warn' ? 'var(--warn)' : 'var(--trizel-blue)' }} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <h4>{e.title}</h4>
                  <p>{e.detail}</p>
                  <div className="row-actions" style={{ marginTop: 8 }}>
                    {e.lr_id && <button className="ghost small" onClick={() => onOpenLr(e.lr_id!)}>Open the LR</button>}
                    {e.booking_id && <button className="ghost small" onClick={onOpenBookings}>Open the booking</button>}
                    <span className="hint" style={{ alignSelf: 'center' }}>{agoOf(e.since)}</span>
                  </div>
                </div>
              </div>
            </div>
          ))}
          <div className="rail-item">
            <p className="hint">
              Thresholds: weight difference over {board.thresholds.weight_variance_pct}% ·
              POD over {board.thresholds.pod_pending_hours} h ·
              booking waiting over {board.thresholds.booking_waiting_hours} h.
              <br />Set per tenant, not per screen.
            </p>
          </div>
        </div>
      </div>
      {dialog}
    </>
  );
}

const Kpi = ({ value, label, attention }: { value: number; label: string; attention?: boolean }) => (
  <div className="kpi">
    <div className={`kpi-value${attention ? ' attention' : ''}`}>{value}</div>
    <div className="kpi-label">{label}</div>
  </div>
);

/** The question asked before a whole flight's LRs are moved in one click. Names the LRs that will move and the ones that will not. */
function flightMove(flight: BoardFlight, from: 'at_airport' | 'departed', to: 'Departed' | 'Arrived'): ConfirmRequest {
  const moving = flight.lrs.filter((l) => l.status === from);
  const staying = flight.lrs.filter((l) => l.status !== from);
  const word = to.toLowerCase();
  return {
    title: `Mark ${flight.flight_number ?? 'this flight'} as ${word}?`,
    body: (
      <>
        <p>
          This moves <strong>{moving.length} LR{moving.length === 1 ? '' : 's'}</strong> from {from === 'at_airport' ? 'At airport' : 'Departed'} to <strong>{to}</strong> in one step
          and records the {to === 'Departed' ? 'departure' : 'arrival'} time as now. Every LR listed below moves together.
        </p>
        <p>There is no step back from this screen.</p>
      </>
    ),
    facts: [
      { label: 'Flight', value: <span className="mono">{flight.flight_number ?? 'No flight number'} · {flight.origin_code} to {flight.dest_code}</span> },
      { label: `LRs that will be marked ${word}`, value: <span className="mono">{moving.map((l) => l.lr_number).join(', ')}</span> },
      ...(staying.length > 0 ? [{ label: 'LRs that will not move', value: <span className="mono">{staying.map((l) => `${l.lr_number} (${l.status.replace(/_/g, ' ')})`).join(', ')}</span> }] : []),
    ],
    confirmLabel: `Mark ${moving.length} LR${moving.length === 1 ? '' : 's'} ${word}`,
  };
}

function Flight({ flight, open, onToggle, flagged, onOpenLr, busy, run, can }: {
  flight: BoardFlight; open: boolean; onToggle: () => void; flagged: Set<string>;
  onOpenLr: (id: string) => void; busy: string | null;
  run: RunFn; can: (command: string) => boolean;
}) {
  const readyToDepart = flight.lrs.filter((l) => l.status === 'at_airport').length;
  const readyToArrive = flight.lrs.filter((l) => l.status === 'departed').length;
  return (
    <div className="flight" data-testid={`flight-${flight.flight_number}`}>
      <div className="flight-head" onClick={onToggle} role="button" tabIndex={0}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onToggle(); } }}>
        <div className="flight-route">
          <Ident>{flight.flight_number ?? 'No flight number'}</Ident>
          <span className="flight-arrow">·</span>
          <Ident>{flight.origin_code} → {flight.dest_code}</Ident>
          <span className="flight-arrow">·</span>
          <span className="hint" title="Job number: the reference vendors quote">Job <span className="mono">{flight.job_number}</span></span>
        </div>
        {flight.mawb_number
          ? <Badge tone="info" title="Master air waybill">MAWB <span className="mono">{flight.mawb_number}</span></Badge>
          : <Badge tone="warn">No MAWB yet</Badge>}
        {flight.is_today && <Badge>Today</Badge>}
        <div className="flight-meta">
          <span><b className="num">{flight.lr_count}</b> LRs</span>
          <span><b className="num">{flight.pieces}</b> pcs</span>
          <span><b className="num">{flight.weight_kg}</b> kg</span>
          <span>{flight.atd ? <>Left {timeOf(flight.atd)}</> : flight.etd ? <>Leaves {timeOf(flight.etd)}</> : '—'}</span>
          <span aria-hidden style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform var(--motion)', color: 'var(--text-tertiary)' }}>›</span>
        </div>
      </div>
      {open && (
        <>
          <div className="flight-lrs">
            {flight.lrs.length === 0 ? <span className="hint">No LRs on this flight yet.</span>
              : flight.lrs.map((lr) => (
                <LrChip key={lr.id} lr={lr} flagged={flagged.has(lr.id)} onOpen={() => onOpenLr(lr.id)} busy={busy} run={run} can={can} />
              ))}
          </div>
          {((readyToDepart > 0 && can('DepartAirport')) || (readyToArrive > 0 && can('ArriveDestination'))) && (
            <div className="flight-lrs" style={{ background: 'var(--white)', justifyContent: 'flex-end' }}>
              {readyToDepart > 0 && can('DepartAirport') && (
                <button className="primary small" data-testid={`depart-flight-${flight.flight_number}`}
                  disabled={busy === `ms-${flight.id}`}
                  onClick={() => run(`ms-${flight.id}`, 'DepartAirport', 'master_shipment', flight.id, {}, flightMove(flight, 'at_airport', 'Departed'))}>
                  {busy === `ms-${flight.id}` ? 'Working…' : `Mark the whole flight departed (${readyToDepart})`}
                </button>
              )}
              {readyToArrive > 0 && can('ArriveDestination') && (
                <button className="secondary small" data-testid={`arrive-flight-${flight.flight_number}`}
                  disabled={busy === `ms-a-${flight.id}`}
                  onClick={() => run(`ms-a-${flight.id}`, 'ArriveDestination', 'master_shipment', flight.id, {}, flightMove(flight, 'departed', 'Arrived'))}>
                  {busy === `ms-a-${flight.id}` ? 'Working…' : `Mark the whole flight arrived (${readyToArrive})`}
                </button>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Closing is terminal: the state machine has no step out of `closed`. */
export const closeLr = (lr: { lr_number: string; consignor_name?: string; consignee_name?: string }): ConfirmRequest => ({
  title: `Close ${lr.lr_number}?`,
  body: <p>Closing finishes this LR. It leaves the board and no further step can be recorded on it from this screen.</p>,
  facts: [
    { label: 'LR', value: <span className="mono">{lr.lr_number}</span> },
    ...(lr.consignor_name && lr.consignee_name ? [{ label: 'Shipment', value: `${lr.consignor_name} to ${lr.consignee_name}` }] : []),
  ],
  confirmLabel: 'Close this LR',
  irreversible: true,
});

function LrChip({ lr, flagged, onOpen, busy, run, can }: {
  lr: BoardLr; flagged: boolean; onOpen: () => void; busy: string | null;
  run: RunFn; can: (command: string) => boolean;
}) {
  // Hide an action the server would refuse this role (GET /auth/me). The route still decides.
  const actions = nextActions(lr).filter((a) => can(a.command));
  return (
    <span className={`lr-chip${flagged ? ' flagged' : ''}`} data-testid={`lr-chip-${lr.lr_number}`}>
      <button className="ghost small" style={{ padding: 0 }} onClick={onOpen} title={`${lr.consignor_name} to ${lr.consignee_name}`}>
        <Ident>{lr.lr_number}</Ident>
      </button>
      <StatusBadge status={lr.status} />
      {flagged && <span title="This LR is in the decisions list" style={{ color: 'var(--warn)' }}>●</span>}
      {actions.map((a) => (
        <button key={a.command} className="ghost small" disabled={busy === `${lr.id}-${a.command}`}
          data-testid={`action-${lr.lr_number}-${a.command}`}
          onClick={() => run(`${lr.id}-${a.command}`, a.command, 'lr', lr.id, a.payload, a.command === 'CloseLR' ? closeLr(lr) : undefined)}>
          {busy === `${lr.id}-${a.command}` ? '…' : a.label}
        </button>
      ))}
    </span>
  );
}
