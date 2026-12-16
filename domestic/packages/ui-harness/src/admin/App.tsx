/**
 * The administration shell · TRZ-PLT.
 *
 * Five screens, all of them things Broekman has to be able to do themselves or the system is one we
 * administer for them — and all five are equally what TENANT TWO does on day one:
 *   Roles          AT-PLT-009 · the permission matrix, and who on this account holds what
 *   Reference      AT-PLTX-005 / AT-WEBQ-013 · airports, cities, states, charge codes + SAC, brackets
 *   Notifications  AT-SVC-010 · every event x channel x recipient, per customer
 *   Vendors        AT-COM-006 · the partner network, by category, with validity windows
 *   Settings       AT-PLTX-008 · every registered configuration key, and the supplier's own identity
 *
 * The shell shows, permanently, WHAT THE SESSION IS ACCORDING TO THE PLATFORM: the role, and
 * whether the demo persona agrees with it. That is not decoration. Until this lane, the demo
 * persona was the only authority in the system and the platform role was decorative; showing both
 * with an explicit "agrees" is how a person can see which one is now deciding.
 */
import { useCallback, useEffect, useState } from 'react';
import '../ops/theme.css';          // one brand system, shared with the ops desktop and the reports
import './admin.css';
import { ApiError, onSessionExpired, signIn, whoami, type WhoAmI } from './api';
import { AppShell, TrizelLogo, DEMO_CONVENIENCE, BLANK_SEAT } from '../shell';
import { Roles } from './Roles';
import { Members } from './Members';
import { Reference } from './Reference';
import { Notifications } from './Notifications';
import { Vendors } from './Vendors';
import { Customers } from './Customers';   // TRZ-CUS · AT-COM-002 / AT-COM-003
import { Settings } from './Settings';
import { Fleet } from './Fleet';

type Tab = 'customers' | 'fleet' | 'members' | 'notifications' | 'reference' | 'roles' | 'settings' | 'vendors';

type Section = 'People and access' | 'Master data' | 'Configuration';

const TABS: Array<{ key: Tab; label: string; needs: string[]; atomic: string; section: Section }> = [
  { key: 'roles',         label: 'Roles',         needs: [],                                          atomic: 'AT-PLT-009', section: 'People and access' },
  { key: 'members',       label: 'People',         needs: ['members.manage', 'roles.manage'],           atomic: 'AT-PLT-013', section: 'People and access' },
  { key: 'customers',     label: 'Customers',      needs: ['customers.view', 'customers.manage'],       atomic: 'AT-COM-002 · AT-COM-003', section: 'Master data' },
  { key: 'reference',     label: 'Reference data', needs: ['reference_data.view', 'reference_data.manage'], atomic: 'AT-PLTX-005 · AT-WEBQ-013', section: 'Master data' },
  { key: 'notifications', label: 'Notifications',  needs: ['notifications.view', 'notifications.manage'],   atomic: 'AT-SVC-010', section: 'Configuration' },
  { key: 'vendors',       label: 'Vendors',        needs: ['vendors.view', 'vendors.manage', 'partners.manage'], atomic: 'AT-COM-006', section: 'Master data' },
  // `reference_data.*` and not `settings.manage`: ten roles hold the latter, including `vendor` and
  // `subcontractor`. Reading the fleet is .view (eight roles, all inside the operator); WRITING it
  // is .manage (four), which is why the tab opens for the ops desk and its buttons do not.
  { key: 'fleet',         label: 'Fleet',          needs: ['reference_data.view', 'reference_data.manage'],  atomic: 'AT-OPS-015', section: 'Master data' },
  // `tenant_settings.manage` and not `settings.manage`: ten roles hold the latter, including
  // `vendor` and `subcontractor`, so a tab gated on it would be management-only in name only.
  { key: 'settings',      label: 'Settings',       needs: ['tenant_settings.manage'],                              atomic: 'AT-PLTX-008', section: 'Configuration' },
];

/** The rail's three groups, in the order a new administrator reaches for them. */
const SECTIONS: Section[] = ['People and access', 'Master data', 'Configuration'];

/** The seat the sign-in form starts with: only on a dev or cockpit build (shell/demo.ts); a production bundle drops the literals. */
const DEMO_SEAT = DEMO_CONVENIENCE ? { username: 'deepa', password: 'board' } : BLANK_SEAT;

