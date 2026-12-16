/**
 * TRIZEL DEMO API · the mobile engine's server half, over the REAL schema.
 *
 * Speaks exactly the contract the mobile engine already proved against the mock:
 * /version, /auth/login|refresh, GET /changes (cursor-paged, from domain_events),
 * POST /commands (8 catalogue commands, processed_operations idempotency, server-
 * resolved persona, server-authoritative rejection), chunked resumable photos into
 * lr_documents. Every data access runs as the caller's AUTHENTICATED session with
 * RLS in force. Never service-role.
 *
 * DEMO ONLY pieces, all labeled: sign-in via field_personas.demo_secret_hash
 * (Supabase Auth replaces it on landing); in-memory token store. Demo mode is on only when
 * the launcher sets TRIZEL_DEMO_MODE=1 outside production; otherwise every demo sign-in route
 * and /debug/net answer 404 (TRZ-322, demoSignIn.ts).
 *
 * TRZ-334 · REAL SIGN-IN (ADR-018 D5, Amendment 1 §5). A request may instead carry a Supabase Auth access token.
 * It is verified (supabaseToken.ts), its claims become the request's `request.jwt.claims` before the role drop, and
 * the seat's persona comes from the PLATFORM role (accounts_memberships.account_role through
 * trz_persona_for_role, dom062), never from field_personas and never from the client. Configure with
 * SUPABASE_JWT_SECRET (HS256) and/or SUPABASE_URL (asymmetric keys and the issuer check).
 *   - Which company: a person can hold seats at several. A client names one with `x-account-id`; it SELECTS among
 *     the caller's own seats and is never trusted on its own (D6b): a value that is not one of them is refused.
 *     With one seat the header may be omitted; with several and none named, 409 account_selection_required lists them.
 *   - TRZ-335 · the authenticator step: a person with a verified authenticator factor must present an aal2 token, the
 *     web app's own rule (public.is_mfa_compliant). An aal1 token for such a person is 403 mfa_required.
 *   - Demo sign-in (/auth/login, /auth/refresh, /auth/otp/*) and /debug/net run only in demo mode, the one switch
 *     demoSignInEnabled() reads (TRIZEL_DEMO_MODE=1, never with NODE_ENV=production). Anything else is off, and a
 *     demo bearer token is not looked up at all. Real tokens work either way.
 *   - Every response carries `x-request-id` (the caller's, if well formed, or a new one). A client that sends
 *     x-contract-version 3 gets the D6b envelope: { data, meta: { requestId, timestamp } } and
 *     { error: { code, message, details }, meta: { requestId } }. Version 2 clients are unchanged.
 */
import http from 'node:http';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import pg from 'pg';
import { createTokenVerifier, JwksUnavailableError, looksLikeJwt, TokenError, type TokenClaims } from './supabaseToken';
import { ConfigService } from '../domain/src/configService';
import { guardLrTransition, type LrStatus } from '../domain/src/lrStateMachine';
import { isGeneratedDocumentId } from '../domain/src/documentService';
import { requireOneRow } from './changedRows';
import { resolveAuthority } from '../domain/src/authz';
import { buildMe, flagValue, RECEIVABLES_KEY } from './authMe';
import { demoSessionFor, demoSignInEnabled, isDemoOnlyPath, newOtpCode } from './demoSignIn';
import { captureServerError, initMonitoring, isMalformedJsonBody, sentryEnvironmentWarning } from './monitoring';

// ── LANE MOUNTS · wave-1 lanes (nerv/SESSIONS.md) add routes WITHOUT editing the request handler.
// A lane ships packages/demo-api/routes/<lane>.ts exporting `mount<Lane>: LaneMount`, then makes exactly two one-line
// edits here: an import below this comment, and its name inside LANE_MOUNTS. A mount returns true when it handled the request.
export type LaneCtx = {
  req: http.IncomingMessage; res: http.ServerResponse; url: URL; sess: Session;
  asUser: typeof asUser; json: typeof json; rec: typeof rec; readBody: typeof readBody;
  /**
   * Read ONE boolean tenant switch of ANOTHER account (the customer portal reads each carrier's `receivables` switch
   * for the carriers the customer is related to). It runs on the owner pool, because a customer holds no role on the
   * carrier's account and RLS would hide the row, so it is deliberately not a general config reader: one fixed query,
   * boolean out, the default on an absent row or any failure. The caller passes account ids it got from its own
   * RLS-checked relationships, never one from the request.
   */
  tenantFlag: typeof tenantFlag;
};
export type LaneMount = (ctx: LaneCtx) => Promise<boolean>;
// lane imports go here, one line each:
import { mountFin } from './routes/fin';
import { mountOps } from './routes/ops';
import { mountPortal } from './routes/portal';
import { mountSvc } from './routes/svc';
import { mountCom } from './routes/com';
import { mountDoc } from './routes/doc';
import { mountRpt } from './routes/rpt';
import { mountFin2 } from './routes/fin2';
import { mountPlt } from './routes/plt';
import { mountCfg } from './routes/cfg';
import { mountRol } from './routes/rol';
import { mountFlt } from './routes/flt';
import { mountCus } from './routes/cus';   // TRZ-CUS · AT-COM-002/003 (one line, the shared-file rule)
const LANE_MOUNTS: LaneMount[] = [
  // One name per lane, one line each. All three wave-1 lanes landed 22 Aug.
  // ORDER IS LOAD-BEARING for exactly one entry: mountFin claims every /fin/ path and mountPortal
  // every /portal/ path, each 404ing what it does not recognise, so mountFin2 — which adds paths
  // under BOTH prefixes — has to be asked first. It returns false for anything that is not its own.
  mountFin2,
  mountFin,
  mountOps,
  mountPortal,
  mountSvc,
  mountCom,
  mountDoc,
  mountRpt,
  mountPlt,
  mountCfg,
  mountRol,
  mountFlt,
  mountCus,
];

const DB = process.env.TRIZEL_TEST_DB;
if (!DB) { console.error('TRIZEL_TEST_DB required'); process.exit(1); }
const PORT = Number(process.env.PORT ?? 8787);
pg.types.setTypeParser(1082, (v: string) => v);          // DATE as plain string
pg.types.setTypeParser(1700, (v: string) => Number(v));   // NUMERIC as number
const pool = new pg.Pool({ database: DB, max: 8 });

// Contract 3 is contract 2 plus the D6b envelope (TRZ-334); a version 2 client sees no difference.
const MIN_CLIENT_CONTRACT = 2, SERVER_CONTRACT = 3, ENVELOPE_CONTRACT = 3;
const ACCESS_TTL_MS = Number(process.env.ACCESS_TTL_MS ?? 5 * 60_000);
const net = { latencyMs: 0, dropRate: 0 };

/** What one request carries through its async work: the request id (D6b) and whether it wants the envelope. */
const requestCtx = new AsyncLocalStorage<{ requestId: string; envelope: boolean }>();
const rec = (s: string) => {
  const rid = requestCtx.getStore()?.requestId;
  console.log(`${new Date().toISOString()}  ${rid ? `[${rid.slice(0, 8)}] ` : ''}${s}`);
};
const sha = (s: string) => createHash('sha256').update(s).digest('hex');

/* ───────────────────────── sessions (demo: in-memory; real: per request) ───────────────────────── */
type Session = {
  user_id: string; account_id: string; persona: string; name: string; expires_at: number; refresh_token: string;
  /** When the person signed in (epoch ms). A refresh renews a session, it is not a new sign-in (see issue()). */
  signed_in_at: number;
  /** TRZ-334 · set for a Supabase-token session: the verified claims, which asUser hands to the database. */
  claims?: TokenClaims;
  /** TRZ-334 · the platform role the persona was derived from (Supabase-token sessions only). */
  account_role?: string;
};
const sessions = new Map<string, Session>();

/** TRZ-322 · demo mode, the ONE switch for the demo sign-in, /debug/net and demo bearer tokens (demoSignIn.ts). */
const DEMO_MODE = demoSignInEnabled();
/** TRZ-334 · verifies Supabase Auth access tokens. Without a secret or a project URL, real tokens are refused. */
const tokens = createTokenVerifier({
  jwtSecret: process.env.SUPABASE_JWT_SECRET || undefined,
  supabaseUrl: process.env.SUPABASE_URL || undefined,
  // TRZ-334 · stale keys in service, a stale set dropped, a key skipped: said in the log, or it is invisible.
  onJwksError: (e) => rec(`JWKS     ${e instanceof Error ? e.message : String(e)}`),
});
/**
 * DEC-19 sign-in state. A phone number is unique PER TENANT, not globally: migration 051's
 * field_personas_account_phone_uq is UNIQUE (account_id, phone), so one number may legitimately be
 * registered by a seat in more than one account. Keying this map by phone is right (one handset,
 * one code), but the VALUE may not collapse two tenants into one: it holds every candidate, which
 * is what stops this map re-introducing the ambiguity the resolver below exists to carry.
 */
