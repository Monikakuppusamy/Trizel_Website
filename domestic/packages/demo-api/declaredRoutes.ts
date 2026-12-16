/**
 * TRZ-031 · ADR-018 Amendment 1 §5 and §6 · a route is a declared row: its access rule is part of the route, and one
 * runner applies it.
 *
 * Until this file a lane route checked its permission with a call each handler had to remember (`requireAny(...)` as the
 * first line inside `asUser`). The path census (pltNegativePaths.integration.test.ts) proves a path is REGISTERED in
 * public.trz_write_paths; nothing proved the route ENFORCED what the registry says, so a new handler without the call
 * passed every test that existed. Here the rule cannot be left out: `access` is a required, non-empty field of the route
 * type, and the only way a declared route reaches the database is `runDeclared`, which does three things in order inside
 * the one `asUser` transaction, before the handler runs:
 *
 *   1. checks the transaction is the caller: `current_user` is `authenticated` (the role drop, so row-level security is
 *      in force) and `auth.uid()` is the session's user (the claims were set). A server that lost either would otherwise
 *      run the request as the pool's owner, with RLS off and nothing to say so;
 *   2. asks the declared permission on the account the SESSION carries, which is the verified seat (server.ts
 *      sessionFromToken: x-account-id only selects among the caller's own seats). Never an account from the request;
 *   3. runs the handler with that same account and nothing else.
 *
 * Every refusal fails closed: an empty rule, an empty account, the wrong role or user, and a permission the seat does not
 * hold each stop the request before the handler issues a query. The database still enforces the same rule underneath
 * (the service functions call trz_require_any and the policies apply), so this is the first wall, not the only one.
 *
 * The censuses that hold a lane to this: routes/cus.ts is the reference slice (TRZ-031), cusAccessCensus.test.ts proves
 * its table with no database, and customerMaster.integration.test.ts proves it over HTTP with real Supabase tokens and
 * compares the table with the registry. The template is written down in ADR-018 Amendment 1 §10.
 */
import type { LaneCtx } from './server';
import { requireAny } from '../domain/src/authz';

/** The query function asUser hands a route. Structural, so a test can supply its own. */
export type RouteQ = (sql: string, p?: unknown[]) => Promise<{ rows: any[]; rowCount?: number | null }>;
export type RouteMethod = 'GET' | 'POST' | 'PATCH' | 'DELETE';

/** What a handler answers. The runner's caller writes it; the handler never touches the response. */
export type RouteReply = { status: number; body: unknown; log: string };

/** What a handler is given: the verified seat's account, the path parameters, the parsed body, and the URL. */
export type RouteArgs = { accountId: string; params: string[]; body: any; url: URL };

/**
 * What a lane may add to a handler's arguments (routes/cus.ts adds its rule loader). It may NOT carry any of RouteArgs'
 * names: the account in particular is the one the runner checked, and an extra that could replace it would let a lane
 * hand its handler a company the permission was never asked on. The type refuses such a key and runDeclared spreads the
 * extra FIRST, so the checked values win even through a cast (cusAccessCensus.test.ts plants one).
 */
export type RouteExtra = { [K in keyof RouteArgs]?: never } & Record<string, unknown>;

export interface DeclaredRoute<X extends RouteExtra = Record<never, never>> {
  method: RouteMethod;
  /** The path_key public.trz_write_paths records for this route (dom063), so the registry comparison is exact. */
  pathKey: string;
  /** The captured path parameters when the URL is this route's, else null. Written against `url.pathname`. */
  match: (url: URL) => string[] | null;
  /** The seat needs ANY ONE of these on its account. The type refuses an empty list; so does the runner. */
  access: readonly [string, ...string[]];
  /** Said in the refusal: "You need one of ... on this account to <what>." */
  what: string;
  /** POST and PATCH read a JSON body; nothing else does. */
  readsBody: boolean;
  run: (q: RouteQ, a: RouteArgs & X) => Promise<RouteReply>;
}

/** The registry's spelling of a route, `METHOD path_key`, used as its name in every census. */
export const routeKey = (r: { method: string; pathKey: string }) => `${r.method} ${r.pathKey}`;

/** Thrown when the transaction is not the caller. A server defect, never the caller's fault, so it is a 500. */
export class RequestIdentityError extends Error {
  constructor(detail: string) {
    super(`This request is not running as the signed-in user (${detail}); it was refused before any query.`);
    this.name = 'RequestIdentityError';
  }
}

/** Thrown for a route declared with no access rule. Unreachable through the type; the runner checks anyway. */
export class UndeclaredAccessError extends Error {
  constructor(key: string) {
    super(`${key} declares no access rule, so it is refused.`);
    this.name = 'UndeclaredAccessError';
  }
}

/** The first route whose method and path match, with its parameters. */
export function findRoute<X extends RouteExtra>(routes: ReadonlyArray<DeclaredRoute<X>>, method: string | undefined, url: URL):
  { route: DeclaredRoute<X>; params: string[] } | null {
  for (const route of routes) {
    if (route.method !== method) continue;
    const params = route.match(url);
    if (params) return { route, params };
  }
  return null;
}

/**
 * Run one declared route for this request. The body is read before the transaction opens (a slow client does not hold a
 * connection), the three checks above run first inside it, and the handler's queries share that one transaction.
 */
export async function runDeclared<X extends RouteExtra>(
  ctx: Pick<LaneCtx, 'req' | 'url' | 'sess' | 'readBody'> & { asUser: <T>(sess: LaneCtx['sess'], fn: (q: RouteQ) => Promise<T>) => Promise<T> },
  route: DeclaredRoute<X>,
  params: string[],
  extra: X,
): Promise<RouteReply> {
  const key = routeKey(route);
  if (!Array.isArray(route.access) || route.access.length === 0) throw new UndeclaredAccessError(key);
  const accountId = ctx.sess.account_id;
  if (!accountId) throw new RequestIdentityError(`${key}: the session carries no account`);
  const body = route.readsBody ? JSON.parse((await ctx.readBody(ctx.req)) || '{}') : {};

  return ctx.asUser(ctx.sess, async (q) => {
    const who = (await q(`select current_user::text as role, (select auth.uid())::text as uid`)).rows[0];
    if (who?.role !== 'authenticated') throw new RequestIdentityError(`${key}: the database role is not the signed-in role`);
    if (who?.uid !== ctx.sess.user_id) throw new RequestIdentityError(`${key}: the claims name another user`);
    await requireAny(q as Parameters<typeof requireAny>[0], accountId, route.access, route.what);
    return route.run(q, { ...extra, accountId, params, body, url: ctx.url });
  });
}
