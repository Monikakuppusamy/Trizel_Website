/**
 * AT-PLT-013 · the seat directory, the role change and the invite — the screen Broekman needs in
 * order to put their own people in their own seats for UAT, without an engineer.
 *
 * WHY THIS SCREEN SHOWS THE ROLES IT CANNOT USE. Twenty-five platform roles exist; a management
 * seat may assign five of them. A picker that lists only those five teaches nobody why the others
 * are missing, and "why can't I make him an ops manager" is the first question a client asks. So
 * every role is rendered, the ones this seat cannot grant are disabled, and each carries the
 * sentence the DATABASE gave for the refusal — `public.trz_role_grant_refusal`, which is the same
 * function the write path calls. The screen cannot offer something the write would refuse, because
 * both ask one function.
 *
 * AND THE DISABLING IS A COURTESY, NOT THE AUTHORISATION. Every act here goes through a
 * SECURITY DEFINER function that re-asks the same questions on the inside;
 * packages/domain/tests/rolNegativePaths.integration.test.ts drives the same routes with a driver,
 * an airport and a delivery token and asserts 403 with the permission named, and
 * migrations/tests/rol_membership_authority.test.sql asserts the same refusals at Postgres with no
 * route in the way at all.
 */
import { useCallback, useEffect, useState } from 'react';
import {
  ApiError, getMembers, getInvitations, getAudit, setMemberRole, inviteMember, revokeInvitation,
  type MembersPage, type Invitation, type AuditEntry,
} from './api';
import { LoadState, useConfirm } from '../shell';