type OtpCandidate = { demo_username: string; account_id: string; company: string };
const otpRequests = new Map<string, { code: string; candidates: OtpCandidate[]; expires_at: number; attempts: number }>();
/**
 * The second half of an ambiguous sign-in. A ticket is minted only AFTER a correct code, so it is
 * held by someone who has proved they have the handset; it is single use and short lived.
 */
const otpSelections = new Map<string, { phone: string; candidates: OtpCandidate[]; expires_at: number }>();
const OTP_SELECT_TTL_MS = 2 * 60_000;
const normalizePhone = (p: unknown): string | null => {
  const digits = String(p ?? '').replace(/[^\d+]/g, '');
  if (/^\+\d{10,15}$/.test(digits)) return digits;
  if (/^\d{10}$/.test(digits)) return `+91${digits}`;   // Indian mobile without a country code
  return null;
};
// Keyed to the PAIR, not the person. field_personas is `unique (account_id, user_id)` and has no
// unique constraint on user_id alone, so one person has a row at each company they work for. A token
// that remembered only the person could be renewed into the wrong company's session.
const refreshTokens = new Map<string, { user_id: string; account_id: string; revoked: boolean; signed_in_at: number }>();
let tok = 0;
const newTok = (p: string) => `${p}_${++tok}_${randomUUID().slice(0, 8)}`;

function issue(u: { user_id: string; account_id: string; persona: string; name: string }, rt?: string) {
  const refresh_token = rt ?? newTok('rt');
  if (!rt) refreshTokens.set(refresh_token, { user_id: u.user_id, account_id: u.account_id, revoked: false, signed_in_at: Date.now() });
  const access_token = newTok('at');
  // signed_in_at belongs to the refresh token, not to this access token: a refresh renews a session, it is not a new sign-in.
  sessions.set(access_token, { ...u, expires_at: Date.now() + ACCESS_TTL_MS, refresh_token, signed_in_at: refreshTokens.get(refresh_token)?.signed_in_at ?? Date.now() });
  // account_id is returned, not only kept. The device files every queued command, photo, cached
  // lorry receipt and sync cursor under (company, person) since its schema v8, because one person
  // can hold work for two companies on one handset and those pools must never merge. Without this
  // field the device writes everything under an unknown company and adopts it later, which works but
  // leaves the separation dormant. It is NOT a capability: the device never asserts it back, and
  // every request is still authorised from the bearer token alone.
  return {
    access_token, refresh_token, expires_in: Math.floor(ACCESS_TTL_MS / 1000),
    persona: u.persona, user_id: u.user_id, account_id: u.account_id, name: u.name,
  };
}

/**
 * Resolve one field seat by its demo_username and open a session on it. demo_username is GLOBALLY
 * unique (field_personas_demo_username_key), so this lookup cannot be ambiguous the way a phone
 * lookup can. accountId is supplied on the selection path only, where the tenant is the thing the
 * driver chose: the session must not open on a different account than the one they named, so the
 * filter is the point there rather than a belt on top of the unique key.
 */
async function issueForPersona(demoUsername: string, accountId?: string) {
  const { rows } = await pool.query(
    `select user_id, account_id, persona::text as persona, display_name
       from public.field_personas
      where demo_username=$1 and is_active and ($2::uuid is null or account_id=$2::uuid)`,
    [demoUsername, accountId ?? null]);
  const u = rows[0];
  if (!u) return null;
  return issue({ user_id: u.user_id, account_id: u.account_id, persona: u.persona, name: u.display_name });
}

/* ──────────────── run SQL as the session's authenticated user (RLS on) ──────────────── */
async function asUser<T>(sess: Session, fn: (q: (sql: string, p?: unknown[]) => Promise<pg.QueryResult<any>>) => Promise<T>): Promise<T> {
  const c = await pool.connect();
  try {
    await c.query('begin');
    // A Supabase-token session hands the database the VERIFIED claims as they were signed (aal included); a demo
    // session has no token, so it is given the same three claims it always was.
    await c.query(`select set_config('request.jwt.claims', $1, true)`,
      [JSON.stringify(sess.claims ?? { sub: sess.user_id, role: 'authenticated', aal: 'aal1' })]);
    await c.query('set local role authenticated');
    const out = await fn((sql, p) => c.query(sql, p as any[]));
    await c.query('commit');
    return out;
  } catch (e) { await c.query('rollback').catch(() => {}); throw e; }
  finally { c.release(); }
}

/** See LaneCtx.tenantFlag. Fixed query, boolean out, `dflt` when the row is absent or the read fails. */
async function tenantFlag(accountId: string, key: string, dflt: boolean): Promise<boolean> {
  try {
    const { rows } = await pool.query(`select value from public.tenant_config where account_id = $1 and key = $2`, [accountId, key]);
    return rows.length === 0 ? dflt : flagValue(rows[0].value, dflt);
  } catch { return dflt; }
}

/* ─────────────── TRZ-334 · a Supabase Auth token becomes a session for one of the caller's seats ─────────────── */
type SeatResult =
  | { ok: true; sess: Session }
  | { ok: false; code: number; body: Record<string, unknown> };

/**
 * When a Supabase session signed in (epoch ms), for /auth/me. Supabase stamps each sign-in method in `amr` (seconds);
 * `iat` moves on every token refresh, so it is only the fallback, and the request time the last resort. Cosmetic: it
 * labels the user menu and decides nothing.
 */
const signedInAtFrom = (c: TokenClaims): number => {
  const amr = Array.isArray(c.amr) ? (c.amr as Array<{ timestamp?: unknown }>) : [];
  const stamps = amr.map((m) => m?.timestamp).filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  if (stamps.length) return Math.max(...stamps) * 1000;
  return typeof c.iat === 'number' && Number.isFinite(c.iat) ? c.iat * 1000 : Date.now();
};

/**
 * The caller's seats are read AS THE CALLER (verified claims, role authenticated, RLS on): only their own
 * memberships, and only those whose platform role is a domestic operational seat (trz_personas_for_role is not
 * empty). The persona is its canonical (first) answer, the same one trz_session_authority gives.
 */
async function sessionFromToken(claims: TokenClaims, requestedAccount: string | null): Promise<SeatResult> {
  const probe: Session = { user_id: claims.sub, account_id: '', persona: '', name: '', expires_at: claims.exp * 1000, refresh_token: '', signed_in_at: signedInAtFrom(claims), claims };
  // TRZ-335 · the API asks for the authenticator step itself, by the web app's own rule (public.is_mfa_compliant: a
  // person with a verified factor must hold an aal2 token). Before this, the only refusal of such an aal1 token was a
  // side effect: the platform's MFA policies hide the memberships, so it read as "no seat".
  type SeatRow = { account_id: string; company: string; account_role: string; persona: string };
  const found = await asUser(probe, async (q) => {
    if ((await q(`select public.is_mfa_compliant() as ok`)).rows[0]?.ok !== true) return null;
    return (await q(
      // (trz_personas_for_role(role))[1] IS dom062's definition of trz_persona_for_role; the singular function is not
      // granted to `authenticated` and this query runs as the caller, so it asks the granted one for its first element.
      `select m.account_id, a.name as company, m.account_role, (public.trz_personas_for_role(m.account_role))[1]::text as persona
         from public.accounts_memberships m
         join public.accounts a on a.id = m.account_id
        where m.user_id = (select auth.uid())
          and cardinality(public.trz_personas_for_role(m.account_role)) > 0
        order by a.name, m.account_id`)).rows as SeatRow[];
  });
  if (found === null) return { ok: false, code: 403, body: { error: 'mfa_required', message: 'Enter the code from your authenticator app first.' } };
  const seats = found;

  let seat = seats[0];
  if (requestedAccount) {
    seat = seats.find((s) => s.account_id === requestedAccount);
    // The same answer whether the account does not exist or is someone else's: the header cannot be used to probe.
    if (!seat) return { ok: false, code: 403, body: { error: 'account_not_available', message: 'You do not have a seat at that company.' } };
  } else if (seats.length === 0) {
    return { ok: false, code: 403, body: { error: 'no_domestic_seat', message: 'Your account has no operations seat on this platform.' } };
  } else if (seats.length > 1) {
    return { ok: false, code: 409, body: {
      error: 'account_selection_required',
      message: 'You work for more than one company. Choose which one this request is for.',
      accounts: seats.map((s) => ({ account_id: s.account_id, company: s.company, role: s.account_role })),
    } };
  }
  const name = String(claims.user_metadata?.name ?? claims.user_metadata?.full_name ?? claims.email ?? 'user');
  return { ok: true, sess: {
    user_id: claims.sub, account_id: seat!.account_id, persona: seat!.persona, name,
    expires_at: claims.exp * 1000, refresh_token: '', signed_in_at: signedInAtFrom(claims), claims, account_role: seat!.account_role,
  } };
}

