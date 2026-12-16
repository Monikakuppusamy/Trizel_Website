/**
 * TRZ-PLT · the one place a route asks "may this session do that".
 *
 * There is deliberately very little here. The matrix lives in public.role_permissions, the question
 * is answered by public.has_permission / public.trz_has_any, and the write-path registry is
 * public.trz_write_paths (migration 063). This module is the typed client for those, so a route
 * never types a permission string twice and never invents a second answer.
 *
 * WHY NOT A TYPESCRIPT COPY OF THE MATRIX. Because then there would be two, and the day they
 * disagree is the day nobody can say which one is the system. packages/domain/tests/pltAuthz.test.ts
 * asserts the opposite direction instead: that the persona maps HARD-CODED in
 * packages/demo-api/server.ts and packages/demo-api/routes/ops.ts agree with the registry, derived
 * from source, so a drift between the running code and the database fails a test.
 */
import type pg from 'pg';

export type Q = (sql: string, p?: unknown[]) => Promise<pg.QueryResult<any>>;

export class PermissionDeniedError extends Error {
  constructor(public readonly permissions: ReadonlyArray<string>, public readonly what: string) {
    super(`You need one of ${permissions.join(', ')} on this account to ${what}.`);
    this.name = 'PermissionDeniedError';
  }
}

/** What the PLATFORM says this session is. field_personas is not consulted. */
export interface SessionAuthority {
  account_role: string;
  /** The canonical persona this role projects to; null when the role is not a domestic seat. */
  persona: string | null;
  /** Every persona this role may legitimately present (canonical first). */
  accepted_personas: string[];
  permissions: string[];
}

export async function resolveAuthority(q: Q, accountId: string): Promise<SessionAuthority | null> {
  const { rows } = await q(
    `select account_role, persona::text as persona,
            (select array_agg(x::text) from unnest(accepted_personas) x) as accepted_personas,
            permissions
       from public.trz_session_authority($1::uuid)`, [accountId]);
  const r = rows[0];
  if (!r) return null;
  return {
    account_role: r.account_role,
    persona: r.persona ?? null,
    accepted_personas: r.accepted_personas ?? [],
    permissions: r.permissions ?? [],
  };
}

/** Throws PermissionDeniedError unless the caller holds ANY of `permissions` on `accountId`. */
export async function requireAny(q: Q, accountId: string, permissions: readonly string[], what: string): Promise<void> {
  const { rows } = await q(`select public.trz_has_any($1::uuid, $2::text[]) as ok`, [accountId, [...permissions]]);
  if (!rows[0]?.ok) throw new PermissionDeniedError(permissions, what);
}

export interface WritePath {
  path_key: string;
  method: string;
  command: string;
  surface: string;
  audience: 'public' | 'staff' | 'customer';
  is_write: boolean;
  required_permissions: string[];
  personas_today: string[];
  note: string;
}

/** The registry, with this caller's own verdict against every row. */
export async function writePathsFor(q: Q, accountId: string): Promise<Array<WritePath & { allowed: boolean }>> {
  const { rows } = await q(
    `select w.*, coalesce(public.trz_may($1::uuid, w.path_key, w.method, nullif(w.command,'')), false) as allowed
       from public.trz_write_paths w
      order by w.surface, w.path_key, w.method, w.command`, [accountId]);
  return rows;
}

/**
 * The permissions a given path needs. Returns null when the path is NOT REGISTERED, which callers
 * must treat as a failure rather than as "no permission needed": an unregistered path is one nobody
 * classified, and defaulting it open is exactly how the surface grows without anyone deciding.
 */
export async function requiredFor(q: Q, pathKey: string, method: string, command?: string): Promise<string[] | null> {
  const { rows } = await q(
    `select required_permissions from public.trz_write_paths
      where path_key = $1 and method = $2 and command = coalesce($3, '')`, [pathKey, method, command ?? null]);
  return rows[0]?.required_permissions ?? null;
}
