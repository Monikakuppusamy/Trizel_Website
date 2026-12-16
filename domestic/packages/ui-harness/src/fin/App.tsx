/**
 * The finance desk shell · the accounts seat's place to work.
 *
 * Until this screen, the accounts seat had a sign-in, a reports view, and nowhere to work: raising
 * an invoice, issuing it, recording a receipt and raising a credit note were all proven by tests and
 * reachable only over HTTP. Everything here calls the same routes those tests call, as a real
 * authenticated session with RLS in force — no mock, no fixture layer.
 *
 * The shell owns two things the screens do not:
 *   · the session, and
 *   · the placeholder banner. Every document this desk produces carries invented supplier
 *     identifiers until the founder supplies Broekman's real GSTIN, PAN and CIN (docs/14 ASM-11).
 *     The banner is read from the server's own verdict, not from a constant here, and this screen
 *     has no control that clears it — that lives on the Settings screen, behind tenant_settings.manage.
 */
import { useCallback, useEffect, useState } from 'react';
import '../ops/theme.css';        // one brand system, shared with the ops desktop and the reports
import './fin.css';
import { ApiError, onSessionExpired, signIn, supplierIdentity, type SupplierIdentity } from './api';
import { Alert } from './ui';
import { AppShell, TrizelLogo, DEMO_CONVENIENCE, BLANK_SEAT, useReceivables } from '../shell';
import { Invoices } from './Invoices';
import { InvoiceDetail } from './InvoiceDetail';
import { ArRegister } from './ArRegister';
import { CreditNotes } from './CreditNotes';

type Tab = 'invoices' | 'ar' | 'credit-notes';

/**
 * The rail entry for the register. A tenant that keeps receivables elsewhere gets "Invoice submission" under its own
 * heading, and the "Receivables" and "AR register" wording is not shown at all. (A component, so it can read the
 * tenant switch from the shell, which the App itself sits outside of.)
 */
function ReceivablesNav({ current, onOpen }: { current: boolean; onOpen: () => void }) {
  const receivables = useReceivables();
  return (
    <>
      <div className="rail-heading">{receivables ? 'Receivables' : 'Tracking'}</div>
      <button className={`rail-item ${current ? 'current' : ''}`} aria-current={current ? 'page' : undefined}
              onClick={onOpen} data-testid="nav-ar">
        {receivables ? 'AR register' : 'Invoice submission'}
      </button>
    </>
  );
}

/** The seat the sign-in form starts with: only on a dev or cockpit build (shell/demo.ts); a production bundle drops the literals. */
const DEMO_SEAT = DEMO_CONVENIENCE ? { username: 'meena', password: 'invoice' } : BLANK_SEAT;

