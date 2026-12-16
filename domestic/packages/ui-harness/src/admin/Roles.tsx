/**
 * AT-PLT-009 · the permission matrix as it ACTUALLY EXISTS, read from public.role_permissions
 * through public.trz_permission_matrix - not a document describing it.
 *
 * The matrix is the thing the atomic task asks a business owner to sign off, so it shows the
 * client's own words for each role beside the permissions, and states cost and GP visibility
 * explicitly rather than leaving a reader to infer it from a permission list.
 */
import { useEffect, useState } from 'react';
import { ApiError, getRoles, type RolesPage, type WhoAmI } from './api';
import { LoadState } from '../shell';

const SURFACE_LABEL: Record<string, string> = { mobile: 'Mobile', desktop: 'Desktop', both: 'Mobile + desktop' };

/** The registry keeps each role's citation into the client's brief (`scope brief §21 · "..."`) as
 *  its audit trail, and a pgTAP suite holds it there. The card shows only the client's own words. */
const clientWords = (source: string): string => /·\s*"(.+)"\s*$/.exec(source)?.[1] ?? source;

export function Roles({ me }: { me: WhoAmI | null }) {
  const [page, setPage] = useState<RolesPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);
  useEffect(() => {
    setError(null);
    getRoles().then(setPage).catch((e) => setError(e instanceof ApiError ? e.message : String(e)));
  }, [tries]);

  if (!page) return <LoadState what="the roles" error={error} onRetry={() => setTries((t) => t + 1)} />;

  const held = new Map(page.members.map((m) => [m.account_role, m]));

  return (
    <>
      <div className="page-head">
        <div>
          <h1>Roles and permissions</h1>
          <p>
            The five domestic operational roles, each a real platform role with its own permissions.
            Every answer on this page comes from the same permission check the server applies.
          </p>
        </div>
      </div>

      <div className="role-grid">
        {page.domestic.map((r) => {
          const seat = held.get(r.role_name);
          const isMine = me?.platform?.account_role === r.role_name;
          return (
            <section key={r.role_name} className={`card role-card${isMine ? ' mine' : ''}`}>
              <div className="card-head">
                <div>
                  <h3>{r.display_name}</h3>
                  <span className="mono muted">{r.role_name}</span>
                </div>
                <div className="role-flags">
                  <span className="pill">{SURFACE_LABEL[r.surface] ?? r.surface}</span>
                  <span className={`pill ${r.sees_cost ? 'on' : 'off'}`}>{r.sees_cost ? 'sees cost' : 'no cost'}</span>
                  <span className={`pill ${r.sees_gp ? 'on' : 'off'}`}>{r.sees_gp ? 'sees GP' : 'no GP'}</span>
                </div>
              </div>
              <div className="card-body">
                <p className="source">{clientWords(r.client_source)}</p>
                <div className="perm-list">
                  {r.permissions.map((p) => <span key={p} className="mono perm">{p}</span>)}
                </div>
                <p className="seat">
                  {seat
                    ? <>Held on this account by <b>{seat.names.join(', ')}</b></>
                    : <span className="muted">Nobody on this account holds it</span>}
                  {r.persona && <> · field-app persona <span className="mono">{r.persona}</span></>}
                </p>
              </div>
            </section>
          );
        })}
      </div>

      <h2 className="section-h">Every platform role, for comparison</h2>
      <p className="lede">
        The five above are added to a role model that already had fifteen. A seat given one of these
        inherits exactly the permissions listed: nothing is implied by the hierarchy number, which
        only decides who may change whose membership.
      </p>
      <table className="grid">
        <thead><tr><th>Role</th><th className="num">Level</th><th className="num">Permissions</th><th>Held here by</th></tr></thead>
        <tbody>
          {page.all_roles.map((r) => (
            <tr key={r.role_name} className={held.has(r.role_name) ? 'held' : undefined}>
              <td className="mono">{r.role_name}{r.display_name ? <span className="muted"> · {r.display_name}</span> : null}</td>
              <td className="num">{r.hierarchy_level}</td>
              <td className="num">{r.permissions.length}</td>
              <td>{held.get(r.role_name)?.names.join(', ') ?? <span className="muted">·</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
