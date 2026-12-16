/**
 * The reports shell · RPT-02/RPT-03 (docs/15 row 13, go-live criterion 5).
 *
 * Two screens over one demo API session: an INDEX of the thirteen reports the proposal names, and
 * ONE viewer that renders any of them from its catalogue row. Sign-in is the demo persona
 * (ops / control), replaced by Supabase Auth on landing (T-1602).
 *
 * The shell owns exactly one piece of state the viewer does not: how fresh the numbers are. A
 * reporting projection can be behind the event spine, and the honest thing is to say so on every
 * screen with the one action that fixes it — not to render a stale report that looks current. That
 * is the docs/03 §8 lesson applied to the interface rather than to the query.
 */
import { useCallback, useEffect, useState } from 'react';
import '../ops/theme.css';          // one brand system, shared with the ops desktop
import './rpt.css';
import {
  ApiError, catchUpProjection, getIndex, onSessionExpired, rebuildProjection, signIn,
  type Category, type ReportIndex, type ReportMeta,
} from './api';
import { ReportViewer, WITHOUT_RECEIVABLES_TEXT } from './ReportViewer';
import { summaryText } from './format';
import { AppShell, LoadState, Notice, TrizelLogo, useReceivables, DEMO_CONVENIENCE, BLANK_SEAT, istStamp, useConfirm, type UserMenuTools } from '../shell';

const CATEGORY_TITLE: Record<Category, string> = {
  operational: 'Operational', financial: 'Financial', management: 'Management',
};
const CATEGORY_NOTE: Record<Category, string> = {
  operational: 'What is moving, and what is waiting',
  financial: 'What has been billed, and what is owed',
  management: 'Where the money came from, and where it went',
};

/** The seat the sign-in form starts with: only on a dev or cockpit build (shell/demo.ts); a production bundle drops the literals. */
const DEMO_SEAT = DEMO_CONVENIENCE ? { username: 'ops', password: 'control' } : BLANK_SEAT;

