/**
 * P2 · live shipment tracking · the customer's board.
 *
 * Every active and historical shipment, each row answering the only question a customer has when
 * they open this page: where is it, and what happens next. Consumer-grade, in plain words: the row
 * shows the milestone the shipment has reached and the one after it, never a status enum and never
 * an internal event name.
 *
 * No refresh button. The server refreshes this customer's own slice of the projection on every
 * read, so the board is current whenever it is looked at (ADR-012 §6).
 */
import { useEffect, useState } from 'react';
import { getShipments, type Shipment } from './api';
import { Alert, Ident, JourneyLine, StatusBadge } from './ui';
import { LoadState } from '../shell';

type Scope = 'all' | 'active' | 'past';

export function Shipments({ onOpen, refreshKey }: { onOpen: (id: string) => void; refreshKey: number }) {
  const [scope, setScope] = useState<Scope>('active');
  const [query, setQuery] = useState('');
  const [rows, setRows] = useState<Shipment[] | null>(null);
  const [counts, setCounts] = useState<Record<Scope, number>>({ all: 0, active: 0, past: 0 });
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let stale = false;
    setError(null);
    getShipments(scope, query)
      .then((r) => { if (!stale) setRows(r.shipments); })
      .catch((e) => { if (!stale) setError(String((e as Error).message)); });
    return () => { stale = true; };
  }, [scope, query, refreshKey, tries]);

  // the tab counts are the unfiltered totals, so searching never makes a tab look empty
  useEffect(() => {
    let stale = false;
    getShipments('all', '').then((r) => {
      if (stale) return;
      setCounts({ all: r.shipments.length, active: r.shipments.filter((s) => s.is_active).length, past: r.shipments.filter((s) => !s.is_active).length });
    }).catch(() => {});
    return () => { stale = true; };
  }, [refreshKey]);

  const tab = (name: Scope, label: string) => (
    <button aria-current={scope === name ? 'page' : undefined} data-testid={`tab-${name}`} onClick={() => setScope(name)}>
      {label}<span className="count">{counts[name]}</span>
    </button>
  );

  return (
    <>
      <div className="tabs">
        {tab('active', 'On the move')}
        {tab('past', 'Delivered')}
        {tab('all', 'Everything')}
      </div>

      <label className="field search">
        <span>Search</span>
        <input
          value={query} data-testid="search" placeholder="LR number, air waybill, PO or consignee"
          onChange={(e) => setQuery(e.target.value)} />
      </label>

      {error && rows !== null && <Alert kind="error">{error}</Alert>}

      {rows === null && <LoadState what="your shipments" error={error} onRetry={() => setTries((t) => t + 1)} />}
      {rows?.length === 0 && (
        <div className="quiet" data-testid="empty">
          {query ? `Nothing matches “${query}”.` : scope === 'past' ? 'Nothing delivered yet.' : 'Nothing on the move right now.'}
        </div>
      )}

      <div className="ship-list">
        {rows?.map((s) => (
          <button key={s.id} className="ship" data-testid={`ship-${s.lr_number}`} onClick={() => onOpen(s.id)}>
            <div>
              <div className="ship-top">
                <Ident>{s.lr_number}</Ident>
                <span className="ship-route">
                  <Ident>{s.origin_code ?? '—'}</Ident><span className="arrow">→</span><Ident>{s.destination_code ?? '—'}</Ident>
                  <span>{s.consignee_name}</span>
                </span>
              </div>
              <div className="ship-meta">
                {s.pieces != null && <span>{s.pieces} {s.pieces === 1 ? 'piece' : 'pieces'}</span>}
                {s.chargeable_weight_kg != null
                  ? <span>{Number(s.chargeable_weight_kg)} kg chargeable</span>
                  : s.declared_weight_kg != null && <span>{Number(s.declared_weight_kg)} kg declared</span>}
                {s.flight_number && <span>Flight <Ident>{s.flight_number}</Ident></span>}
                {s.mawb_number && <span>AWB <Ident>{s.mawb_number}</Ident></span>}
                {s.po_number && <span>PO {s.po_number}</span>}
              </div>
            </div>
            <div className="ship-right">
              <StatusBadge shipment={s} />
              <span className={`ship-docs${s.documents_ready > 0 ? ' ready' : ''}`}>
                {s.documents_ready > 0 ? `${s.documents_ready} document${s.documents_ready === 1 ? '' : 's'}` : 'No documents yet'}
              </span>
            </div>
            <JourneyLine shipment={s} />
          </button>
        ))}
      </div>
    </>
  );
}
