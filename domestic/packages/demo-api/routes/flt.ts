/**
 * TRZ-FLT lane routes · AT-OPS-015 · driver and vehicle management.
 *
 *   GET  /flt/fleet                the driver list, the vehicle list, the seats that could hold a
 *                                  driver record, and the identity census — one call
 *   POST /flt/drivers              add a driver (without a login: the normal case)
 *   POST /flt/drivers/update       edit one
 *   POST /flt/drivers/active       take one out of service, or return them to it
 *   POST /flt/drivers/login        THE ONE TRANSACTION · bind a seated person to a driver record
 *   POST /flt/drivers/login/remove unbind, retiring the handset identity
 *   POST /flt/vehicles             add a vehicle
 *   POST /flt/vehicles/update      edit one
 *   POST /flt/vehicles/active      take one off the road, or return it
 *
 * THERE IS NO DELETE ROUTE, and that is the subject of the lane rather than an omission. A driver
 * who has carried a lorry receipt or signed a POD cannot be erased without leaving that history
 * with no name on it, so the surface offers deactivation and dom093's BEFORE DELETE trigger
 * refuses the erasure at the table for anything that reaches it another way.
 *
 * THE TWO LAYERS, BOTH REAL, AND THE OPPOSITE ARRANGEMENT FROM TRZ-ROL. Every route calls
 * requireAny() first, so an operator gets a sentence naming the permission they lack. The database
 * functions underneath then ask the same question again — and, for the writes, they run as the
 * CALLER (security invoker), so dom093's restrictive policy is what actually refuses. ROL had to
 * use definer functions because accounts_memberships has no UPDATE policy and an UPDATE by
 * `authenticated` silently matches no row; drivers and vehicles carry a real four-policy template,
 * so here the policy can be the enforcement and the check can be the explanation.
 *
 * WHY EVERY MUTATION IS A POST TO A LITERAL PATH. The negative suite's census
 * (packages/domain/tests/pltNegativePaths.integration.test.ts) derives the HTTP surface from THIS
 * SOURCE by pattern-matching four shapes of path expression. A path parameter needs a fifth, and a
 * census that has to be taught a new shape per route is a census that will miss one. Ids travel in
 * the body; the registry row (dom095) and the scanner agree with no new rule.
 */
import type { LaneMount } from '../server';
import { requireAny, PermissionDeniedError } from '../../domain/src/authz';

/** reference_data.view OR .manage · the pair public.trz_fleet_read_permissions() names. */
const FLEET_READ = ['reference_data.view', 'reference_data.manage'] as const;
/** reference_data.manage · four roles, all inside the operator (measured, dom093 header). */
const FLEET_WRITE = ['reference_data.manage'] as const;
/**
 * The SECOND gate on the two link routes. Binding a person to a handset decides what a session may
 * do, so it asks what TRZ-ROL's surface asks — and dom080's trz_require_membership_admin also
 * refuses an outside party that happens to hold the permission, which the grant list alone does
 * not: `shipper_account_manager` holds both of these on this platform.
 */
const IDENTITY_WRITE = ['members.manage', 'roles.manage'] as const;

function statusFor(e: any): number | null {
  if (e instanceof PermissionDeniedError) return 403;
  if (e?.code === '42501') return 403;   // insufficient_privilege · a policy, a gate or a trigger refused
  if (e?.code === '23514') return 400;   // check_violation · the request itself is not valid
  if (e?.code === '23505') return 409;   // unique_violation · that registration, or that login, is taken
  if (e?.code === '23503') return 409;   // foreign_key_violation · the row is referenced by history
  if (e?.code === 'P0002') return 404;   // no_data_found
  if (e?.code === 'P0001') return 403;   // a bare raise from a platform function
  return null;
}