/* ───────────────────────── LR projection → the mobile's LrCard ───────────────────────── */
async function lrCard(q: (sql: string, p?: unknown[]) => Promise<pg.QueryResult<any>>, lrId: string) {
  const { rows } = await q(`
    select hr.*, ms.flight_number, ms.mawb_number as ms_mawb,
           lo.city_name as origin_city, ld.city_name as dest_city,
           d.full_name as driver_name, v.vehicle_number
    from public.house_records hr
    left join public.master_shipments ms on ms.id = hr.master_shipment_id
    left join public.locations lo on lo.id = hr.origin_location_id
    left join public.locations ld on ld.id = hr.destination_location_id
    left join public.drivers d on d.id = hr.driver_id
    left join public.vehicles v on v.id = hr.vehicle_id
    where hr.id = $1`, [lrId]);
  const r = rows[0]; if (!r) return null;
  const pk = (await q(`select pieces, length_cm, breadth_cm, height_cm, packaging from public.lr_packages where house_record_id=$1`, [lrId])).rows;
  const refs = (await q(`select customer_invoice_number, e_way_bill_number, part_numbers, quantities from public.lr_customer_refs where house_record_id=$1 order by captured_at`, [lrId])).rows;
  const customerRefs: any[] = [];
  for (const x of refs) {
    if (x.customer_invoice_number) customerRefs.push({ kind: 'invoice', value: x.customer_invoice_number });
    if (x.e_way_bill_number) customerRefs.push({ kind: 'eway_bill', value: x.e_way_bill_number });
    (x.part_numbers ?? []).forEach((p: string, i: number) => customerRefs.push({ kind: 'part', value: p, quantity: x.quantities?.[i] }));
  }
  return {
    // camelCase: the screens' LrCard
    lrId: r.id, lrNumber: r.lr_number, status: r.status, lrDate: String(r.created_at).slice(0, 10),
    paymentMode: String(r.payment_mode).toUpperCase(),
    consignor: { name: r.consignor_name, address: r.consignor_address ?? '', pin: r.consignor_pin ?? '', gstin: r.consignor_gstin ?? undefined },
    consignee: { name: r.consignee_name, address: r.consignee_address ?? '', pin: r.consignee_pin ?? '', gstin: r.consignee_gstin ?? undefined },
    declaredPieces: r.declared_pieces ?? 0, declaredGrossKg: r.gross_weight_declared ?? 0, commodity: r.commodity ?? '',
    packages: pk.map((p) => ({ pieces: p.pieces, lengthCm: p.length_cm, widthCm: p.breadth_cm, heightCm: p.height_cm, packaging: p.packaging ?? '' })),
    originCity: r.origin_city ?? r.origin_state ?? '', destinationCity: r.dest_city ?? r.destination_state ?? '',
    chargeableWeightKg: r.chargeable_weight ?? undefined, airlineConfirmedGrossKg: r.airline_confirmed_weight ?? undefined,
    actualGrossKg: r.gross_weight_actual ?? undefined,
    masterShipmentId: r.master_shipment_id ?? undefined, masterShipmentRef: r.flight_number ?? undefined, mawbNumber: r.ms_mawb ?? undefined,
    customerRefs, sfrNumber: r.sfr_number ?? undefined, vehicleNumber: r.vehicle_number ?? undefined, driverName: r.driver_name ?? undefined,
    pickedUpAt: r.picked_up_at ?? undefined, deliveredAt: r.delivered_at ?? undefined, recipientName: r.recipient_name ?? undefined,
    // snake_case: what pull.ts writes into cached_lr's columns
    lr_number: r.lr_number, customer_name: r.consignee_name, pickup_address: r.consignor_address ?? '', actual_gross_weight: r.gross_weight_actual ?? null,
  };
}

/* ───────────────────────── commands ───────────────────────── */
const ALLOWED: Record<string, string[]> = {
  driver: ['ConfirmPickup', 'UpdateCustomerRefs'],
  airport: ['ConfirmAirportArrival', 'ConfirmAirlineWeight', 'AssignMAWB'],
  delivery: ['ConfirmDelivery', 'CapturePOD', 'MarkPODReceived'],
  supervisor: ['ConfirmPickup', 'UpdateCustomerRefs', 'ConfirmAirportArrival', 'ConfirmAirlineWeight', 'AssignMAWB', 'ConfirmDelivery', 'CapturePOD', 'MarkPODReceived'],
  operations: ['ConfirmPickup', 'UpdateCustomerRefs', 'ConfirmAirportArrival', 'ConfirmAirlineWeight', 'AssignMAWB', 'ConfirmDelivery', 'CapturePOD', 'MarkPODReceived'],
};
type Q = (sql: string, p?: unknown[]) => Promise<pg.QueryResult<any>>;

/**
 * Tenant configuration, read through the domain ConfigService over THIS session's
 * authenticated connection (RLS scopes tenant_config to the caller's account). Built
 * per transaction so a change to tenant_config is seen by the very next command;
 * nothing is cached across requests.
 */
const configFor = (q: Q) => new ConfigService(async (accountId) =>
  (await q(`select key, value from public.tenant_config where account_id=$1`, [accountId])).rows);

/** The tenant_config key for an LR's transport mode: house_records.mode 'air_a2a' -> volumetric_divisor.AIR_A2A (docs/01 §5 codes). */
const divisorKey = (mode: string) => `volumetric_divisor.${String(mode).toUpperCase()}`;

/**
 * A client-supplied instant (ISO-8601) validated before it reaches SQL. null/undefined
 * pass through as null; anything unparseable is reported so the command can be
 * REJECTED with a reason instead of failing as a 500 the device would retry forever.
 */
function clientInstant(v: unknown): { iso: string | null } | { bad: string } {
  if (v === null || v === undefined || v === '') return { iso: null };
  const d = new Date(String(v));
  return Number.isNaN(d.getTime()) ? { bad: String(v) } : { iso: d.toISOString() };
}
type Outcome = { result: 'ACCEPTED'; server_version: number } | { result: 'REJECTED'; reason: string };

async function emit(q: Q, sess: Session, entityType: string, entityId: string, eventType: string, payload: any, opId: string): Promise<number> {
  const r = await q(`select public.emit_domain_event($1,$2,$3,$4,$5::jsonb,'mobile',null,$6) as id`,
    [sess.account_id, entityType, entityId, eventType, JSON.stringify(payload ?? {}), opId]);
  return Number(r.rows[0].id);
}

/**
 * Chargeable = MAX(authoritative, volumetric), docs/01 §5. The divisor is the TENANT'S
 * configured value for the LR's mode (migration 004 seeds it into tenant_config; the
 * ConfigService reads it). There is deliberately no compiled-in fallback: an account
 * with no divisor row fails loudly (MissingConfigValueError -> 500, transaction rolled
 * back, nothing recorded) rather than billing off a number nobody configured.
 */
async function recomputeChargeable(q: Q, sess: Session, lrId: string): Promise<{ chargeable: number; divisor: number } | null> {
  const { rows } = await q(`select mode, gross_weight_actual, airport_weight, airline_confirmed_weight from public.house_records where id=$1`, [lrId]);
  const r = rows[0]; if (!r) return null;
  // ASM-03: airline > airport > driver
  const authoritative = r.airline_confirmed_weight ?? r.airport_weight ?? r.gross_weight_actual ?? null;
  if (authoritative == null) return null;
  const cfg = configFor(q), scope = { accountId: sess.account_id };
  const divisor = await cfg.getRequired<number>(divisorKey(r.mode), scope);
  // docs/01 §5: RAIL is "divide by 28,000 then multiply by 4"; the multiplier is configuration too (004)
  const multiplier = String(r.mode).toUpperCase() === 'RAIL' ? await cfg.getRequired<number>('volumetric_multiplier.RAIL', scope) : 1;
  const pk = (await q(`select pieces, length_cm, breadth_cm, height_cm from public.lr_packages where house_record_id=$1`, [lrId])).rows;
  const volumetric = pk.reduce((s, p) => s + ((p.pieces * p.length_cm * p.breadth_cm * p.height_cm) / divisor) * multiplier, 0);
  const chargeable = Math.max(Number(authoritative), Math.round(volumetric * 100) / 100);
  requireOneRow(await q(`update public.house_records set chargeable_weight=$2, last_modified=now() where id=$1`, [lrId, chargeable]), 'house_records', 'update of the chargeable weight');
  return { chargeable, divisor };
}

