/**
 * The customer portal shell · WEB-02 over the WEB-03 projection (go-live criterion 4).
 *
 * Five screens over one demo API session, all of them reading public.portal_* and nothing else:
 * the shipment board, one shipment, the request list, the request form, and the account's own
 * finance view (P4, ADR-015 §5 — sell-side only, and only issued). Sign-in is the demo
 * customer (coastal / portal), replaced by Makerkit email + MFA on landing (DEC-19).
 *
 * Calm control, from the customer's side: no refresh button anywhere, because the server refreshes
 * this customer's own slice of the projection on every read. The tone is the field app's —
 * consumer-grade tracking, documents one tap away, plain words — not the operator's console.
 */
import { useCallback, useEffect, useState } from 'react';
import '../ops/theme.css';
import './portal.css';
import {
  getMe, getReference, getShipment, onSessionExpired, signIn,
  type Me, type PortalDocument, type Reference, type Shipment, type Step, type BookingRequest,
} from './api';
import { Alert } from './ui';
import { AppShell, LoadState, TrizelLogo, DEMO_CONVENIENCE, BLANK_SEAT } from '../shell';
import { Finance } from './Finance';
import { Shipments } from './Shipments';
import { ShipmentDetail } from './ShipmentDetail';
import { Requests } from './Requests';
import { RequestForm } from './RequestForm';

type Detail = { shipment: Shipment; steps: Step[]; documents: PortalDocument[]; request: BookingRequest | null };
type View = { name: 'shipments' } | { name: 'shipment'; id: string } | { name: 'requests' }
  | { name: 'new' } | { name: 'account' };

/** The seat the sign-in form starts with: only on a dev or cockpit build (shell/demo.ts); a production bundle drops the literals. */
const DEMO_SEAT = DEMO_CONVENIENCE ? { username: 'coastal', password: 'portal' } : BLANK_SEAT;