export const mountFlt: LaneMount = async ({ req, res, url, sess, asUser, json, rec, readBody }) => {
  if (!url.pathname.startsWith('/flt/')) return false;
  const body = async () => JSON.parse((await readBody(req)) || '{}');

  try {
    /* ── the two lists, and everything the screen needs to explain them ────── */
    if (req.method === 'GET' && url.pathname === '/flt/fleet') {
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, FLEET_READ, 'read the fleet');
        const drivers = (await q(`select * from public.trz_fleet_drivers($1::uuid)`, [sess.account_id])).rows;
        const vehicles = (await q(`select * from public.trz_fleet_vehicles($1::uuid)`, [sess.account_id])).rows;
        const candidates = (await q(`select * from public.trz_fleet_candidate_logins($1::uuid)`, [sess.account_id])).rows;
        const drift = (await q(`select * from public.trz_fleet_identity_drift($1::uuid)`, [sess.account_id])).rows;
        return {
          account_id: sess.account_id,
          drivers,
          vehicles,
          candidates,
          // The census is returned whole, not only per row: entry (b) — a seated driver with no
          // driver record — has no drivers row to hang off, so a screen that only read
          // drivers[].problems would never show the one that matters most.
          drift,
          can_manage: (await q(`select public.trz_has_any($1::uuid, $2::text[]) as ok`,
            [sess.account_id, [...FLEET_WRITE]])).rows[0].ok as boolean,
          can_manage_identity: (await q(`select public.trz_has_any($1::uuid, $2::text[]) as ok`,
            [sess.account_id, [...IDENTITY_WRITE]])).rows[0].ok as boolean,
        };
      });
      rec(`FLT      fleet ${out.drivers.length} drivers, ${out.vehicles.length} vehicles, ${out.drift.length} identity problem(s) for ${sess.persona}`);
      json(res, 200, out);
      return true;
    }

    /* ── drivers ───────────────────────────────────────────────────────────── */
    if (req.method === 'POST' && url.pathname === '/flt/drivers') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, FLEET_WRITE, 'add a driver');
        return (await q(`select * from public.trz_create_driver($1::uuid,$2,$3,$4)`,
          [sess.account_id, b.full_name ?? null, b.phone ?? null, b.licence_number ?? null])).rows[0];
      });
      rec(`FLT      driver created ${row.full_name} ${row.phone}`);
      json(res, 201, row);
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/flt/drivers/update') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, FLEET_WRITE, "change a driver's details");
        return (await q(`select * from public.trz_update_driver($1::uuid,$2::uuid,$3,$4,$5)`,
          [sess.account_id, b.driver_id, b.full_name ?? null, b.phone ?? null,
           b.licence_number === undefined ? null : b.licence_number])).rows[0];
      });
      rec(`FLT      driver updated ${row.full_name} ${row.phone}`);
      json(res, 200, row);
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/flt/drivers/active') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, FLEET_WRITE,
          b.is_active ? 'return a driver to service' : 'take a driver out of service');
        return (await q(`select * from public.trz_set_driver_active($1::uuid,$2::uuid,$3::boolean)`,
          [sess.account_id, b.driver_id, b.is_active === true])).rows[0];
      });
      rec(`FLT      driver ${row.full_name} active=${row.is_active} handset_disabled=${row.handset_disabled} history=${row.history_total}`);
      json(res, 200, row);
      return true;
    }

    /* ── the one transaction ───────────────────────────────────────────────── */
    if (req.method === 'POST' && url.pathname === '/flt/drivers/login') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        // TWO gates, asked separately and both required. The database asks both again inside
        // trz_link_driver_login; this is the half that produces a sentence.
        await requireAny(q, sess.account_id, FLEET_WRITE, 'give a driver an app login');
        await requireAny(q, sess.account_id, IDENTITY_WRITE, "bind a person's login to a driver record");
        return (await q(`select * from public.trz_link_driver_login($1::uuid,$2::uuid,$3::uuid,$4)`,
          [sess.account_id, b.driver_id, b.user_id, b.display_name ?? null])).rows[0];
      });
      rec(`FLT      driver ${row.full_name} linked to ${row.account_role} persona ${row.persona} (persona_created=${row.persona_created})`);
      json(res, 200, row);
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/flt/drivers/login/remove') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, FLEET_WRITE, 'take an app login away from a driver');
        await requireAny(q, sess.account_id, IDENTITY_WRITE, "unbind a person's login from a driver record");
        return (await q(`select * from public.trz_unlink_driver_login($1::uuid,$2::uuid)`,
          [sess.account_id, b.driver_id])).rows[0];
      });
      rec(`FLT      driver ${row.full_name} unlinked (persona_retired=${row.persona_retired})`);
      json(res, 200, row);
      return true;
    }

    /* ── vehicles ──────────────────────────────────────────────────────────── */
    if (req.method === 'POST' && url.pathname === '/flt/vehicles') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, FLEET_WRITE, 'add a vehicle');
        return (await q(`select * from public.trz_create_vehicle($1::uuid,$2,$3)`,
          [sess.account_id, b.vehicle_number ?? null, b.vehicle_type ?? null])).rows[0];
      });
      rec(`FLT      vehicle created ${row.vehicle_number}`);
      json(res, 201, row);
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/flt/vehicles/update') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, FLEET_WRITE, "change a vehicle's details");
        return (await q(`select * from public.trz_update_vehicle($1::uuid,$2::uuid,$3,$4)`,
          [sess.account_id, b.vehicle_id, b.vehicle_number ?? null,
           b.vehicle_type === undefined ? null : b.vehicle_type])).rows[0];
      });
      rec(`FLT      vehicle updated ${row.vehicle_number}`);
      json(res, 200, row);
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/flt/vehicles/active') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, FLEET_WRITE,
          b.is_active ? 'return a vehicle to service' : 'take a vehicle off the road');
        return (await q(`select * from public.trz_set_vehicle_active($1::uuid,$2::uuid,$3::boolean)`,
          [sess.account_id, b.vehicle_id, b.is_active === true])).rows[0];
      });
      rec(`FLT      vehicle ${row.vehicle_number} active=${row.is_active}`);
      json(res, 200, row);
      return true;
    }

    json(res, 404, { error: 'not_found' });
    return true;
  } catch (e: any) {
    const code = statusFor(e);
    if (code === null) throw e;
    rec(`FLT      ${req.method} ${url.pathname} -> ${code} ${e.code ?? e.name}: ${String(e.message).slice(0, 100)}`);
    json(res, code, { error: e.code ?? 'forbidden', message: e.message, hint: e.hint ?? undefined });
    return true;
  }
};