export function App() {
  const [signedIn, setSignedIn] = useState(false);
  const [signInError, setSignInError] = useState<string | null>(null);
  const [username, setUsername] = useState(DEMO_SEAT.username);
  const [password, setPassword] = useState(DEMO_SEAT.password);

  const [index, setIndex] = useState<ReportIndex | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { ask, dialog } = useConfirm();

  const load = useCallback(async () => {
    try { setIndex(await getIndex()); setError(null); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }, []);

  /** A session that dies mid-tab (refresh itself refused) bounces here rather than going silent. */
  useEffect(() => {
    onSessionExpired(() => { setSignedIn(false); setSignInError('Your session expired. Sign in again.'); });
  }, []);

  useEffect(() => { if (signedIn) load(); }, [signedIn, load]);

  // the projection can fall behind while the screen is open; check quietly, never interrupt
  useEffect(() => {
    if (!signedIn) return;
    const t = setInterval(() => { load().catch(() => {}); }, 30_000);
    return () => clearInterval(t);
  }, [signedIn, load]);

  async function onSignIn(e: React.FormEvent) {
    e.preventDefault();
    try { await signIn(username, password); setSignedIn(true); setSignInError(null); }
    catch (err) { setSignInError(err instanceof ApiError ? err.message : String(err)); }
  }

  async function onCatchUp() {
    setBusy(true);
    try { await catchUpProjection(); await load(); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function onRebuild() {
    const ok = await ask({
      title: 'Rebuild all report data?',
      body: <p>This recomputes every figure in the reports for this account from the shipments, invoices and costs on record. Use it only if the figures look wrong after bringing the reports up to date.</p>,
      confirmLabel: 'Rebuild',
    });
    if (!ok) return;
    setBusy(true);
    try { await rebuildProjection(); await load(); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
    finally { setBusy(false); }
  }

  if (!signedIn) {
    return (
      <div className="signin-shell">
        <form className="signin" onSubmit={onSignIn}>
          <div className="brand"><TrizelLogo /> <span className="brand-sub">Reports</span></div>
          <p className="signin-note">
            Demo sign-in. Reports are read by the operations, accounts and management desks.
          </p>
          <label className="field"><span>Username</span>
            <input value={username} onChange={(e) => setUsername(e.target.value)} autoFocus /></label>
          <label className="field"><span>Password</span>
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          {signInError && <div className="alert error">{signInError}</div>}
          <button className="primary" type="submit">Sign in</button>
        </form>
      </div>
    );
  }

  const behind = index?.events_behind ?? 0;

  /** After Sign out has revoked the session on the server: forget everything this tab knew and show sign-in. */
  const signedOut = () => {
    setSignedIn(false); setSignInError(null); setIndex(null); setSelected(null); setError(null); setBusy(false);
    setUsername(DEMO_SEAT.username); setPassword(DEMO_SEAT.password);
  };

  // The newest moment the reporting figures were brought up to date, in IST. One calm chip replaces the
  // old "Reads the projection" / "N events behind" / "Catch up" / "Rebuild" cluster: that was plumbing.
  const asOf = istStamp(
    [index?.projection?.last_incremental_at, index?.projection?.last_full_refresh_at]
      .filter((t): t is string => !!t).sort().pop());
  const status = index && (
    <>
      {index.guard_violations.length > 0 && (
        <span className="chip-fresh warn" title="One of the reports is not reading the figures it should. Tell your administrator.">A data check needs attention</span>
      )}
      <span className={`chip-fresh${behind > 0 ? ' warn' : ''}`} data-testid="data-as-of"
        title={behind > 0 ? 'Recent activity is not in the reports yet. Operations or Finance can bring them up to date from the account menu.' : 'The reports show everything recorded up to this time.'}>
        <span className="dot" aria-hidden="true" />
        {asOf ? `Data as of ${asOf}` : 'Data not prepared yet'}
        {behind > 0 && <> · {behind} update{behind === 1 ? '' : 's'} waiting</>}
      </span>
    </>
  );

  // Only for seats the server lets rebuild (GET /auth/me can.rebuild_projection): management reads the
  // reports and is refused the rebuild, so it no longer sees buttons that can only fail. When /auth/me could
  // not be read (`me` is null) the tools are SHOWN, because a missing answer is not a refusal and the route
  // still decides; the shell says visibly that the permissions could not be loaded and offers a retry.
  const tools = ({ me, close }: UserMenuTools) =>
    !me || me.can.rebuild_projection ? (
      <>
        <div className="menu-rule" />
        <div className="menu-heading">Report data</div>
        <button type="button" className="menu-item" role="menuitem" disabled={busy} data-testid="menu-catch-up"
          onClick={() => { close(); onCatchUp(); }}>
          Bring reports up to date
          <span className="menu-sub">{behind > 0 ? `${behind} update${behind === 1 ? '' : 's'} waiting` : 'Already up to date'}</span>
        </button>
        <button type="button" className="menu-item" role="menuitem" disabled={busy} data-testid="menu-rebuild"
          onClick={() => { close(); onRebuild(); }}>
          Rebuild all report data
          <span className="menu-sub">Recomputes every figure from scratch</span>
        </button>
      </>
    ) : null;

  return (
    <AppShell product="Reports" onSignedOut={signedOut} status={status} tools={tools}>
      <ReportsBody index={index} selected={selected} setSelected={setSelected} error={error} setError={setError} onRetry={load} />
      {dialog}
    </AppShell>
  );
}

/** Reports that only make sense where receipts and ageing are kept in Trizel. */
const RECEIVABLES_REPORTS = new Set(['outstanding']);

/**
 * The rail and the main area. A component of its own so it can read the tenant switch from the shell (the App sits
 * outside the shell's provider). A company that keeps receivables elsewhere (Broekman: CargoWise One) does not see the
 * Outstanding report in the index or the rail, and a request for it by key gets a plain sentence. Invoice Submission and
 * every other report stay. This hides a report for a client decision; the report API still answers.
 */
function ReportsBody({ index, selected, setSelected, error, setError, onRetry }: {
  index: ReportIndex | null; selected: string | null; setSelected: (k: string | null) => void;
  error: string | null; setError: (e: string | null) => void; onRetry: () => void;
}) {
  const receivables = useReceivables();
  const reports = (index?.reports ?? []).filter((r) => receivables || !RECEIVABLES_REPORTS.has(r.report_key));
  const meta: ReportMeta | undefined = index?.reports.find((r) => r.report_key === selected);
  return (
      <div className="body">
        <nav className="rail" aria-label="Reports">
          <button className={`rail-home ${selected === null ? 'current' : ''}`} onClick={() => setSelected(null)}>
            All reports
          </button>
          {(['operational', 'financial', 'management'] as Category[]).map((cat) => (
            <div key={cat} className="rail-group">
              <div className="rail-heading">{CATEGORY_TITLE[cat]}</div>
              {reports.filter((r) => r.category === cat).map((r) => (
                <button key={r.report_key}
                        className={`rail-item ${selected === r.report_key ? 'current' : ''}`}
                        aria-current={selected === r.report_key ? 'page' : undefined}
                        onClick={() => setSelected(r.report_key)}>
                  {r.title.replace(/ Report$/, '')}
                </button>
              ))}
            </div>
          ))}
        </nav>

        <main className="main">
          {!index && <LoadState what="the reports" error={error} onRetry={onRetry} />}
          {index && error && <Notice kind="error" onDismiss={() => setError(null)}>{error}</Notice>}

          {!meta && index && (
            <section className="index">
              <h1>Reports</h1>
              <p className="lede">
                Operational, financial and management reports for your account, generated from live data.
                Choose one to open it.
              </p>
              {(['operational', 'financial', 'management'] as Category[]).map((cat) => (
                <div key={cat} className="index-group">
                  <div className="index-group-head">
                    <h3>{CATEGORY_TITLE[cat]}</h3>
                    <span className="muted">{receivables || cat !== 'financial' ? CATEGORY_NOTE[cat] : 'What has been billed'}</span>
                  </div>
                  <div className="cards">
                    {reports.filter((r) => r.category === cat).map((r) => (
                      <button key={r.report_key} className="card" onClick={() => setSelected(r.report_key)}>
                        <div className="card-no mono">{String(receivables ? r.sort_order : (reports.indexOf(r) + 1)).padStart(2, '0')}</div>
                        <div className="card-body">
                          <div className="card-title">{r.title}</div>
                          <div className="card-summary">{summaryText((!receivables && WITHOUT_RECEIVABLES_TEXT[r.report_key]?.summary) || r.summary)}</div>
                          <div className="card-filters">
                            {r.filters.map((f) => <span key={f} className="chip">{f.replace('_', ' ')}</span>)}
                          </div>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </section>
          )}

          {meta && (receivables || !RECEIVABLES_REPORTS.has(meta.report_key)
            ? <ReportViewer meta={meta} />
            : (
              <section data-testid="receivables-elsewhere">
                <h1>{meta.title}</h1>
                <p className="lede">Receivables for this company are kept in its accounting system, not in Trizel, so this report is not available here.</p>
              </section>
            ))}
        </main>
      </div>
  );
}