export function App() {
  const [signedIn, setSignedIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [username, setUsername] = useState(DEMO_SEAT.username);
  const [password, setPassword] = useState(DEMO_SEAT.password);
  const [me, setMe] = useState<WhoAmI | null>(null);
  const [tab, setTab] = useState<Tab>('roles');

  const load = useCallback(async () => {
    try { setMe(await whoami()); } catch { /* the tab itself will report */ }
  }, []);
  useEffect(() => { if (signedIn) load(); }, [signedIn, load]);

  /** A session that dies mid-tab (refresh itself refused) bounces here rather than going silent. */
  useEffect(() => {
    onSessionExpired(() => { setSignedIn(false); setSignInError('Your session expired. Sign in again.'); });
  }, []);

  /** After Sign out has revoked the session on the server: forget everything this tab knew and show sign-in. */
  const signedOut = () => {
    setSignedIn(false); setSignInError(null); setMe(null); setTab('roles');
    setUsername(DEMO_SEAT.username); setPassword(DEMO_SEAT.password);
  };

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    try { await signIn(username, password); setSignedIn(true); setSignInError(null); }
    catch (err) { setSignInError(err instanceof ApiError ? err.message : String(err)); }
  }

  if (!signedIn) {
    return (
      <div className="signin-shell">
        <form className="signin" onSubmit={submit}>
          <div className="brand"><TrizelLogo /> <span className="brand-sub">Administration</span></div>
          <label className="field"><span className="label">User</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></label>
          <label className="field"><span className="label">Secret</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {signInError && <p className="error-line">{signInError}</p>}
          <button className="primary" type="submit">Sign in</button>
          {/* Seat names and secrets are printed only on a development or cockpit build (shell/demo.ts). */}
          {DEMO_CONVENIENCE && (
            <p className="signin-note">
              Demo sign-in. Seats: <span className="mono">deepa/board</span> (management),{' '}
              <span className="mono">raghav/ledger</span> (accounts), <span className="mono">priya/ops</span>{' '}
              (operations), <span className="mono">ravi/pickup</span> (driver).
            </p>
          )}
        </form>
      </div>
    );
  }

  const perms = me?.platform?.permissions ?? [];
  const may = (needs: string[]) => needs.length === 0 || needs.some((p) => perms.includes(p));

  const rail = SECTIONS.map((section) => (
    <div className="shell-rail-group" key={section}>
      <div className="shell-rail-heading">{section}</div>
      {TABS.filter((t) => t.section === section).map((t) => {
        const allowed = may(t.needs);
        return (
          <button key={t.key} type="button" className="shell-rail-item" onClick={() => setTab(t.key)}
                  aria-current={tab === t.key ? 'page' : undefined}
                  disabled={!allowed} data-testid={`admin-nav-${t.key}`}
                  title={allowed ? undefined : `Your role does not hold ${t.needs.join(' or ')}`}>
            {t.label}
            {!allowed && <span className="rail-note">Restricted</span>}
          </button>
        );
      })}
    </div>
  ));

  /* The session, as the PLATFORM sees it. `demo_persona` is what field_personas said at sign-in;
     `account_role` is what accounts_memberships says. They are two answers to one question, and this
     lane made the second one the authority, so the profile panel shows whether they agree. */
  const profileRows: Array<[string, React.ReactNode]> = me
    ? [['Role check', me.agrees ? 'Confirmed' : 'Mismatch: tell your administrator']]
    : [];

  return (
    <AppShell product="Administration" onSignedOut={signedOut} rail={rail} profileRows={profileRows}
      banner={
        /* null means this seat may not ask for the census at all (dom114), which is not the same as
           an empty one, so no banner rather than a reassuring one. */
        me && me.drift_on_this_account !== null && me.drift_on_this_account.length > 0 ? (
          <div className="banner warn">
            <b>{me.drift_on_this_account.length} seat(s) on this account do not rest on a platform role.</b>{' '}
            Their authorisation still comes from the demo table, and the Supabase Auth swap would break them:{' '}
            {me.drift_on_this_account.map((d) => `${d.display_name} (${d.problem})`).join('; ')}
          </div>
        ) : null
      }>
      <main className="page">
        {tab === 'roles' && <Roles me={me} />}
        {tab === 'members' && <Members />}
        {tab === 'customers' && <Customers />}
        {tab === 'reference' && <Reference />}
        {tab === 'notifications' && <Notifications />}
        {tab === 'vendors' && <Vendors />}
        {tab === 'fleet' && <Fleet />}
        {tab === 'settings' && <Settings />}
      </main>
    </AppShell>
  );
}
