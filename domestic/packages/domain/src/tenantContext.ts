/**
 * AT-PLT-006 · the server-side tenant context · derive the account once, correctly, in one place.
 *
 * WHAT THIS REPLACES. Today every route re-derives the tenant: `packages/demo-api/server.ts`
 * resolves a session from `field_personas`, puts `account_id` on it, and hands `sess.account_id`
 * to nine route modules that each trust it. That works, and it is not a foundation - because the
 * tenant is derived once per LANE rather than once per SYSTEM, three of the four failure modes
 * below are unrepresented anywhere, and the fourth is answered only by RLS returning no rows,
 * which is an accident of the data rather than a decision.
 *
 * WHAT A ROUTE HANDLER IN apps/web WILL DO WITH IT:
 *
 *     const ctx = await staffContext({
 *       query:   (sql, p) => client.query(sql, p),        // the caller's AUTHENTICATED session
 *       session: () => userIdFromSupabaseAuth(request),   // null when there is no session
 *       account: () => accountIdForSlug(params.account),  // null when the route names no tenant
 *     });
 *     ctx.require(['shipments.create'], 'create a lorry receipt');
 *     const divisor = await ctx.config.getRequired<number>('volumetric_divisor.AIR_A2A');
 *
 * THREE PORTS, NO HTTP TYPE. `query`, `session` and `account` are the only things a caller supplies.
 * apps/web has NextRequest, the demo API has node's IncomingMessage and the mobile engine has
 * neither, so this module knows about none of them. `query` is deliberately typed as the narrowest
 * possible row source (`{ rows }`), which node-postgres' QueryResult satisfies structurally, so the
 * same code works over a Supabase RPC adapter without a rewrite.
 *
 * THE QUERY MUST BE THE CALLER'S OWN SESSION. Everything below is resolved by SECURITY DEFINER
 * functions that read `auth.uid()` - `trz_session_authority` (062) and
 * `portal_customer_relationships` (033). Handed a service-role connection they answer for nobody
 * and this utility would return `not_a_member` for everyone. That is the safe direction to fail,
 * and `assertSessionMatches` below makes it loud instead of silent.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * THE FOUR FAILURE MODES, AND WHY EACH IS SEPARATE
 *
 *   no_session          401  There is no signed-in user. Not an authorisation failure; the remedy
 *                            is to sign in, and conflating it with 403 sends people to the wrong
 *                            person.
 *   account_not_named   400  The request never said which tenant it is about. This is a DEFECT in
 *                            the calling route, not a decision about the caller, and it must never
 *                            silently default to "the session's account" - defaulting is how a
 *                            multi-tenant system grows a route that only works for one tenant.
 *   customer_principal  403  The caller reaches this account as a CUSTOMER (ADR-013). There is no
 *                            staff context here at any permission level. See §2.
 *   not_a_member        403  The caller holds no role on this account and is not its customer
 *                            either. Deliberately indistinguishable from "the account does not
 *                            exist": both answer "we cannot tell you anything about that id".
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * §2 · WHY THE CUSTOMER CHECK RUNS BEFORE THE ROLE CHECK, AND WHY IT IS NOT THEORETICAL
 *
 * ADR-013: a customer principal is a session holding a role on an account that appears as
 * `customer_relationships.customer_account_id`, and §2.2 records that such an account MUST be a
 * team account, because the platform's own policy resolves through `has_role_on_account()`, which
 * is false for a personal account.
 *
 * A team account has an owner. So in the seeded demo TODAY, the customer `portal.coastal` holds
 * `account_role = 'owner'` on the Coastal Polymers account, and `trz_session_authority()` answers
 * for them with FORTY-SIX permissions, including `vendors.manage`, `partners.manage`,
 * `rate_cards.manage` and `invoices.admin`. Measured, not reasoned:
 *
 *     trz_session_authority('01d247d8-…')  ->  owner, 46 permissions
 *     trz_has_any('01d247d8-…', ['vendors.manage','costs.view'])  ->  TRUE
 *
 * That second line is migration 064's cost-visibility gate answering YES to a customer. Nothing
 * leaks today only because every cost row carries the CARRIER's account_id, so RLS finds no rows
 * to show. The role model is giving the wrong answer and the absence of data is covering for it.
 * A tenant context that asked only "what role does this caller hold on this account" would hand a
 * customer a staff context stamped `owner` - and the route, which by construction trusts the
 * context, would then be reasoning about a customer as though they were the carrier's management.
 *
 * So the order is: establish WHAT KIND of principal this is first, and only then ask what they may
 * do. `resolvePrincipal` refuses to answer the second question until the first is settled.
 *
 * §2.1 · The self-referential relationship must not catch staff. The demo seed carries
 * `DEMO-C1` with `customer_account_id = lsp_account_id`, and `OTH-C1` likewise. ADR-013 §2.1
 * excludes those inside `portal_customer_relationships()` itself, which is why this module asks
 * that function rather than querying `customer_relationships` directly: query the table and every
 * Broekman operator becomes a customer principal over their own tenant. `tenantContext.test.ts`
 * asserts the negative directly, because it is the regression this check would otherwise introduce.
 *
 * §2.2 · THE OPEN QUESTION, named rather than assumed. `STAFF_CONTEXT_OVER_A_CUSTOMER_ACCOUNT`
 * below is `'refuse'`. It would need to become `'allow'` the day a Trizel tenant is also another
 * Trizel tenant's customer - a freight forwarder buying capacity from Broekman while running its
 * own domestic module. No such account exists in the schema today (measured: every
 * `customer_account_id` in the seed belongs to an account with no domestic role assignment other
 * than `owner`). The swap point is one constant and one branch, which is the point of writing it
 * down as a constant.
 */