async function handleCommand(q: Q, sess: Session, cmd: any): Promise<Outcome> {
  const { command_type: type, entity_id: id, payload: p = {}, operation_id: op } = cmd;
  if (!(ALLOWED[sess.persona] ?? []).includes(type)) {
    return { result: 'REJECTED', reason: `Your role (${sess.persona}) cannot perform ${type}. This was decided by the server, not the app.` };
  }
  const lr = async () => (await q(`select * from public.house_records where id=$1`, [id])).rows[0];
  const need = (row: any, ...states: string[]) =>
    !row ? { result: 'REJECTED' as const, reason: 'This LR is not visible to your account.' } :
    !states.includes(row.status) ? { result: 'REJECTED' as const, reason: `${type} needs the LR to be ${states.join(' or ')}; it is ${row.status}.` } : null;
  /**
   * The field path's hard gate on `house_records.status` — the same single source of legality
   * routes/ops.ts's `moveLr` enforces for the desktop (guardLrTransition, packages/domain/src/
   * lrStateMachine.ts). Every status write below goes through this, not through `need`'s
   * hand-picked state lists, so an out-of-order field command is refused the same shape the
   * desktop gives: which LR, what it is, what it cannot become, and why.
   */
  const guardStatus = (row: any, to: LrStatus, note: string): Outcome | null => {
    if (!row) return { result: 'REJECTED', reason: 'This LR is not visible to your account.' };
    const guard = guardLrTransition(row.status as LrStatus, to, { occurredAt: new Date().toISOString(), actor: sess.user_id, note });
    if (guard.ok) return null;
    return { result: 'REJECTED', reason: `${row.lr_number} is ${row.status}; it cannot become ${to}. (${guard.reason})` };
  };

  // Admission above is by PERSONA, which the database never looks at; the dom124 gate on house_records looks at the seat's
  // platform role. A seat whose role no longer matches its persona passes the check above and is HIDDEN from the row: its
  // UPDATE changes no row and raises nothing. So every UPDATE below goes through requireOneRow (./changedRows.ts), which
  // refuses the command, rolls the transaction back and records nothing when a statement does not change the one row it names.
  switch (type) {
    case 'ConfirmPickup': {
      const row = await lr(); const bad = guardStatus(row, 'picked_up', 'Picked up (field)'); if (bad) return bad;
      if (row.airline_confirmed_weight != null && Number(row.airline_confirmed_weight) !== Number(p.actual_gross_weight)) {
        // ASM-09 placeholder copy · critical-field conflict, server value shown
        return { result: 'REJECTED', reason: `[ASM-09 copy] Airport already confirmed ${row.airline_confirmed_weight} kg with the airline. Your ${p.actual_gross_weight} kg cannot be applied. Confirm the correct weight with ops.` };
      }
      // "Pickup confirmed with timestamp" (docs/01 §8 step 4, proposal row M1): the moment the
      // driver confirmed, which offline is long before this command drains. Precedence:
      // an explicit payload.picked_up_at, else the command's captured_at (docs/10 §3: the
      // device clock at enqueue). Never now(): that is the drain time, and it is what the
      // event's occurred_at already records. Absent both, the column stays null - not invented.
      const explicit = clientInstant(p.picked_up_at), captured = clientInstant(cmd.captured_at);
      if ('bad' in explicit) return { result: 'REJECTED', reason: `picked_up_at "${explicit.bad}" is not a valid timestamp.` };
      if ('bad' in captured) return { result: 'REJECTED', reason: `captured_at "${captured.bad}" is not a valid timestamp.` };
      const pickedUpAt = explicit.iso ?? captured.iso;
      requireOneRow(await q(`update public.house_records set status='picked_up', gross_weight_actual=$2, declared_pieces=coalesce($3, declared_pieces),
                 picked_up_at=coalesce($4::timestamptz, $5::timestamptz), last_modified=now() where id=$1`,
        [id, p.actual_gross_weight ?? null, p.actual_pieces ?? null, explicit.iso, captured.iso]), 'house_records', 'update that records the pickup');
      await insertRefs(q, sess, id, p.customer_refs, cmd);
      const w = await recomputeChargeable(q, sess, id);
      await emit(q, sess, 'lr', id, 'WEIGHT_UPDATED', { source: 'driver', kg: p.actual_gross_weight, chargeable: w?.chargeable ?? null, divisor: w?.divisor ?? null }, op);
      return { result: 'ACCEPTED', server_version: await emit(q, sess, 'lr', id, 'PICKUP_COMPLETED', { ...p, picked_up_at: pickedUpAt }, op) };
    }
    case 'UpdateCustomerRefs': {
      const row = await lr(); const bad = need(row, 'assigned', 'picked_up'); if (bad) return bad;
      await insertRefs(q, sess, id, p.customer_refs, cmd);
      return { result: 'ACCEPTED', server_version: await emit(q, sess, 'lr', id, 'CUSTOMER_REFS_UPDATED', p, op) };
    }
    case 'ConfirmAirportArrival': {
      const row = await lr(); const bad = guardStatus(row, 'at_airport', 'Arrived at airport (field)'); if (bad) return bad;
      requireOneRow(await q(`update public.house_records set status='at_airport', last_modified=now() where id=$1`, [id]), 'house_records', 'update that records the arrival at the airport');
      return { result: 'ACCEPTED', server_version: await emit(q, sess, 'lr', id, 'AIRPORT_RECEIVED', p, op) };
    }
    case 'ConfirmAirlineWeight': {
      const row = await lr(); const bad = need(row, 'at_airport'); if (bad) return bad;
      requireOneRow(await q(`update public.house_records set airline_confirmed_weight=$2, last_modified=now() where id=$1`, [id, p.airline_confirmed_gross_weight]), 'house_records', 'update that records the airline weight');
      const w = await recomputeChargeable(q, sess, id);
      return { result: 'ACCEPTED', server_version: await emit(q, sess, 'lr', id, 'WEIGHT_UPDATED', { source: 'airline', kg: p.airline_confirmed_gross_weight, chargeable: w?.chargeable ?? null, divisor: w?.divisor ?? null }, op) };
    }
    case 'AssignMAWB': {
      // 23 Aug (TRZ-MAS, AT-OPS-011). This case used to BE the implementation: an update of
      // master_shipments.mawb_number, then MAWB_ASSIGNED, then one PRE_ALERT_GENERATED per linked
      // LR, all by hand. That made the correctness of the one act that starts the pre-alert chain a
      // property of THIS handler, and every other writer - a seed, the ops desktop, psql - silently
      // did not have it. It is now public.assign_mawb (migration 089), which does exactly the same
      // three things in one transaction, is the ONLY thing migration 090 lets write the column, and
      // is what routes/ops.ts calls too. The visible behaviour of this endpoint is unchanged; where
      // the behaviour LIVES is the change.
      const ms = (await q(`select id, mawb_number from public.master_shipments where id=$1`, [id])).rows[0];
      if (!ms) return { result: 'REJECTED', reason: 'This master shipment is not visible to your account.' };
      // SAVEPOINT: a refusal from assign_mawb is a Postgres exception, which aborts the enclosing
      // transaction. Without this, returning REJECTED would fail on the processed_operations insert
      // that records the rejection. The hand-written version this replaces had the same latent
      // defect around its own 23505 catch; nothing ever made the unique index fire.
      await q('savepoint assign_mawb');
      try {
        const out = (await q(`select public.assign_mawb($1::uuid,$2::uuid,$3::text,$4::uuid,'mobile',$5::text) as r`,
          [sess.account_id, id, p.mawb_number ?? null, op, cmd.device_id ?? null])).rows[0].r;
        await q('release savepoint assign_mawb');
        // event_id is the MAWB_ASSIGNED row; on a re-entry it is the one that recorded the original
        // assignment, so the device's cursor still advances past its own command either way.
        return { result: 'ACCEPTED', server_version: Number(out.event_id ?? 0) };
      } catch (e: any) {
        await q('rollback to savepoint assign_mawb');
        // The database owns the refusal copy now, ASM-09 wording included, so the two screens
        // cannot drift apart on what they tell a person.
        if (['23505', '23514', '42501', 'P0002'].includes(String(e?.code))) {
          return { result: 'REJECTED', reason: String(e.message) };
        }
        throw e;
      }
    }
    case 'ConfirmDelivery': {
      const row = await lr(); const bad = guardStatus(row, 'delivered', 'Delivered (field)'); if (bad) return bad;
      requireOneRow(await q(`update public.house_records set status='delivered', delivered_at=$2, recipient_name=$3, last_modified=now() where id=$1`, [id, p.delivered_at ?? new Date().toISOString(), p.recipient_name ?? null]), 'house_records', 'update that records the delivery');
      return { result: 'ACCEPTED', server_version: await emit(q, sess, 'lr', id, 'DELIVERY_COMPLETED', p, op) };
    }
    case 'CapturePOD': {
      const row = await lr(); const bad = need(row, 'delivered', 'pod_received'); if (bad) return bad;
      return { result: 'ACCEPTED', server_version: await emit(q, sess, 'lr', id, 'POD_CAPTURED', { photo_operation_id: p.photo_operation_id }, op) };
    }
    case 'MarkPODReceived': {
      const row = await lr(); const bad = guardStatus(row, 'pod_received', 'POD received (field)'); if (bad) return bad;
      requireOneRow(await q(`update public.house_records set status='pod_received', pod_received_at=now(), last_modified=now() where id=$1`, [id]), 'house_records', 'update that records the POD');
      return { result: 'ACCEPTED', server_version: await emit(q, sess, 'lr', id, 'POD_RECEIVED', p, op) };
    }
    default: return { result: 'REJECTED', reason: `Unknown command ${type}.` };
  }
}