export function App() {
  const [signedIn, setSignedIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [username, setUsername] = useState(DEMO_SEAT.username);
  const [password, setPassword] = useState(DEMO_SEAT.password);

  const [tab, setTab] = useState<Tab>('invoices');
  const [openInvoice, setOpenInvoice] = useState<string | null>(null);
  const [creditAgainst, setCreditAgainst] = useState<string | null>(null);
  const [supplier, setSupplier] = useState<SupplierIdentity | null>(null);
  /** Bumped whenever an act changes money, so every screen re-reads rather than showing a stale total. */
  const [reloadKey, setReloadKey] = useState(0);
  const changed = useCallback(() => setReloadKey((k) => k + 1), []);

  /** A session that dies mid-tab (refresh itself refused) bounces here rather than going silent. */
  useEffect(() => {
    onSessionExpired(() => { setSignedIn(false); setSignInError('Your session expired. Sign in again.'); });
  }, []);

  useEffect(() => {
    if (!signedIn) return;
    supplierIdentity().then(setSupplier).catch(() => setSupplier(null));
  }, [signedIn]);

  /** After Sign out has revoked the session on the server: forget everything this tab knew and show sign-in. */
  const signedOut = () => {
    setSignedIn(false); setSignInError(null); setTab('invoices'); setOpenInvoice(null); setCreditAgainst(null); setSupplier(null);
    setUsername(DEMO_SEAT.username); setPassword(DEMO_SEAT.password);
  };

  async function onSignIn(e: React.FormEvent) {
    e.preventDefault();
    try { await signIn(username, password); setSignedIn(true); setSignInError(null); }
    catch (err) { setSignInError(err instanceof ApiError ? err.message : String(err)); }
  }

  if (!signedIn) {
    return (
      <div className="signin-shell">
        <form className="signin" onSubmit={onSignIn}>
          <div className="brand"><TrizelLogo /> <span className="brand-sub">Finance</span></div>
          <p className="signin-note">
            Demo sign-in. This desk is staff only — a customer principal is refused at the door by the
            server, not by this app.
          </p>
          <label className="field"><span>Username</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus data-testid="signin-username" /></label>
          <label className="field"><span>Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} data-testid="signin-password" /></label>
          {signInError && <Alert kind="error">{signInError}</Alert>}
          <button className="primary" type="submit" data-testid="signin-submit">Sign in</button>
        </form>
      </div>
    );
  }

  const showPlaceholder = supplier?.show_placeholder_banner ?? supplier?.is_placeholder ?? false;

  /* ONBOARDING §3: do not remove this banner, and do not "fix" it by typing a different
     invented number. Two conditions clear it, both from the Settings screen: the identifiers
     must be verified AND they must not be the seeded placeholders. */
  const placeholderBanner = showPlaceholder ? (
    <div className="placeholder-banner" role="alert" data-testid="placeholder-banner">
      <strong>Placeholder identity.</strong>
      <span>
        The supplier GSTIN, PAN and CIN on every document this desk produces are invented. Nothing
        printed from here is a valid tax invoice.
      </span>
      <span className="swap">Clears once Broekman's real GSTIN, PAN and CIN are loaded and confirmed.</span>
    </div>
  ) : null;

  return (
    <AppShell product="Finance" onSignedOut={signedOut} banner={placeholderBanner}>
      <div className="body">
        <nav className="rail" aria-label="Finance">
          <div className="rail-heading">Billing</div>
          <button className={`rail-item ${tab === 'invoices' && !openInvoice ? 'current' : ''}`}
                  aria-current={tab === 'invoices' && !openInvoice ? 'page' : undefined}
                  onClick={() => { setTab('invoices'); setOpenInvoice(null); }} data-testid="nav-invoices">
            Invoices
          </button>
          <button className={`rail-item ${tab === 'credit-notes' ? 'current' : ''}`}
                  aria-current={tab === 'credit-notes' ? 'page' : undefined}
                  onClick={() => { setTab('credit-notes'); setOpenInvoice(null); }} data-testid="nav-credit-notes">
            Credit notes
          </button>
          <ReceivablesNav current={tab === 'ar'} onOpen={() => { setTab('ar'); setOpenInvoice(null); }} />
        </nav>

        <main className="main">
          {tab === 'invoices' && openInvoice && (
            <InvoiceDetail
              invoiceId={openInvoice}
              onBack={() => setOpenInvoice(null)}
              onChanged={changed}
              onCreditNote={(id) => { setCreditAgainst(id); setOpenInvoice(null); setTab('credit-notes'); }}
            />
          )}
          {tab === 'invoices' && !openInvoice && (
            <Invoices onOpen={setOpenInvoice} reloadKey={reloadKey} />
          )}
          {tab === 'ar' && (
            <ArRegister reloadKey={reloadKey}
                        onOpenInvoice={(id) => { setTab('invoices'); setOpenInvoice(id); }} />
          )}
          {tab === 'credit-notes' && (
            <CreditNotes reloadKey={reloadKey} raiseAgainst={creditAgainst}
                         onRaiseHandled={() => setCreditAgainst(null)} onChanged={changed} />
          )}
        </main>
      </div>
    </AppShell>
  );
}
