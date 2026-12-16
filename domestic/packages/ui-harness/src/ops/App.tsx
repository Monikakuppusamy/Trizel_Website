/**
 * The ops desktop shell · WEB-01 operations portal (docs/15 rows 1, 2, 12, criterion G1).
 *
 * Screens over one API session: the control tower, the booking inbox, take a booking, the draft LR form,
 * the LR detail and the master shipments.
 *
 * TRZ-335 · sign-in is the platform's: the person's Trizel account (Supabase Auth), with the authenticator
 * code when their account has one, then the company if they work for more than one. The API decides the
 * seat from their own memberships. A build without the platform's public values (VITE_SUPABASE_URL,
 * VITE_SUPABASE_ANON_KEY) keeps the demo persona sign-in, which only an API in demo mode accepts (TRZ-322).
 *
 * Calm control: the shell polls the change feed and refreshes what is on screen, so nothing here
 * ever asks the operator to reload. The field app's own commands land on the board within seconds
 * of the driver syncing, without anyone pressing anything.
 */
import { useCallback, useEffect, useState } from 'react';
import './theme.css';
import { getBoard, getLr, getMaster, onSessionExpired, signIn, type Board, type Booking, type LrDetail, type MasterDetail, type Reference, getReference } from './api';
import { Alert, LiveDot, useLiveRefresh } from './ui';
import {
  AppShell, LoadState, TrizelLogo, DEMO_CONVENIENCE, BLANK_SEAT,
  platformSignInAvailable, signInWithPlatform, submitAuthenticatorCode, chooseCompany, companiesOnOffer, signOut,
  endSessionOnPageHide,
  type PlatformStep, type Seat,
} from '../shell';
import { ControlTower } from './ControlTower';
import { BookingInbox } from './BookingInbox';
import { DraftLrForm } from './DraftLrForm';
import { LrDetailScreen } from './LrDetail';
import { MasterShipments } from './MasterShipments';
import { MasterDetailScreen } from './MasterDetail';
import { NewBooking } from './NewBooking';

type View =
  | { name: 'board' }
  | { name: 'bookings' }
  | { name: 'takebooking' }
  | { name: 'draft'; booking: Booking | null }
  | { name: 'lr'; id: string }
  | { name: 'masters' }
  | { name: 'master'; id: string };

/** The seat the sign-in form starts with: only on a dev or cockpit build (shell/demo.ts); a production bundle drops the literals. */
const DEMO_SEAT = DEMO_CONVENIENCE ? { username: 'priya', password: 'ops' } : BLANK_SEAT;

/** TRZ-335 · decided once per page: this build signs in through the platform, or (no platform values) with a demo seat. */
const PLATFORM = platformSignInAvailable();

/** "lsp_operations_manager" → "Lsp operations manager": the picker shows the role, never a raw key with underscores. */
const roleWords = (role: string) => {
  const s = role.replace(/_/g, ' ').trim();
  return s ? s[0]!.toUpperCase() + s.slice(1) : '';
};