export function App() {
  const [signedIn, setSignedIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [username, setUsername] = useState(DEMO_SEAT.username);
  const [password, setPassword] = useState(DEMO_SEAT.password);

  const [view, setView] = useState<View>({ name: 'shipments' });
  const [me, setMe] = useState<Me | null>(null);
  const [reference, setReference] = useState<Reference | null>(null);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  /** Why a first read failed. A failed read used to leave "Loading…" up for ever; now it says why and offers a retry. */
  const [loadErrors, setLoadErrors] = useState<{ me?: string; reference?: string; shipment?: string }>({});
  const [retryKey, setRetryKey] = useState(0);
  const retry = () => setRetryKey((k) => k + 1);
  const failure = (key: 'me' | 'reference' | 'shipment', e: unknown) =>
    setLoadErrors((prev) => ({ ...prev, [key]: String((e as Error).message ?? e) }));
  const cleared = (key: 'me' | 'reference' | 'shipment') =>
    setLoadErrors((prev) => (prev[key] === undefined ? prev : { ...prev, [key]: undefined }));

  const reload = useCallback(async () => {
    setRefreshKey((k) => k + 1);
    getMe().then((m) => { setMe(m); cleared('me'); }).catch(() => {});
  }, []);

  /** A session that dies mid-tab (refresh itself refused) bounces here rather than going silent. */
  useEffect(() => {
    onSessionExpired(() => { setSignedIn(false); setSignInError('Your session expired. Sign in again.'); });
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    getMe().then((m) => { setMe(m); cleared('me'); }).catch((e) => failure('me', e));
    getReference().then((r) => { setReference(r); cleared('reference'); }).catch((e) => failure('reference', e));
  }, [signedIn, retryKey]);

  useEffect(() => {
    if (view.name !== 'shipment') { setDetail(null); cleared('shipment'); return; }
    let stale = false;
    getShipment(view.id).then((d) => { if (!stale) { setDetail(d); cleared('shipment'); } })
      .catch((e) => { if (!stale) { setDetail(null); failure('shipment', e); } });
    return () => { stale = true; };
  }, [view, retryKey]);

  /** After Sign out has revoked the session on the server: forget everything this tab knew and show sign-in. */
  const signedOut = () => {
    setSignedIn(false); setSignInError(null); setView({ name: 'shipments' }); setMe(null); setReference(null);
    setDetail(null); setBanner(null); setLoadErrors({});
    setUsername(DEMO_SEAT.username); setPassword(DEMO_SEAT.password);
  };

  if (!signedIn) {
    return (
      <div className="shell">
        <main className="page" style={{ maxWidth: 380, marginTop: '12vh' }}>
          <div className="brand" style={{ marginBottom: 20 }}><TrizelLogo /> <span className="brand-sub">Customer portal</span></div>
          <div className="card"><div className="card-body">
            <h2 style={{ marginBottom: 4 }}>Sign in</h2>
            <p className="hint" style={{ marginBottom: 16 }}>Track your shipments and send a booking request.</p>
            {signInError && <Alert kind="error">{signInError}</Alert>}
            <form className="stack" style={{ gap: 12 }} onSubmit={async (e) => {
              e.preventDefault(); setSignInError(null);
              try { await signIn(username, password); setSignedIn(true); }
              catch (err) { setSignInError(String((err as Error).message)); }
            }}>
              <label className="field"><span>Username</span>
                <input value={username} onChange={(e) => setUsername(e.target.value)} data-testid="username" autoFocus />
              </label>
              <label className="field"><span>Password</span>
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="password" />
              </label>
              <button className="primary" type="submit" data-testid="signin">Sign in</button>
            </form>
          </div></div>
        </main>
      </div>
    );
  }

  const nav = (name: View['name'], label: string, count?: number) => (
    <button aria-current={view.name === name ? 'page' : undefined} data-testid={`nav-${name}`}
      onClick={() => { setBanner(null); setView({ name } as View); }}>
      {label}{count !== undefined && count > 0 && <span className="count">{count}</span>}
    </button>
  );

  return (
    <AppShell product="Customer portal" onSignedOut={signedOut}
      nav={<>
        {nav('shipments', 'Shipments', me?.counts.active)}
        {nav('requests', 'Requests', me?.counts.open_requests)}
        {nav('account', 'Account')}
        {nav('new', 'New request')}
      </>}>
      <main className="page">
        {banner && <Alert kind="ok">{banner}</Alert>}

        {view.name === 'shipments' && (
          <>
            <div className="portal-hero">
              <div>
                <h1>Your shipments</h1>
                <p>
                  {me
                    ? `${me.counts.active} on the move · ${me.counts.total} in total${me.carriers[0] ? ` · carried by ${me.carriers[0].carrier_name}` : ''}`
                    : loadErrors.me ? 'Your summary could not be loaded.' : 'Loading…'}
                </p>
              </div>
            </div>
            <Shipments refreshKey={refreshKey} onOpen={(id) => setView({ name: 'shipment', id })} />
          </>
        )}

        {view.name === 'shipment' && (detail
          ? <ShipmentDetail data={detail} onBack={() => setView({ name: 'shipments' })} />
          : <LoadState what="the shipment" error={loadErrors.shipment} onRetry={retry} />)}

        {view.name === 'account' && <Finance refreshKey={refreshKey} />}

        {view.name === 'requests' && (
          <Requests refreshKey={refreshKey} onNew={() => setView({ name: 'new' })}
            onOpenShipment={(id) => setView({ name: 'shipment', id })} />
        )}

        {view.name === 'new' && (reference
          ? <RequestForm reference={reference}
              onCancel={() => setView({ name: 'shipments' })}
              onSent={(ref) => {
                setBanner(`Request ${ref} is with the team. You will see it here as soon as it becomes a lorry receipt.`);
                reload();
                setView({ name: 'requests' });
              }} />
          : <LoadState what="the request form" error={loadErrors.reference} onRetry={retry} />)}
      </main>
    </AppShell>
  );
}