export function Members() {
  const [page, setPage] = useState<MembersPage | null>(null);
  const [invites, setInvites] = useState<Invitation[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [pick, setPick] = useState<string>('');
  const { run, dialog } = useConfirm();
  const [acting, setActing] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState('lsp_driver');

  const load = useCallback(async () => {
    try {
      const p = await getMembers();
      setPage(p);
      setInvites((await getInvitations()).invitations);
      setAudit((await getAudit()).entries);
      setError(null);
    } catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function act<T>(fn: () => Promise<T>, ok: (r: T) => string) {
    setError(null); setNotice(null); setActing(true);
    try { const r = await fn(); setNotice(ok(r)); await load(); }
    catch (e) { setError(e instanceof ApiError ? e.message : String(e)); }
    finally { setActing(false); }
  }

  if (!page) return <LoadState what="the people on this account" error={error} onRetry={() => { setError(null); void load(); }} />;

  const assignable = page.roles.filter((r) => r.assignable);

  return (
    <>
      <div className="page-head">
        <div>
          <h1>People and seats</h1>
          <p className="lede">
            Who holds which seat on this account, read from <span className="mono">public.accounts_memberships</span>{' '}
            joined to <span className="mono">public.role_permissions</span>. Changing a seat and inviting a
            person both go through the platform&apos;s own machinery — <span className="mono">accounts_memberships</span>,{' '}
            <span className="mono">public.invitations</span> and <span className="mono">public.accept_invitation</span> —
            with the role-hierarchy check this module adds on top.
          </p>
        </div>
      </div>

      {notice && <p className="ok-line">{notice}</p>}
      {error && <p className="error-line">{error}</p>}

      {/* ── the seats ───────────────────────────────────────────────────── */}
      <div className="card">
        <div className="card-head">
          <h2>{page.members.length} seats</h2>
          <span className="muted num">{assignable.length} of {page.roles.length} roles you may assign</span>
        </div>
        <div className="card-body">
          <table className="grid">
            <thead>
              <tr><th>Person</th><th>Seat</th><th className="t-num">Level</th><th>Handset</th>
                  <th className="t-num">Permissions</th><th>Change</th></tr>
            </thead>
            <tbody>
              {page.members.map((m) => (
                <tr key={m.user_id}>
                  <td>
                    <div className="strong">{m.display_name}</div>
                    <div className="muted mono small">{m.email ?? '—'}</div>
                  </td>
                  <td>
                    <span className="pill">{m.role_display_name ?? m.account_role}</span>
                    <div className="muted mono small">{m.account_role}</div>
                  </td>
                  <td className="t-num num">{m.hierarchy_level}</td>
                  <td>
                    {m.persona
                      ? <span className={`chip ${m.persona_agrees ? 'on' : 'bad'}`}>{m.persona}</span>
                      : <span className="muted">desk only</span>}
                  </td>
                  <td className="t-num num">{m.permission_count}</td>
                  <td>
                    {!m.can_action ? (
                      // The reason comes from public.can_action_account_member, the platform's own
                      // function - the same one the write path calls. Not a guess by this screen.
                      <span className="muted small" title={m.cannot_action_because ?? ''}>
                        {m.is_primary_owner ? 'Account owner' : m.is_self ? 'This is you' : 'Out of your range'}
                      </span>
                    ) : editing === m.user_id ? (
                      <span className="inline-form">
                        <select value={pick} onChange={(e) => setPick(e.target.value)}>
                          <option value="">Choose a seat…</option>
                          {page.roles.map((r) => (
                            <option key={r.role_name} value={r.role_name} disabled={!r.assignable}
                                    title={r.reason}>
                              {r.display_name}{r.assignable ? '' : ' — not available to you'}
                            </option>
                          ))}
                        </select>
                        <button className="primary" disabled={!pick || acting}
                                onClick={async () => {
                                  const to = page.roles.find((r) => r.role_name === pick);
                                  // the dialog stays open, busy, until the change has been sent: no second Save can send it twice
                                  await run({
                                    title: `Change ${m.display_name}'s seat?`,
                                    body: (
                                      <p>
                                        This changes what {m.display_name} is allowed to see and do, and it takes effect at once.
                                        The change is recorded in the history at the foot of this page. To undo it, someone who may assign
                                        either seat has to change it back.
                                      </p>
                                    ),
                                    facts: [
                                      { label: 'Person', value: m.display_name },
                                      { label: 'Now', value: m.role_display_name ?? m.account_role },
                                      { label: 'Will become', value: <strong>{to?.display_name ?? pick}</strong> },
                                    ],
                                    confirmLabel: `Change to ${to?.display_name ?? pick}`,
                                  }, async () => {
                                    await act(() => setMemberRole(m.user_id, pick),
                                      (r) => `${r.display_name}: ${r.from_role} → ${r.to_role}${r.persona_after ? ` (handset now ${r.persona_after})` : ''}.`);
                                    setEditing(null); setPick('');
                                  });
                                }}>
                          Save
                        </button>
                        <button className="ghost" onClick={() => { setEditing(null); setPick(''); }}>Cancel</button>
                      </span>
                    ) : (
                      <button className="ghost" onClick={() => { setEditing(m.user_id); setPick(''); }}>
                        Change seat
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── what this seat may hand out, and what it may not ─────────────── */}
      <div className="card">
        <div className="card-head">
          <h2>What your seat may assign</h2>
          <span className="muted small">
            Derived from the hierarchy the platform&apos;s own policies compare against, not a list in the code
          </span>
        </div>
        <div className="card-body">
          <table className="grid">
            <thead><tr><th>Role</th><th className="t-num">Level</th><th className="t-num">Permissions</th>
                       <th className="t-num">Held by</th><th>Verdict</th></tr></thead>
            <tbody>
              {page.roles.map((r) => (
                <tr key={r.role_name} className={r.assignable ? undefined : 'muted'}>
                  <td>
                    <span className="mono">{r.role_name}</span>
                    {r.is_domestic && <span className="chip on" style={{ marginLeft: 6 }}>domestic</span>}
                  </td>
                  <td className="t-num num">{r.hierarchy_level}</td>
                  <td className="t-num num">{r.permission_count}</td>
                  <td className="t-num num">{r.people}</td>
                  <td className="small">{r.assignable ? <span className="ok-line">{r.reason}</span> : r.reason}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* ── invitations ─────────────────────────────────────────────────── */}
      <div className="card">
        <div className="card-head">
          <h2>Invitations</h2>
          <span className="muted small">
            {page.can_invite ? 'public.invitations · consumed by public.accept_invitation' : 'Your seat does not hold invites.manage'}
          </span>
        </div>
        <div className="card-body">
          {page.can_invite && (
            <div className="inline-form" style={{ marginBottom: 12 }}>
              <input placeholder="name@company.com" value={inviteEmail}
                     onChange={(e) => setInviteEmail(e.target.value)} />
              <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)}>
                {page.roles.map((r) => (
                  <option key={r.role_name} value={r.role_name} disabled={!r.assignable} title={r.reason}>
                    {r.display_name}{r.assignable ? '' : ' — not available to you'}
                  </option>
                ))}
              </select>
              <button className="primary" disabled={!inviteEmail}
                      onClick={() => act(() => inviteMember(inviteEmail, inviteRole), (r) => {
                        setInviteEmail('');
                        // The invite link is a credential, so this desk never shows it (dom135), and this
                        // call only creates the invitation: nothing here emails it. The platform's
                        // Members page sends the link, with Resend.
                        return `Invitation created for ${r.email} as ${r.role_display}. No email has been sent from here: send the link from the platform Members page with Resend.`;
                      })}>
                Invite
              </button>
            </div>
          )}
          {invites.length === 0
            ? <p className="muted">No invitation is outstanding.</p>
            : (
              <table className="grid">
                <thead><tr><th>Email</th><th>Seat</th><th>Invited by</th><th>Expires</th><th /></tr></thead>
                <tbody>
                  {invites.map((i) => (
                    <tr key={i.id}>
                      <td className="mono">{i.email}</td>
                      <td><span className="pill">{i.role_display}</span></td>
                      <td>{i.invited_by}</td>
                      <td className={i.is_expired ? 'bad' : undefined}>
                        {i.is_expired ? 'expired' : new Date(i.expires_at).toLocaleDateString('en-IN')}
                      </td>
                      <td>
                        <button className="ghost" disabled={acting}
                                onClick={async () => {
                                  await run({
                                    title: 'Revoke this invitation?',
                                    body: <p>The invitation link stops working. If {i.email} should still join, a new invitation has to be created for them.</p>,
                                    facts: [
                                      { label: 'Invited', value: <span className="mono">{i.email}</span> },
                                      { label: 'Seat', value: i.role_display },
                                    ],
                                    confirmLabel: 'Revoke the invitation',
                                    tone: 'danger',
                                    irreversible: true,
                                  }, () => act(() => revokeInvitation(i.id), (r) => `Revoked the invitation for ${r.email}.`));
                                }}>
                          Revoke
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          <p className="footnote">
            The invitation link is shown once, when it is created. Nothing is emailed by this build.
          </p>
        </div>
      </div>

      {/* ── the history ─────────────────────────────────────────────────── */}
      <div className="card">
        <div className="card-head">
          <h2>History</h2>
          <span className="muted small">public.trz_membership_audit · every seat change and invitation</span>
        </div>
        <div className="card-body">
          {audit.length === 0
            ? <p className="muted">Nothing has changed on this account yet.</p>
            : (
              <table className="grid">
                <thead><tr><th>When</th><th>Who</th><th>Did what</th><th>Note</th></tr></thead>
                <tbody>
                  {audit.slice(0, 12).map((a) => (
                    <tr key={a.id}>
                      <td className="mono small">{new Date(a.occurred_at).toLocaleString('en-IN')}</td>
                      <td>{a.actor}</td>
                      <td className="small">
                        {a.action === 'role_changed'
                          ? <>moved <span className="strong">{a.target}</span> from <span className="mono">{a.from_role}</span> to <span className="mono">{a.to_role}</span></>
                          : a.action === 'invited'
                            ? <>invited <span className="mono">{a.target_email}</span> as <span className="mono">{a.to_role}</span></>
                            : <>revoked the invitation for <span className="mono">{a.target_email}</span></>}
                      </td>
                      <td className="muted small">{a.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </div>
      </div>
      {dialog}
    </>
  );
}