async function insertRefs(q: Q, sess: Session, lrId: string, refs: any[] | undefined, cmd: any) {
  if (!refs?.length) return;
  const inv = refs.find((r) => r.kind === 'invoice')?.value ?? null;
  const ewb = refs.find((r) => r.kind === 'eway_bill')?.value ?? null;
  const parts = refs.filter((r) => r.kind === 'part');
  await q(`insert into public.lr_customer_refs (account_id, house_record_id, customer_invoice_number, e_way_bill_number, part_numbers, quantities, captured_by_device)
           values ($1,$2,$3,$4,$5,$6,$7)`,
    [sess.account_id, lrId, inv, ewb, parts.map((r) => r.value), parts.map((r) => r.quantity ?? 0), cmd.device_id ?? null]);
}

/* ───────────────────────── http ───────────────────────── */
/**
 * Every JSON answer goes through here. A contract-3 request gets the D6b envelope (TRZ-334); everything else gets the
 * body exactly as before. The request id header is set once per request in the handler, so raw answers carry it too.
 */
const json = (res: http.ServerResponse, code: number, body: unknown) => {
  const ctx = requestCtx.getStore();
  let out = body;
  if (ctx?.envelope) {
    if (code < 400) {
      out = { data: body, meta: { requestId: ctx.requestId, timestamp: new Date().toISOString() } };
    } else {
      const { error, message, details, ...rest } = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>;
      out = {
        error: { code: String(error ?? 'error').toUpperCase(), message: String(message ?? ''), details: Array.isArray(details) ? details : [], ...rest },
        meta: { requestId: ctx.requestId },
      };
    }
  }
  res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
};
/** The caller's own request id when it is a sane token, else a new one. */
const requestIdFrom = (h: string | string[] | undefined) =>
  (typeof h === 'string' && /^[A-Za-z0-9._:-]{8,128}$/.test(h)) ? h : randomUUID();
const readBody = (req: http.IncomingMessage) => new Promise<string>((r) => { let b = ''; req.on('data', (c) => b += c); req.on('end', () => r(b)); });

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const server = http.createServer((req, res) => {
  // D6b · the request id is made at the edge, before anything else, so every answer and every log line carries it.
  const requestId = requestIdFrom(req.headers['x-request-id']);
  res.setHeader('x-request-id', requestId);
  const envelope = Number(req.headers['x-contract-version'] ?? 0) >= ENVELOPE_CONTRACT;
  void requestCtx.run({ requestId, envelope }, () => handle(req, res));
});