export function App() {
  const [signedIn, setSignedIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [username, setUsername] = useState(DEMO_SEAT.username);
  const [password, setPassword] = useState(DEMO_SEAT.password);
  /** TRZ-335 · where a platform sign-in stands: the password form, the authenticator code, or the company choice. */
  const [stage, setStage] = useState<'credentials' | 'authenticator' | 'company'>('credentials');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [seats, setSeats] = useState<Seat[]>([]);
  const [busy, setBusy] = useState(false);

  const [view, setView] = useState<View>({ name: 'board' });
  const [board, setBoard] = useState<Board | null>(null);
  const [reference, setReference] = useState<Reference | null>(null);
  const [lr, setLr] = useState<LrDetail | null>(null);
  const [master, setMaster] = useState<MasterDetail | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [banner, setBanner] = useState<string | null>(null);
  /** Why a first read failed. A failed read used to leave "Loading…" on screen for ever; now it says why and offers a retry. */
  const [loadErrors, setLoadErrors] = useState<{ board?: string; reference?: string; lr?: string; master?: string }>({});
  const [retryKey, setRetryKey] = useState(0);
  const failure = (key: 'board' | 'reference' | 'lr' | 'master', e: unknown) =>
    setLoadErrors((prev) => ({ ...prev, [key]: String((e as Error).message ?? e) }));
  const cleared = (key: 'board' | 'reference' | 'lr' | 'master') =>
    setLoadErrors((prev) => (prev[key] === undefined ? prev : { ...prev, [key]: undefined }));

  const loadBoard = useCallback(async () => {
    try { setBoard(await getBoard()); cleared('board'); } catch (e) { failure('board', e); }
  }, []);
  const reload = useCallback(async () => {
    await loadBoard();
    setRefreshKey((k) => k + 1);
    setLr((current) => { if (current) getLr(current.id).then(setLr).catch(() => {}); return current; });
    setMaster((current) => { if (current) getMaster(current.id).then(setMaster).catch(() => {}); return current; });
  }, [loadBoard]);

  const { checking, lastCheck, syncTo } = useLiveRefresh(board?.head_seq ?? null, reload);

  /** A session that dies mid-tab (refresh itself refused) bounces here rather than going silent. */
  useEffect(() => {
    onSessionExpired(() => {
      setSignedIn(false); setStage('credentials'); setSeats([]); setCode(''); setPassword(DEMO_SEAT.password);
      setSignInError('Your session expired. Sign in again.');
    });
  }, []);

  /** A reload or a closed tab ends the sign-in at the server too, not only in this tab's memory. */
  useEffect(() => endSessionOnPageHide(), []);

  useEffect(() => {
    if (!signedIn) return;
    getReference().then((r) => { setReference(r); cleared('reference'); }).catch((e) => failure('reference', e));
    loadBoard();
  }, [signedIn, loadBoard, retryKey]);

  useEffect(() => {
    if (view.name !== 'lr') { setLr(null); cleared('lr'); return; }
    getLr(view.id).then((d) => { setLr(d); cleared('lr'); }).catch((e) => { setLr(null); failure('lr', e); });
  }, [view, retryKey]);

  useEffect(() => {
    if (view.name !== 'master') { setMaster(null); cleared('master'); return; }
    getMaster(view.id).then((d) => { setMaster(d); cleared('master'); }).catch((e) => { setMaster(null); failure('master', e); });
  }, [view, retryKey]);

  const retry = () => setRetryKey((k) => k + 1);

  /** After Sign out has revoked the session on the server: forget everything this tab knew and show sign-in. */
  const forgetScreens = () => {
    setView({ name: 'board' }); setBoard(null); setReference(null);
    setLr(null); setMaster(null); setBanner(null); setLoadErrors({});
  };
  const signedOut = () => {
    setSignedIn(false); setSignInError(null); forgetScreens();
    setUsername(DEMO_SEAT.username); setPassword(DEMO_SEAT.password);
    setStage('credentials'); setSeats([]); setCode('');
  };

  /** TRZ-335 · move the platform sign-in on to whatever the server says comes next. */
  const settle = (next: PlatformStep) => {
    // Every step reaching here comes after a password Supabase accepted: the authenticator and company steps do not
    // need it, so it is not kept in state while the person finishes them.
    setCode(''); setPassword('');
    if (next.step === 'signed_in') { setStage('credentials'); setSignedIn(true); return; }
    if (next.step === 'authenticator') { setStage('authenticator'); return; }
    setSeats(next.seats); setStage('company');
  };
  /** Run one sign-in step, showing its refusal in plain words. A refusal that ended the session returns to the form. */
  const attempt = async (run: () => Promise<PlatformStep>) => {
    setSignInError(null); setBusy(true);
    try { settle(await run()); }
    catch (err) {
      setSignInError(String((err as Error).message));
      // A wrong authenticator code leaves the half-finished sign-in alive: stay and let them type the next code.
      // Anything else either never signed in or has already been signed out (session.ts ends it on every refusal).
      const codeRefused = (err as Error).name === 'PlatformAuthError' && stage === 'authenticator';
      if (!codeRefused) { setStage('credentials'); setSeats([]); setCode(''); setPassword(''); }
    }
    finally { setBusy(false); }
  };
  /** "Use another account": end this half-finished sign-in at Supabase and start again. */
  const startOver = async () => {
    setBusy(true);
    await signOut();
    setBusy(false); setSignInError(null); setStage('credentials'); setSeats([]); setCode(''); setPassword('');
  };
  /** "Switch company": keep the sign-in, drop everything this tab loaded for the old company, and choose again. */
  const switchCompany = () => {
    const offered = companiesOnOffer();
    if (offered.length < 2) return;
    forgetScreens(); setSignedIn(false); setSignInError(null); setSeats(offered); setStage('company');
  };

  /** After our own command: skip the cursor past it, then reload what is on screen. */
  const changed = useCallback((serverVersion?: number) => {
    if (typeof serverVersion === 'number') syncTo(serverVersion);
    reload();
  }, [reload, syncTo]);

  if (!signedIn && PLATFORM) {
    return (
      <div className="shell">
        <main className="page" style={{ maxWidth: 420, marginTop: '12vh' }}>
          <div className="brand" style={{ marginBottom: 20 }}><TrizelLogo /> <span className="brand-sub">Operations</span></div>
          <div className="card"><div className="card-body" data-testid="platform-signin">
            {stage === 'credentials' && (<>
              <h2 style={{ marginBottom: 4 }}>Sign in</h2>
              <p className="hint" style={{ marginBottom: 16 }}>Use your Trizel account, the same email and password as the Trizel web app.</p>
              {signInError && <Alert kind="error">{signInError}</Alert>}
              <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void attempt(() => signInWithPlatform(email, password)); }}>
                <label className="field"><span>Email</span>
                  <input type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} data-testid="email" autoFocus required />
                </label>
                <label className="field"><span>Password</span>
                  <input type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="password" required />
                </label>
                <button className="primary" type="submit" disabled={busy} data-testid="signin">{busy ? 'Signing in…' : 'Sign in'}</button>
              </form>
            </>)}

            {stage === 'authenticator' && (<>
              <h2 style={{ marginBottom: 4 }}>Enter your authenticator code</h2>
              <p className="hint" style={{ marginBottom: 16 }}>Your account is protected by an authenticator app. Enter the six-digit code it shows now.</p>
              {signInError && <Alert kind="error">{signInError}</Alert>}
              <form className="stack" style={{ gap: 12 }} onSubmit={(e) => { e.preventDefault(); void attempt(() => submitAuthenticatorCode(code)); }}>
                <label className="field"><span>Code</span>
                  <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} value={code}
                    onChange={(e) => setCode(e.target.value)} data-testid="mfa-code" autoFocus required />
                </label>
                <button className="primary" type="submit" disabled={busy} data-testid="mfa-verify">{busy ? 'Checking…' : 'Continue'}</button>
                <button className="secondary" type="button" disabled={busy} onClick={() => void startOver()} data-testid="start-over">Use another account</button>
              </form>
            </>)}

            {stage === 'company' && (<>
              <h2 style={{ marginBottom: 4 }}>Choose a company</h2>
              <p className="hint" style={{ marginBottom: 16 }}>You work for more than one company. This desk works for one at a time; you can switch from your account menu.</p>
              {signInError && <Alert kind="error">{signInError}</Alert>}
              <div className="stack" style={{ gap: 8 }} role="list" data-testid="company-list">
                {seats.map((s) => (
                  <button key={s.account_id} type="button" className="secondary" role="listitem" disabled={busy}
                    style={{ textAlign: 'left', display: 'flex', flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}
                    onClick={() => void attempt(() => chooseCompany(s.account_id))} data-testid={`company-${s.account_id}`}>
                    <strong>{s.company}</strong>
                    {s.role && <span className="hint">{roleWords(s.role)}</span>}
                  </button>
                ))}
              </div>
              <button className="secondary" type="button" style={{ marginTop: 16 }} disabled={busy} onClick={() => void startOver()} data-testid="start-over">Use another account</button>
            </>)}
          </div></div>
        </main>
      </div>
    );
  }

  if (!signedIn) {
    return (
      <div className="shell">
        <main className="page" style={{ maxWidth: 380, marginTop: '12vh' }}>
          <div className="brand" style={{ marginBottom: 20 }}><TrizelLogo /> <span className="brand-sub">Operations</span></div>
          <div className="card"><div className="card-body">
            <h2 style={{ marginBottom: 4 }}>Sign in</h2>
            <p className="hint" style={{ marginBottom: 16 }}>Demo sign-in for the operations desk.</p>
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
    <button aria-current={view.name === name ? 'page' : undefined}
      data-testid={`nav-${name}`}
      onClick={() => setView(name === 'draft' ? { name: 'draft', booking: null } : { name } as View)}>
      {label}{count !== undefined && count > 0 && <span className="count">{count}</span>}
    </button>
  );

  return (
    <AppShell product="Operations" onSignedOut={signedOut}
      tools={companiesOnOffer().length > 1
        ? ({ close }) => (
          <button type="button" className="menu-item" role="menuitem" data-testid="switch-company"
            onClick={() => { close(); switchCompany(); }}>Switch company</button>
        )
        : undefined}
      nav={<>
        {nav('board', 'Control tower')}
        {nav('bookings', 'Bookings', board?.kpis.bookings_waiting)}
        {/* These two stay visible to every role on purpose: ops-booking-capture.spec.ts signs in as a driver and
            reaches the booking form to prove the REFUSAL comes from the server, not from a hidden menu item.
            Buttons that act on a record are hidden for roles the server refuses; the doors are left open. */}
        {nav('takebooking', 'Take a booking')}
        {nav('masters', 'Master shipments')}
        {nav('draft', 'New LR')}
      </>}>
      <main className="page">
        {banner && <Alert kind="ok">{banner}</Alert>}

        {view.name === 'board' && (board
          ? <ControlTower board={board} live={{ checking, lastCheck }}
              onOpenLr={(id) => setView({ name: 'lr', id })}
              onOpenBookings={() => setView({ name: 'bookings' })}
              onChanged={changed} />
          : <LoadState what="the board" error={loadErrors.board} onRetry={() => loadBoard()} />)}

        {view.name === 'bookings' && (
          <BookingInbox refreshKey={refreshKey} onChanged={() => changed()}
            onConvert={(booking) => { setBanner(null); setView({ name: 'draft', booking }); }}
            onOpenLr={(id) => setView({ name: 'lr', id })} />
        )}

        {/* AT-DECA-002 · the phone-in booking. CreateBooking has had a server handler since wave 1
            and no way for an operator to reach it; most Broekman bookings arrive by telephone. */}
        {view.name === 'takebooking' && (reference
          ? <NewBooking reference={reference}
              onCancel={() => setView({ name: 'bookings' })}
              onCreated={(_id, customerName) => {
                setBanner(`Booking recorded for ${customerName}. It is in the inbox, waiting to become an LR.`);
                changed();
                setView({ name: 'bookings' });
              }} />
          : <LoadState what="the booking form" error={loadErrors.reference} onRetry={retry} />)}

        {view.name === 'draft' && (reference
          ? <DraftLrForm booking={view.booking} reference={reference}
              onCancel={() => setView(view.booking ? { name: 'bookings' } : { name: 'board' })}
              onCreated={(lrId, lrNumber, assigned) => {
                setBanner(`${lrNumber} created${assigned ? ' and assigned. The customer has been told the vehicle number.' : ' as a draft.'}`);
                changed();
                setView({ name: 'lr', id: lrId });
              }} />
          : <LoadState what="the LR form" error={loadErrors.reference} onRetry={retry} />)}

        {view.name === 'masters' && (reference
          ? <MasterShipments reference={reference} refreshKey={refreshKey}
              onOpen={(id) => { setBanner(null); setView({ name: 'master', id }); }}
              onChanged={changed} />
          : <LoadState what="the flights" error={loadErrors.reference} onRetry={retry} />)}

        {view.name === 'master' && (master
          ? <MasterDetailScreen ms={master} onChanged={changed}
              onBack={() => { setBanner(null); setView({ name: 'masters' }); }}
              onOpenLr={(id) => setView({ name: 'lr', id })} />
          : <LoadState what="the flight" error={loadErrors.master} onRetry={retry} />)}

        {view.name === 'lr' && (lr && reference
          ? <LrDetailScreen lr={lr} reference={reference} onChanged={changed}
              onBack={() => { setBanner(null); setView({ name: 'board' }); }}
              onOpenLr={(id) => setView({ name: 'lr', id })} />
          : <LoadState what="the LR" error={loadErrors.lr ?? loadErrors.reference} onRetry={retry} />)}
      </main>
    </AppShell>
  );
}
