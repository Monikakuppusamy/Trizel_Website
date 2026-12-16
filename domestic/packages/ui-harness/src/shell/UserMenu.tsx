/**
 * The account control every signed-in user gets, on every surface: who you are, in what role, at which
 * company, a read-only profile, and Sign out. It maps one to one onto the platform's
 * ProfileAccountDropdownContainer, so the eventual port into apps/web is mechanical.
 *
 * Sign out is the real thing: it calls POST /auth/logout (revokes the refresh token on the server),
 * then hands control back to the surface, which shows its sign-in again.
 */
import { useEffect, useRef, useState } from 'react';
import { initialsOf, istLong, personName } from './format';
import { signOut, type Me } from './session';

const PERSONA_TEXT: Record<string, string> = {
  operations: 'Operations desk', supervisor: 'Supervisor', finance: 'Finance desk', management: 'Management',
  driver: 'Driver', airport: 'Airport team', delivery: 'Delivery team', customer: 'Customer',
};

export interface UserMenuTools {
  /** Close the menu (call it after an action that leaves the menu behind). */
  close: () => void;
  me: Me | null;
}

export function UserMenu({ me, fallbackName, fallbackPersona, onSignedOut, tools, profileRows }: {
  me: Me | null;
  /** From the sign-in answer, so the menu is never blank while /auth/me is in flight. */
  fallbackName: string;
  fallbackPersona: string;
  onSignedOut: () => void;
  /** Extra items for this surface (Reports puts its data tools here). Rendered above Sign out. */
  tools?: ((t: UserMenuTools) => React.ReactNode) | undefined;
  /** Extra read-only rows for the profile panel. */
  profileRows?: Array<[string, React.ReactNode]> | undefined;
}) {
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  const name = personName(me?.name ?? fallbackName);
  const role = me?.role_display ?? PERSONA_TEXT[fallbackPersona] ?? fallbackPersona;
  const tenant = me?.account_name ?? null;

  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (root.current && !root.current.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener('mousedown', away);
    document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
  }, [open]);

  async function leave() {
    setLeaving(true);
    await signOut();            // clears this tab first, then revokes the refresh token on the server
    onSignedOut();
  }

  const close = () => { setOpen(false); setProfile(false); };

  return (
    <div className="user-menu" ref={root}>
      {/* Said to a screen reader, and kept in the page for the finance acceptance spec, which reads "who is signed in"
          from here: the seat name and the plain-language seat of the sign-in, not a platform role key. */}
      <span className="sr-only" data-testid="session-who">Signed in as {name}, {(me?.persona ?? fallbackPersona).toLowerCase()} seat</span>
      <button ref={trigger} type="button" className="user-trigger" aria-haspopup="menu" aria-expanded={open}
        onClick={() => { setOpen((o) => !o); setProfile(false); }} data-testid="user-menu-trigger" title={`${name} · ${role}`}>
        <span className="avatar" aria-hidden="true">{initialsOf(name)}</span>
        <span className="user-lines">
          <span className="user-name">{name}</span>
          <span className="user-role">{role}</span>
        </span>
        <span className="user-caret" aria-hidden="true">▾</span>
      </button>

      {open && (
        <div className="user-panel" role="menu" aria-label="Your account" data-testid="user-menu">
          <div className="user-head">
            <span className="avatar large" aria-hidden="true">{initialsOf(name)}</span>
            <div className="user-head-text">
              <div className="user-fullname" data-testid="user-fullname">{name}</div>
              <div className="user-headrole" data-testid="user-role">{role}</div>
              {tenant && <div className="user-tenant" data-testid="user-tenant">{tenant}</div>}
            </div>
          </div>

          {profile ? (
            <div className="user-profile" data-testid="profile-panel">
              <div className="user-profile-title">My profile</div>
              <dl className="profile-dl">
                <dt>Name</dt><dd>{name}</dd>
                <dt>Role</dt><dd>{role}</dd>
                <dt>Seat</dt><dd>{PERSONA_TEXT[me?.persona ?? fallbackPersona] ?? fallbackPersona}</dd>
                <dt>Organisation</dt><dd>{tenant ?? 'Not available'}</dd>
                <dt>Permissions</dt><dd>{me ? `${me.permission_count} on this account` : 'Not available'}</dd>
                <dt>Signed in</dt><dd>{istLong(me?.signed_in_at) ?? 'Not available'}</dd>
                {(profileRows ?? []).map(([k, v]) => (<div key={k} className="profile-row"><dt>{k}</dt><dd>{v}</dd></div>))}
              </dl>
              <p className="profile-note">This is a read-only view. Role and access are changed by your administrator.</p>
              <p className="profile-note" data-testid="signout-scope">Sign out ends your session on this screen only. Each desk (Operations, Finance, Reports, Administration, the customer portal) is signed in separately.</p>
              <button type="button" className="menu-item" role="menuitem" onClick={() => setProfile(false)}>Back</button>
            </div>
          ) : (
            <div className="user-items">
              <button type="button" className="menu-item" role="menuitem" onClick={() => setProfile(true)} data-testid="open-profile">My profile</button>
              {tools?.({ close, me })}
              <div className="menu-rule" />
              <button type="button" className="menu-item signout" role="menuitem" onClick={leave} disabled={leaving} data-testid="sign-out">
                {leaving ? 'Signing out…' : 'Sign out'}
                <span className="menu-sub">This screen only</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