import { PermissionDeniedError } from './authz';
import { ConfigService, type ConfigKeyDefinition } from './configService';

/* ────────────────────────────────────── ports ────────────────────────────────────── */

/**
 * The narrowest useful row source. `pg.QueryResult` satisfies it structurally, and so does a
 * hand-written adapter over a Supabase RPC, which is what apps/web will supply.
 */
export type Rows = (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;

export interface TenantContextPorts {
  /** SQL run as the CALLER's authenticated session, with RLS in force. Never service_role. */
  readonly query: Rows;
  /** The signed-in user for this request, or null when there is none. */
  readonly session: () => Promise<{ userId: string } | null> | ({ userId: string } | null);
  /** The tenant account this request is about, or null when the request does not name one. */
  readonly account: () => Promise<string | null> | (string | null);
  /** Extra config keys for this deployment. Same registry contract as ConfigService. */
  readonly configKeys?: ReadonlyArray<ConfigKeyDefinition<unknown>>;
}

/** §2.2 · the one decision that would change if a tenant were ever also a tenant's customer. */
export const STAFF_CONTEXT_OVER_A_CUSTOMER_ACCOUNT: 'refuse' | 'allow' = 'refuse';

/* ────────────────────────────────────── errors ────────────────────────────────────── */

export type TenantContextCode =
  | 'no_session'
  | 'account_not_named'
  | 'not_a_member'
  | 'customer_principal'
  | 'staff_principal';

/**
 * One base class so a route maps every refusal with one `catch`, and `status` is carried by the
 * error rather than re-derived by each route from the error's name.
 */
export class TenantContextError extends Error {
  constructor(
    readonly code: TenantContextCode,
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'TenantContextError';
  }
}

export class NoSessionError extends TenantContextError {
  constructor() {
    super('no_session', 401, 'There is no signed-in session on this request.');
    this.name = 'NoSessionError';
  }
}

export class AccountNotNamedError extends TenantContextError {
  constructor() {
    super(
      'account_not_named',
      400,
      'This request does not name a tenant account. A route must name the tenant it is acting on; ' +
        'defaulting to the session’s own account is how a route silently becomes single-tenant.',
    );
    this.name = 'AccountNotNamedError';
  }
}

export class NotAMemberError extends TenantContextError {
  constructor(readonly accountId: string) {
    super('not_a_member', 403, 'You do not hold a role on this account.');
    this.name = 'NotAMemberError';
  }
}

export class CustomerPrincipalError extends TenantContextError {
  constructor(
    readonly accountId: string,
    readonly relationships: ReadonlyArray<CustomerRelationship>,
    readonly reason: 'account_is_a_customer_account' | 'caller_is_a_customer_of_this_carrier',
  ) {
    super(
      'customer_principal',
      403,
      reason === 'account_is_a_customer_account'
        ? 'This account is a customer account, not an operating tenant. A customer principal has no staff context over it at any permission level (ADR-013).'
        : 'You reach this carrier as a customer. Customer access is the portal, not the operating surface (ADR-013).',
    );
    this.name = 'CustomerPrincipalError';
  }
}

export class StaffPrincipalError extends TenantContextError {
  constructor(readonly accountId: string) {
    super('staff_principal', 403, 'You reach this account as staff, not as a customer of it.');
    this.name = 'StaffPrincipalError';
  }
}

/* ────────────────────────────────────── the context ────────────────────────────────────── */

export interface CustomerRelationship {
  readonly customerRelationshipId: string;
  readonly lspAccountId: string;
  readonly customerAccountId: string;
  readonly customerCode: string;
  readonly customerName: string;
}

/** The tenant's configuration, already bound to this account and read through this session. */
export interface TenantConfigView {
  get<T>(key: string, opts?: { customerId?: string }): Promise<T>;
  /** No stored row at any scope throws MissingConfigValueError; the registry default is not used. */
  getRequired<T>(key: string, opts?: { customerId?: string }): Promise<T>;
  readonly registeredKeys: ReadonlyArray<string>;
}

export interface StaffContext {
  readonly principal: 'staff';
  readonly userId: string;
  /** The tenant. Every account_id a handler writes comes from HERE, never from the client. */
  readonly accountId: string;
  /** `accounts_memberships.account_role` on this account. */
  readonly role: string;
  /** The canonical domestic persona this role projects to; null when it is not a domestic seat. */
  readonly persona: string | null;
  /** Every persona this role may legitimately present (canonical first). */
  readonly acceptedPersonas: ReadonlyArray<string>;
  /** From `public.role_permissions`, sorted. The client asserts none of it. */
  readonly permissions: ReadonlyArray<string>;
  has(permission: string): boolean;
  hasAny(permissions: readonly string[]): boolean;
  /** Throws PermissionDeniedError - the same error routes/plt.ts already maps to 403. */
  require(permissions: readonly string[], what: string): void;
  readonly config: TenantConfigView;
}

export interface CustomerContext {
  readonly principal: 'customer';
  readonly userId: string;
  /** The account the request named: either the customer's own account or the carrier's. */
  readonly accountId: string;
  /**
   * The relationships this caller is the customer side of that touch `accountId`.
   * There is deliberately NO role, NO permission list and NO tenant config here: a customer is a
   * row in someone else's tenant (ADR-013), not a tenant, and giving them a permission list would
   * invite a route to gate on it as though it meant the same thing.
   */
  readonly relationships: ReadonlyArray<CustomerRelationship>;
}

export type TenantContext = StaffContext | CustomerContext;

/* ────────────────────────────────────── resolution ────────────────────────────────────── */

interface Authority {
  account_role: string;
  persona: string | null;
  accepted_personas: string[];
  permissions: string[];
}

async function customerRelationshipsTouching(
  query: Rows,
  accountId: string,
): Promise<CustomerRelationship[]> {
  const { rows } = await query(
    `select customer_relationship_id, lsp_account_id, customer_account_id, customer_code, customer_name
       from public.portal_customer_relationships()
      where lsp_account_id = $1::uuid or customer_account_id = $1::uuid`,
    [accountId],
  );
  return rows.map((r: any) => ({
    customerRelationshipId: r.customer_relationship_id,
    lspAccountId: r.lsp_account_id,
    customerAccountId: r.customer_account_id,
    customerCode: r.customer_code,
    customerName: r.customer_name,
  }));
}

async function authorityOn(query: Rows, accountId: string): Promise<Authority | null> {
  const { rows } = await query(
    `select account_role,
            persona::text as persona,
            (select coalesce(array_agg(x::text), array[]::text[]) from unnest(accepted_personas) x) as accepted_personas,
            permissions
       from public.trz_session_authority($1::uuid)`,
    [accountId],
  );
  const r = rows[0];
  if (!r) return null;
  return {
    account_role: r.account_role,
    persona: r.persona ?? null,
    accepted_personas: r.accepted_personas ?? [],
    permissions: r.permissions ?? [],
  };
}

/**
 * The connection really is acting as this user. Handed a service-role or superuser connection,
 * `auth.uid()` is null, every SECURITY DEFINER answer below is empty, and the utility would report
 * `not_a_member` for a legitimate operator - a confusing failure that looks like a permissions bug.
 * Called once per resolution, so the confusing failure becomes a named one.
 */
async function assertSessionMatches(query: Rows, userId: string): Promise<void> {
  const { rows } = await query(`select (select auth.uid())::text as uid`);
  const uid = rows[0]?.uid ?? null;
  if (uid !== userId) {
    throw new Error(
      `tenantContext was given a connection acting as ${uid ?? 'nobody (auth.uid() is null)'} ` +
        `while the session says ${userId}. Every answer here is resolved from auth.uid(), so the ` +
        `connection must already be running as the caller's authenticated session.`,
    );
  }
}

function configViewFor(query: Rows, accountId: string, extra?: ReadonlyArray<ConfigKeyDefinition<unknown>>): TenantConfigView {
  // Built per context, so a tenant_config change is seen by the very next request and nothing is
  // cached across them. Same construction packages/demo-api/server.ts uses per transaction.
  const svc = new ConfigService(
    async (id) => (await query(`select key, value from public.tenant_config where account_id = $1::uuid`, [id])).rows,
    extra ?? [],
  );
  return {
    get: <T,>(key: string, opts?: { customerId?: string }) => svc.get<T>(key, { accountId, ...opts }),
    getRequired: <T,>(key: string, opts?: { customerId?: string }) => svc.getRequired<T>(key, { accountId, ...opts }),
    registeredKeys: svc.registeredKeys(),
  };
}

/**
 * The whole utility. Establishes WHAT KIND of principal this is before asking what they may do.
 *
 * Order, and every step of it is load-bearing:
 *   1. no session                              -> NoSessionError            (401)
 *   2. the request names no tenant             -> AccountNotNamedError      (400)
 *   3. the connection is not acting as them    -> Error (a wiring defect, not an authz answer)
 *   4. the account NAMED is a customer account this caller holds  -> CustomerContext
 *      Before the role question, per §2: the customer owns that account and `owner` would
 *      otherwise answer with 46 permissions.
 *   5. a role on the account                   -> StaffContext
 *   6. the caller is a CUSTOMER OF this carrier and holds no seat in it -> CustomerContext
 *      AFTER the role question, and that order is also load-bearing. A Broekman operator who is
 *      also a named contact at one of Broekman's customers satisfies "is a customer of this
 *      carrier"; refusing them their own employer's operating surface would be a false negative
 *      that looks exactly like a permissions bug. Holding a seat settles it.
 *   7. neither                                 -> NotAMemberError           (403)
 */
export async function resolvePrincipal(ports: TenantContextPorts): Promise<TenantContext> {
  const session = await ports.session();
  if (!session || !session.userId) throw new NoSessionError();

  const accountId = await ports.account();
  if (!accountId) throw new AccountNotNamedError();

  await assertSessionMatches(ports.query, session.userId);

  const relationships = await customerRelationshipsTouching(ports.query, accountId);
  // Two clauses, and they are NOT the same question. 033 excludes self-referential rows, so for a
  // given account these two sets cannot overlap unless that account is genuinely both a customer
  // of one carrier and a carrier itself - the §2.2 case, which the constant decides.
  const namedAccountIsTheirs = relationships.filter((r) => r.customerAccountId === accountId);
  const namedAccountIsTheCarrier = relationships.filter((r) => r.lspAccountId === accountId);

  if (namedAccountIsTheirs.length > 0 && STAFF_CONTEXT_OVER_A_CUSTOMER_ACCOUNT === 'refuse') {
    return { principal: 'customer', userId: session.userId, accountId, relationships: namedAccountIsTheirs };
  }

  const authority = await authorityOn(ports.query, accountId);
  if (!authority) {
    if (namedAccountIsTheCarrier.length > 0) {
      return { principal: 'customer', userId: session.userId, accountId, relationships: namedAccountIsTheCarrier };
    }
    throw new NotAMemberError(accountId);
  }

  const permissions = Object.freeze([...authority.permissions]);
  const set = new Set(permissions);
  return {
    principal: 'staff',
    userId: session.userId,
    accountId,
    role: authority.account_role,
    persona: authority.persona,
    acceptedPersonas: Object.freeze([...authority.accepted_personas]),
    permissions,
    has: (p) => set.has(p),
    hasAny: (ps) => ps.some((p) => set.has(p)),
    require(ps, what) {
      if (!ps.some((p) => set.has(p))) throw new PermissionDeniedError(ps, what);
    },
    config: configViewFor(ports.query, accountId, ports.configKeys),
  };
}

/** A staff context, or a refusal that names which of the four failure modes happened. */
export async function staffContext(ports: TenantContextPorts): Promise<StaffContext> {
  const ctx = await resolvePrincipal(ports);
  if (ctx.principal === 'customer') {
    const accountIsTheCustomerAccount = ctx.relationships.some((r) => r.customerAccountId === ctx.accountId);
    throw new CustomerPrincipalError(
      ctx.accountId,
      ctx.relationships,
      accountIsTheCustomerAccount ? 'account_is_a_customer_account' : 'caller_is_a_customer_of_this_carrier',
    );
  }
  return ctx;
}

/** A customer context, or a refusal. The mirror image, for the portal's own handlers. */
export async function customerContext(ports: TenantContextPorts): Promise<CustomerContext> {
  const ctx = await resolvePrincipal(ports);
  if (ctx.principal === 'staff') throw new StaffPrincipalError(ctx.accountId);
  return ctx;
}

/** The HTTP status a route should answer with, for any error this module or authz.ts throws. */
export function statusForContextError(e: unknown): number | null {
  if (e instanceof TenantContextError) return e.status;
  if (e instanceof PermissionDeniedError) return 403;
  return null;
}
