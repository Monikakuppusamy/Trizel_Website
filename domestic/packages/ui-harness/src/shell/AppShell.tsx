/**
 * The one frame all five desk surfaces sit in: the Trizel logo, the surface's own navigation, a
 * status slot, and the user menu. Before this, each surface hand-wrote a header (five variants, one
 * with a Sign out button, one that overflowed below 1730 px). Now the header, the sign-out and the
 * account details are the same everywhere, and a surface only says what is specific to it.
 *
 *   <AppShell product="Operations" onSignedOut={...} nav={<>...buttons...</>}>
 *     <main className="page">...</main>
 *   </AppShell>
 *
 * Mount it only while signed in: it fetches /auth/me on mount (via MeProvider) and a fresh sign-in
 * must fetch afresh.
 */
import './shell.css';
import { MeProvider, useMe } from './MeContext';
import { TrizelLogo } from './TrizelLogo';
import { UserMenu, type UserMenuTools } from './UserMenu';
import { currentSession } from './session';

export function AppShell({ product, onSignedOut, nav, status, tools, profileRows, rail, banner, children }: {
  /** The surface's name beside the logo: "Operations", "Finance", "Reports", "Administration", "Customer portal". */
  product: string;
  /** Called after the server has revoked the session; the surface resets its state and shows sign-in. */
  onSignedOut: () => void;
  /** Top navigation buttons (ops, portal). Surfaces with a left rail leave this out. */
  nav?: React.ReactNode | undefined;
  /** Calm status next to the user menu, e.g. "Data as of 18:29 IST". */
  status?: React.ReactNode | undefined;
  /** Extra user-menu items for this surface. */
  tools?: ((t: UserMenuTools) => React.ReactNode) | undefined;
  profileRows?: Array<[string, React.ReactNode]> | undefined;
  /** Optional left rail for the surface's own sections (Administration). */
  rail?: React.ReactNode | undefined;
  /** Full-width strip under the header (the finance placeholder banner). */
  banner?: React.ReactNode | undefined;
  children: React.ReactNode;
}) {
  return (
    <MeProvider>
      <div className="shell">
        <Header product={product} onSignedOut={onSignedOut} nav={nav} status={status} tools={tools} profileRows={profileRows} />
        {banner}
        <MeNotice />
        {rail
          ? (
            <div className="shell-body">
              <aside className="shell-rail" aria-label={`${product} sections`}>{rail}</aside>
              <div className="shell-content">{children}</div>
            </div>
          )
          : children}
      </div>
    </MeProvider>
  );
}

/**
 * When /auth/me cannot be read, the screens cannot tell which buttons the server would refuse, so they show
 * them (a missing answer is not a refusal) and the server still decides. That must not be silent: say so, and
 * let the person try again.
 */
function MeNotice() {
  const { me, error, reload } = useMe();
  if (me || !error) return null;
  return (
    <div className="shell-notice" role="alert" data-testid="me-unavailable">
      <span>We could not load your permissions, so some buttons may appear that the server will refuse.</span>
      <button type="button" className="secondary small" onClick={reload} data-testid="me-retry">Try again</button>
    </div>
  );
}

function Header({ product, onSignedOut, nav, status, tools, profileRows }: {
  product: string; onSignedOut: () => void; nav?: React.ReactNode | undefined; status?: React.ReactNode | undefined;
  tools?: ((t: UserMenuTools) => React.ReactNode) | undefined; profileRows?: Array<[string, React.ReactNode]> | undefined;
}) {
  const { me } = useMe();
  const s = currentSession();
  return (
    <header className="topbar shell-topbar" data-testid="shell-header">
      <div className="brand" data-testid="brand"><TrizelLogo /> <span className="brand-sub">{product}</span></div>
      {nav ? <nav className="nav" aria-label={product}>{nav}</nav> : <div className="shell-spacer" />}
      {status && <div className="shell-status">{status}</div>}
      <UserMenu me={me} fallbackName={s?.name ?? ''} fallbackPersona={s?.persona ?? ''} onSignedOut={onSignedOut}
        tools={tools} profileRows={profileRows} />
    </header>
  );
}