async function handle(req: http.IncomingMessage, res: http.ServerResponse) {
  const url = new URL(req.url ?? '/', 'http://x');
  try {
    if (url.pathname === '/version') { rec(`VERSION  min_client=${MIN_CLIENT_CONTRACT} server=${SERVER_CONTRACT}`); return json(res, 200, { min_client_contract: MIN_CLIENT_CONTRACT, server_contract: SERVER_CONTRACT }); }

    // TRZ-322 · demo sign-in and the network simulator exist only in demo mode (TRIZEL_DEMO_MODE=1, not production).
    // Refused before anything reads field_personas or touches the simulator. TRZ-334 adds /auth/refresh to the list.
    if (!DEMO_MODE && isDemoOnlyPath(url.pathname)) {
      rec(`DEMO     ${url.pathname} refused: demo mode is off`);
      return json(res, 404, { error: 'demo_sign_in_unavailable', message: 'Demo sign-in is not available. Sign in through the Trizel platform.' });
    }
    if (req.method === 'POST' && url.pathname === '/auth/login') {
      const cr = JSON.parse(await readBody(req) || '{}');
      const { rows } = await pool.query(`select fp.user_id, fp.account_id, fp.persona::text as persona, fp.display_name, fp.demo_secret_hash
                                          from public.field_personas fp where fp.demo_username=$1 and fp.is_active`, [String(cr.username ?? '').toLowerCase()]);
      const u = rows[0];
      if (!u || u.demo_secret_hash !== sha(String(cr.password ?? ''))) { rec(`LOGIN    FAILED ${cr.username}`); return json(res, 401, { error: 'invalid_credentials' }); }
      const out = issue({ user_id: u.user_id, account_id: u.account_id, persona: u.persona, name: u.display_name });
      rec(`LOGIN    ${cr.username} -> persona=${u.persona} (server-resolved from field_personas)`);
      return json(res, 200, out);
    }
    if (req.method === 'POST' && url.pathname === '/auth/refresh') {
      const { refresh_token } = JSON.parse(await readBody(req) || '{}');
      const r = refreshTokens.get(refresh_token);
      if (!r || r.revoked) { rec(`REFRESH  unknown/revoked refresh token`); return json(res, 401, { error: 'invalid_refresh' }); }
      // Resolved by (user_id, account_id), which is field_personas' own unique key. It used to be
      // `where user_id=$1 limit 1`: for a person with a seat at two companies that returns whichever
      // row the planner happened to pick, so a refresh could silently renew the session into the
      // OTHER company. A refresh renews a session; it must never move it.
      const { rows } = await pool.query(
        `select user_id, account_id, persona::text as persona, display_name
           from public.field_personas
          where user_id=$1 and account_id=$2 and is_active`,
        [r.user_id, r.account_id]);
      const u = rows[0];
      // The seat is gone, or deactivated, since the token was minted. Nothing to renew: a fresh
      // sign-in is the only way back, and it fails CLOSED rather than guessing another seat.
      if (!u) {
        refreshTokens.set(refresh_token, { ...r, revoked: true });
        rec(`REFRESH  REFUSED, the seat this token was minted for is gone or inactive`);
        return json(res, 401, { error: 'invalid_refresh' });
      }
      // RE-READ THE FLAG, with nothing awaited between this check and issue(). The check at the top of this
      // route ran BEFORE the database round trip above, and a sign-out that lands during that await revokes the
      // token and deletes its sessions; without this line the refresh then resumed and minted a fresh access
      // token for a session the person had just ended (measured: 40 of 40 races, a 4 hour token on the cockpit).
      // JavaScript runs this check and issue() as one uninterrupted step, so a logout is either wholly before
      // it (refused here) or wholly after it (and then deletes the token issued here).
      if (refreshTokens.get(refresh_token)?.revoked !== false) {
        rec(`REFRESH  REFUSED, signed out while the refresh was in flight`);
        return json(res, 401, { error: 'invalid_refresh' });
      }
      const out = issue({ user_id: u.user_id, account_id: u.account_id, persona: u.persona, name: u.display_name }, refresh_token);
      rec(`REFRESH  ok -> ${u.persona} @ ${u.account_id}`); return json(res, 200, out);
    }
    /**
     * Sign out, for real. Until this route the harness "signed out" by forgetting its tokens in the
     * browser, which left the refresh token valid on the server: anyone holding a copy could mint a
     * fresh access token afterwards. This revokes the refresh token (so /auth/refresh answers 401
     * from now on) and ends every access token that was minted from it.
     *
     * It is deliberately NOT behind the bearer check below: a tab whose access token has already
     * expired must still be able to sign out. The caller names the session it is ending with its own
     * refresh token (body) and/or its current access token (bearer); neither is guessable, so holding
     * one is the proof of ownership. Always 200 and idempotent, so a second click, a retry or an
     * unknown token reveals nothing about which tokens exist.
     */
    if (req.method === 'POST' && url.pathname === '/auth/logout') {
      let body: any = {};
      try { body = JSON.parse(await readBody(req) || '{}'); } catch { body = {}; }
      const held = new Set<string>();
      if (typeof body?.refresh_token === 'string' && body.refresh_token) held.add(body.refresh_token);
      const bearer = (req.headers.authorization ?? '').replace(/^Bearer /, '');
      const live = bearer ? sessions.get(bearer) : undefined;
      if (live) held.add(live.refresh_token);
      let revoked = 0, ended = 0;
      for (const rt of held) {
        const r = refreshTokens.get(rt);
        if (r && !r.revoked) { refreshTokens.set(rt, { ...r, revoked: true }); revoked++; }
        for (const [at, s] of sessions) if (s.refresh_token === rt) { sessions.delete(at); ended++; }
      }
      rec(`LOGOUT   refresh tokens revoked=${revoked}, access tokens ended=${ended}`);
      return json(res, 200, { ok: true });
    }
    // ── DEC-19 · phone + one-time code sign-in for field staff (demo implementation) ──────────
    // Production = Supabase phone auth with an India-DLT SMS provider. Here the code is issued by
    // this server and, in demo mode, returned to the client so the walkthrough needs no SMS.
    if (req.method === 'POST' && url.pathname === '/auth/otp/request') {
      const { phone } = JSON.parse(await readBody(req) || '{}');
      const norm = normalizePhone(phone);
      if (!norm) return json(res, 400, { error: 'invalid_phone', message: 'Enter the mobile number with its country code.' });
      // No account filter is possible here and none is wanted: no session exists yet, so there is
      // no tenant to scope to. That is why this one query runs on the owner pool with RLS bypassed.
      // What is NOT optional is the ordering and the multi-row case. phone is unique per ACCOUNT,
      // so this may legitimately return one row per tenant, and `rows[0]` off an unordered scan
      // used to sign the driver into whichever row the heap surfaced first. RLS then scoped
      // everything downstream correctly to the WRONG company, which is the worst shape the bug
      // could take: nothing looks broken.
      const { rows } = await pool.query(
        `select fp.demo_username, fp.account_id, a.name as company
           from public.field_personas fp
           join public.accounts a on a.id = fp.account_id
          where fp.phone=$1 and fp.is_active
          order by a.name, fp.demo_username`, [norm]);
      const candidates: OtpCandidate[] = rows.map((r) => ({ demo_username: r.demo_username, account_id: r.account_id, company: r.company }));
      // A fresh code for every request (TRZ-322): there is no fixed code to know in advance.
      const code = newOtpCode();
      if (candidates.length) otpRequests.set(norm, { code, candidates, expires_at: Date.now() + 5 * 60_000, attempts: 0 });
      rec(`OTP-REQ  ${norm} -> ${candidates.length === 0 ? 'unknown number, nothing issued'
        : candidates.length === 1 ? `code issued for ${candidates[0]!.demo_username}`
        : `code issued; ${candidates.length} TENANTS claim this number (${candidates.map((c) => `${c.company}/${c.demo_username}`).join(' | ')}), the driver will be asked which. Usually a data-entry error worth correcting.`}`);
      // Same answer either way, so a phone number cannot be probed for registration. The NUMBER of
      // tenants that matched must not change this response either, for exactly the same reason.
      return json(res, 200, { sent: true, ...(candidates.length && DEMO_MODE ? { demo: true, demo_code: code } : {}) });
    }
    if (req.method === 'POST' && url.pathname === '/auth/otp/verify') {
      const { phone, code } = JSON.parse(await readBody(req) || '{}');
      const norm = normalizePhone(phone);
      const r = norm ? otpRequests.get(norm) : undefined;
      if (!r || r.expires_at < Date.now() || ++r.attempts > 5 || String(code) !== r.code) {
        if (r && (r.attempts > 5 || r.expires_at < Date.now())) otpRequests.delete(norm!);
        rec(`OTP-FAIL ${norm ?? '?'}`);
        return json(res, 401, { error: 'invalid_code', message: 'That code is not right or has expired. Ask for a new one.' });
      }
      otpRequests.delete(norm!);                        // a code works once, on either branch below
      // More than one tenant has registered this handset. Both registrations are legitimate, so
      // there is nothing to guess between: ask. The code has already been accepted, which proves
      // the caller holds the number, so naming the companies here discloses them to the person who
      // owns them and is not an enumeration leak - /auth/otp/request above said nothing. No
      // session is issued on this path, so a client that does not yet draw the picker fails CLOSED
      // with a readable message instead of landing in an arbitrary company.
      if (r.candidates.length > 1) {
        const selection_token = newTok('sel');
        otpSelections.set(selection_token, { phone: norm!, candidates: r.candidates, expires_at: Date.now() + OTP_SELECT_TTL_MS });
        rec(`OTP-PICK ${norm} -> ${r.candidates.length} tenants (${r.candidates.map((c) => c.company).join(' | ')}), selection required, NO session issued`);
        return json(res, 409, {
          error: 'account_selection_required',
          message: 'This number is registered with more than one company. Choose which one you are signing in for.',
          selection_token,
          expires_in: Math.floor(OTP_SELECT_TTL_MS / 1000),
          accounts: r.candidates.map((c) => ({ account_id: c.account_id, company: c.company })),
        });
      }
      const out = await issueForPersona(r.candidates[0]!.demo_username);
      if (!out) return json(res, 401, { error: 'invalid_code' });
      rec(`OTP-OK   ${norm} -> persona=${out.persona} (server-resolved from field_personas)`);
      return json(res, 200, out);
    }
    // The second half of an ambiguous sign-in: the driver has proved the handset and now names the
    // company. The chosen account must be one of the candidates recorded when the code was
    // accepted, so this cannot be pointed at a tenant the number is not registered with.
    if (req.method === 'POST' && url.pathname === '/auth/otp/select') {
      const { selection_token, account_id } = JSON.parse(await readBody(req) || '{}');
      const tk = String(selection_token ?? '');
      const s = tk ? otpSelections.get(tk) : undefined;
      if (!s || s.expires_at < Date.now()) {
        if (s) otpSelections.delete(tk);
        rec(`OTP-SEL  unknown or expired selection token`);
        return json(res, 401, { error: 'invalid_selection', message: 'That sign-in attempt has expired. Ask for a new code.' });
      }
      const chosen = s.candidates.find((c) => c.account_id === String(account_id ?? ''));
      if (!chosen) {
        rec(`OTP-SEL  ${s.phone} -> REFUSED, the chosen account is not one of the ${s.candidates.length} this number is registered with`);
        return json(res, 403, { error: 'account_not_offered', message: 'That company is not one this number is registered with.' });
      }
      otpSelections.delete(tk);                                 // single use, like the code before it
      const out = await issueForPersona(chosen.demo_username, chosen.account_id);
      if (!out) return json(res, 401, { error: 'invalid_selection' });
      rec(`OTP-OK   ${s.phone} -> persona=${out.persona} in ${chosen.company} (tenant chosen by the driver)`);
      return json(res, 200, out);
    }
    if (req.method === 'POST' && url.pathname === '/debug/net') {
      const j = JSON.parse(await readBody(req) || '{}'); net.latencyMs = Number(j.latencyMs) || 0; net.dropRate = Number(j.dropRate) || 0;
      rec(`NET      latency=${net.latencyMs}ms drop=${net.dropRate}`); return json(res, 200, net);
    }

    // ── protected ────────────────────────────────────────────────────────────
    const cv = Number(req.headers['x-contract-version'] ?? 0);
    if (cv < MIN_CLIENT_CONTRACT) return json(res, 426, { error: 'client_too_old', message: 'Update the app to continue.', min_client_contract: MIN_CLIENT_CONTRACT, server_contract: SERVER_CONTRACT });
    if (cv > SERVER_CONTRACT) return json(res, 409, { error: 'server_too_old', message: 'Server is behind the app.', min_client_contract: MIN_CLIENT_CONTRACT, server_contract: SERVER_CONTRACT });
    const at = (req.headers.authorization ?? '').replace(/^Bearer /, '');
    let sess = demoSessionFor(sessions, at, DEMO_MODE);
    // TRZ-334 · a Supabase Auth access token. Verified on every request; the seat is resolved as the caller.
    if (!sess && looksLikeJwt(at)) {
      if (!tokens.enabled) { rec(`401      ${url.pathname} -> invalid_token (no SUPABASE_JWT_SECRET or SUPABASE_URL configured)`); return json(res, 401, { error: 'invalid_token' }); }
      let claims: TokenClaims;
      try {
        claims = await tokens.verify(at);
      } catch (e) {
        if (e instanceof TokenError) { rec(`401      ${url.pathname} -> ${e.code} (${e.message})`); return json(res, 401, { error: e.code }); }
        // No usable signing keys: the server's problem, not the caller's. A fixed answer; the detail (URL included) is logged only.
        if (e instanceof JwksUnavailableError) {
          rec(`503      ${url.pathname} -> auth_unavailable (${e.detail})`);
          return json(res, 503, { error: 'auth_unavailable', message: 'Sign-in cannot be checked right now. Try again shortly.' });
        }
        throw e;
      }
      const wanted = req.headers['x-account-id'];
      if (wanted !== undefined && (typeof wanted !== 'string' || !UUID_RE.test(wanted))) {
        return json(res, 400, { error: 'invalid_account_id', message: 'x-account-id must be a company id.' });
      }
      const seat = await sessionFromToken(claims, (wanted as string | undefined) ?? null);
      if (!seat.ok) { rec(`${seat.code}      ${url.pathname} -> ${String(seat.body.error)} for ${claims.sub.slice(0, 8)}`); return json(res, seat.code, seat.body); }
      sess = seat.sess;
      rec(`TOKEN    ${sess.persona} (${sess.account_role}) @ ${sess.account_id.slice(0, 8)} for ${sess.user_id.slice(0, 8)}`);
    }
    if (!sess) { rec(`401      ${url.pathname} -> invalid_token`); return json(res, 401, { error: 'invalid_token' }); }
    if (Date.now() > sess.expires_at) { rec(`401      ${url.pathname} -> token_expired`); return json(res, 401, { error: 'token_expired' }); }

    /**
     * Who am I, and what will the server let me do. The desk screens ask this once after sign-in to
     * fill the user menu and to HIDE buttons the server would refuse. It is a mirror, not a second
     * rule: every `can` flag (built in authMe.ts) is read from the very same sets the routes enforce (DESK_PERSONAS
     * in routes/fin.ts, REPORT_PERSONAS and PROJECTION_PERSONAS in routes/rpt.ts, OPS_ALLOWED in
     * routes/ops.ts, CREATE_PERMISSIONS in invoiceService). Hiding a button is a courtesy; the route
     * still refuses the call, and nothing here loosens that.
     *
     * Reachable by every authenticated principal, a customer included (the portal's user menu uses it).
     * It describes only the caller's own seat and carries no money and no other tenant's data.
     */
    if (req.method === 'GET' && url.pathname === '/auth/me') {
      // The platform authority is the one fact the permission flags cannot be built without, so a failure to
      // read it is a 503 and never a 200 with every flag false (buildMe returns null for a missing authority).
      // The two cosmetic facts below degrade to the demo table's answer instead: a missing company name or role
      // label changes a label, not what the seat may do.
      let authority: Awaited<ReturnType<typeof resolveAuthority>> = null;
      try { authority = await asUser(sess, (q) => resolveAuthority(q, sess.account_id)); } catch (e: any) { rec(`ME       authority read failed: ${e?.message ?? e}`); }
      const soft = async <T>(fn: (q: Q) => Promise<T>): Promise<T | null> => { try { return await asUser(sess, fn); } catch { return null; } };
      const accountName = await soft(async (q) => (await q(`select name from public.accounts where id=$1`, [sess.account_id])).rows[0]?.name ?? null);
      const matrixName = authority
        ? await soft(async (q) => (await q(`select display_name from public.trz_permission_matrix where role_name=$1`, [authority!.account_role])).rows[0]?.display_name ?? null)
        : null;
      // The receivables switch (an absent row, or a failed read, means true: show, as today). Read as the seat itself.
      const receivables = (await soft(async (q) => {
        const row = (await q(`select value from public.tenant_config where account_id=$1 and key=$2`, [sess.account_id, RECEIVABLES_KEY])).rows[0];
        return row ? flagValue(row.value, true) : true;
      })) ?? true;
      const me = buildMe({ name: sess.name, persona: sess.persona, signedInAt: sess.signed_in_at, authority, accountName, matrixDisplayName: matrixName, receivablesInTrizel: receivables });
      if (!me) {
        rec(`ME       503, no platform authority for ${sess.persona} @ ${sess.account_id}`);
        return json(res, 503, { error: 'authority_unavailable', message: 'Your permissions could not be read just now. Try again in a moment.' });
      }
      return json(res, 200, me);
    }

    if (req.method === 'GET' && url.pathname === '/changes') {
      const cursor = Number(url.searchParams.get('cursor') || 0), limit = Math.min(Number(url.searchParams.get('limit') || 2), 50);
      const out = await asUser(sess, async (q) => {
        const ev = (await q(`select id, entity_type, entity_id, event_type from public.domain_events where id > $1 order by id limit $2`, [cursor, limit + 1])).rows;
        const page = ev.slice(0, limit); const has_more = ev.length > limit;
        const changes = [];
        for (const e of page) {
          if (e.entity_type === 'lr') {
            const card = await lrCard(q, e.entity_id);
            changes.push(card ? { seq: Number(e.id), entity_type: 'lr', entity_id: e.entity_id, op: 'upsert', payload: card }
                              : { seq: Number(e.id), entity_type: 'lr', entity_id: e.entity_id, op: 'delete', payload: null });
          } else {
            changes.push({ seq: Number(e.id), entity_type: e.entity_type, entity_id: e.entity_id, op: 'upsert', payload: { event: e.event_type } });
          }
        }
        const next = page.length ? Number(page[page.length - 1].id) : cursor;
        return { changes, next_cursor: next, has_more };
      });
      rec(`PULL     ${sess.persona} cursor=${cursor} -> ${out.changes.length} change(s), next=${out.next_cursor}, more=${out.has_more}`);
      return json(res, 200, out);
    }

    if (req.method === 'POST' && url.pathname === '/commands') {
      const cmd = JSON.parse(await readBody(req) || '{}');
      const out = await asUser(sess, async (q) => {
        // The ledger is keyed (account_id, operation_id) since dom120 and is READ by that same pair, with
        // the SESSION's account. Not by operation_id alone, and not by whatever RLS lets through: RLS
        // follows the person's memberships, and one person can hold seats at two companies, so an
        // unscoped lookup finds the OTHER company's row and replays ITS result here as `replayed: true`
        // while this command is never applied. The insert below stores the same account_id.
        const prior = (await q(`select result from public.processed_operations where account_id=$1 and operation_id=$2`, [sess.account_id, cmd.operation_id])).rows[0];
        if (prior) { rec(`REPLAY   ${cmd.command_type} ${String(cmd.operation_id).slice(0, 8)} -> original, NO new effect`); return { ...prior.result, replayed: true }; }
        const o = await handleCommand(q, sess, cmd);
        await q(`insert into public.processed_operations (operation_id, account_id, device_id, command_type, result) values ($1,$2,$3,$4,$5::jsonb)`,
          [cmd.operation_id, sess.account_id, cmd.device_id ?? null, cmd.command_type, JSON.stringify(o)]);
        rec(`${o.result === 'ACCEPTED' ? 'ACCEPT  ' : 'REJECT  '} ${cmd.command_type} ${String(cmd.entity_id).slice(0, 8)} ${String(cmd.operation_id).slice(0, 8)}${o.result === 'ACCEPTED' ? ` -> seq=${o.server_version}` : ` · ${o.reason.slice(0, 60)}`}`);
        return o;
      });
      return json(res, 200, out);
    }

    if (req.method === 'GET' && url.pathname === '/photos/status') {
      const op = url.searchParams.get('op');
      // A photo's document and staging rows are keyed (account_id, operation_id) since dom120 and are
      // read by that pair with the SESSION's account, for the reason the /commands lookup gives. This
      // applies to every operation_id predicate in the three photo routes below.
      const out = await asUser(sess, async (q) => {
        const done = (await q(`select byte_size from public.lr_documents where account_id=$1 and operation_id=$2`, [sess.account_id, op])).rows[0];
        if (done) return { received: done.byte_size, total: done.byte_size, complete: true };
        const st = (await q(`select received_bytes, total_bytes from public.photo_upload_staging where account_id=$1 and operation_id=$2`, [sess.account_id, op])).rows[0];
        return { received: st?.received_bytes ?? 0, total: st?.total_bytes ?? null, complete: false };
      });
      return json(res, 200, out);
    }

    if (req.method === 'POST' && url.pathname === '/photos/chunk') {
      const op = url.searchParams.get('op')!, offset = Number(url.searchParams.get('offset')), total = Number(url.searchParams.get('total')), lr = url.searchParams.get('lr');
      // dom173 · a photo is filed at the operation id the client chose, and an id in the space reserved for generated documents (a
      // version-5 uuid, documentOperationId) is never a client's: the handset makes version 4. The database refuses the INSERT itself
      // (lr_documents_generated_id_reserved) and the transaction's rollback would answer HTTP 500; this says so first, before anything is
      // staged. The body is read and dropped so the connection is left clean. Before it, a seat that holds shipments.deliver could file
      // a photo at a lorry receipt's or a tax invoice's id and every later store of that document was refused (isolation-convention.md
      // section 2.2 rule 6).
      if (isGeneratedDocumentId(String(op))) {
        await readBody(req);
        rec(`REFUSE   chunk ${String(op).slice(0, 8)} reserved operation id (a generated document's)`);
        return json(res, 400, { error: 'reserved_operation_id',
          message: `Operation id ${op} is in the space reserved for generated documents, so it cannot name a photo. A photo's operation id is a random version-4 uuid made on the device.` });
      }
      if (net.dropRate > 0 && Math.random() < net.dropRate) { rec(`DROP     chunk ${op.slice(0, 8)} offset=${offset} (simulated loss)`); await readBody(req); setTimeout(() => req.destroy(), 50); return; }
      const b64 = await readBody(req); const bytes = Buffer.from(b64, 'base64');
      if (net.latencyMs) await new Promise((r) => setTimeout(r, net.latencyMs));
      // dom126 gates photo_upload_staging on shipments.deliver. A seat the gate refuses gets no error from an UPDATE or a
      // DELETE: the policy hides the row, the statement changes none, and the code that issued it carries on. So every
      // write to the staging row below must change exactly the one row it names, or the chunk is refused and the whole
      // transaction, the document insert included, is rolled back. The answer is the HTTP 500 a refused first chunk gets.
      const changedOne = (r: { rowCount: number | null }, what: string) => {
        if (r.rowCount !== 1) throw new Error(`photo_upload_staging: the ${what} changed ${r.rowCount ?? 0} rows, not 1: this seat may not write the staging row of this upload`);
      };
      const out = await asUser(sess, async (q) => {
        const done = (await q(`select byte_size from public.lr_documents where account_id=$1 and operation_id=$2`, [sess.account_id, op])).rows[0];
        if (done) { rec(`REPLAY   chunk ${op.slice(0, 8)} (already complete)`); return { code: 200, body: { received: done.byte_size, complete: true } }; }
        let st = (await q(`select received_bytes, total_bytes from public.photo_upload_staging where account_id=$1 and operation_id=$2`, [sess.account_id, op])).rows[0];
        if (!st) { await q(`insert into public.photo_upload_staging (operation_id, account_id, house_record_id, total_bytes) values ($1,$2,$3,$4)`, [op, sess.account_id, lr, total]); st = { received_bytes: 0, total_bytes: total }; }
        if (offset !== st.received_bytes) { rec(`REALIGN  ${op.slice(0, 8)} client offset=${offset} server=${st.received_bytes}`); return { code: 409, body: { received: st.received_bytes } }; }
        const received = st.received_bytes + bytes.length;
        changedOne(await q(`update public.photo_upload_staging set parts = parts || $3, received_bytes=$4, updated_at=now() where account_id=$1 and operation_id=$2`, [sess.account_id, op, bytes, received]), 'update');
        if (received >= st.total_bytes) {
          const whole = (await q(`select parts from public.photo_upload_staging where account_id=$1 and operation_id=$2`, [sess.account_id, op])).rows[0].parts as Buffer;
          const jpeg = whole[0] === 0xFF && whole[1] === 0xD8 && whole[whole.length - 2] === 0xFF && whole[whole.length - 1] === 0xD9;
          // Device attribution comes from the x-device-id header the engine sends with every chunk
          // (commands carry it in the body). Null when an older client omits it; never invented.
          const deviceId = typeof req.headers['x-device-id'] === 'string' && req.headers['x-device-id'] ? req.headers['x-device-id'] : null;
          await q(`insert into public.lr_documents (account_id, house_record_id, kind, operation_id, byte_size, bytes, uploaded_by, device_id) values ($1,$2,'pod_photo',$3,$4,$5,$6,$7)`,
            [sess.account_id, lr, op, whole.length, whole, sess.user_id, deviceId]);
          changedOne(await q(`delete from public.photo_upload_staging where account_id=$1 and operation_id=$2`, [sess.account_id, op]), 'delete');
          rec(`PHOTO-DONE ${op.slice(0, 8)} lr=${String(lr).slice(0, 8)} ${whole.length} bytes jpegIntact=${jpeg} ${req.headers['x-compression'] ?? ''}`);
          return { code: 200, body: { received: whole.length, complete: true } };
        }
        rec(`CHUNK    ${op.slice(0, 8)} offset=${offset} +${bytes.length} -> ${received}/${st.total_bytes}`);
        return { code: 200, body: { received, complete: false } };
      });
      return json(res, out.code, out.body);
    }

    if (req.method === 'GET' && url.pathname === '/photos/file') {
      const op = url.searchParams.get('op');
      const doc = await asUser(sess, async (q) => (await q(`select bytes, content_type, byte_size from public.lr_documents where account_id=$1 and operation_id=$2`, [sess.account_id, op])).rows[0]);
      if (!doc) { rec(`DENY-DOC ${String(op).slice(0, 8)} not visible to account ${sess.account_id.slice(0, 8)} (RLS)`); return json(res, 403, { error: 'forbidden' }); }
      rec(`SERVE-DOC ${String(op).slice(0, 8)} -> ${doc.byte_size} bytes`);
      res.writeHead(200, { 'content-type': doc.content_type, 'content-length': doc.byte_size }); return res.end(doc.bytes);
    }

    for (const mount of LANE_MOUNTS) { if (await mount({ req, res, url, sess, asUser, json, rec, readBody, tenantFlag })) return; }
    json(res, 404, { error: 'not_found' });
  } catch (e: any) {
    // TRZ-086 · a body that is not JSON is the caller's mistake: 400, not reported, and its text is not echoed.
    if (isMalformedJsonBody(e)) { rec(`BADBODY  ${url.pathname} body is not valid JSON`); return json(res, 400, { error: 'malformed_body', message: 'The request body is not valid JSON.' }); }
    rec(`ERROR    ${url.pathname} ${e?.message ?? e}`); captureServerError(e, url.pathname); json(res, 500, { error: 'internal', message: String(e?.message ?? e) });
  }
}
// TRZ-086 · Sentry (trizel-api), only when SENTRY_DSN is set; see monitoring.ts for the environment name and the personal-data rule.
const MONITORING = initMonitoring();
const SENTRY_ENV_WARNING = MONITORING ? sentryEnvironmentWarning() : null;
if (SENTRY_ENV_WARNING) rec(`WARNING  ${SENTRY_ENV_WARNING}`);
server.listen(PORT, '0.0.0.0', () => rec(`demo API on 0.0.0.0:${PORT} · db=${DB} · real schema, RLS in force · demo sign-in ${DEMO_MODE ? 'ON' : 'OFF'} · Supabase tokens ${tokens.enabled ? 'ON' : 'OFF (no SUPABASE_JWT_SECRET or SUPABASE_URL)'} · Sentry ${MONITORING ? 'ON' : 'OFF (no SENTRY_DSN)'}`));
