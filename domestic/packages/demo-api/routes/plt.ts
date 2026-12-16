/**
 * TRZ-PLT lane routes · the authorisation surface, and the three admin screens Broekman needs in
 * order to run their own system rather than one only we can administer.
 *
 *   GET   /plt/whoami                     the caller's role, persona and permissions - resolved from
 *                                         accounts_memberships + role_permissions, NOT field_personas
 *   GET   /plt/roles                      the permission matrix (AT-PLT-009) as it actually exists
 *   GET   /plt/write-paths                the write-path registry with this caller's verdict per row
 *   GET   /plt/reference                  AT-PLTX-005 · airports, cities, states, charge codes + SAC,
 *                                         weight brackets
 *   POST  /plt/reference/airports         AT-WEBQ-013 · create or update a domestic airport
 *   POST  /plt/reference/charge-codes     AT-PLTX-005 · a charge code with its SAC and GST treatment
 *   POST  /plt/reference/brackets         AT-WEBQ-013 · edit a weight bracket
 *   GET   /plt/notification-settings      AT-SVC-010 · every event x channel x recipient, per customer
 *   POST  /plt/notification-settings      AT-SVC-010 · toggle one, or set its recipients
 *   GET   /plt/vendors                    AT-COM-006 · the vendor list, filterable by category
 *   GET   /plt/vendors/:id                AT-COM-006 · one vendor: rates with their validity windows
 *   PATCH /plt/vendors/:id                AT-COM-006 · move a rate's validity window
 *
 * EVERY route runs through ctx.asUser, as the caller's AUTHENTICATED session, so RLS is in force -
 * including migration 064's permission-gated policies. That is deliberate and it is the difference
 * between this file and the ones it sits beside: the other lanes gate on `sess.persona`, a string
 * the demo API resolved from a DEMO table. This file asks the platform.
 *
 * THE TWO LAYERS, AND WHY BOTH. The route check produces a 403 with a sentence an operator can act
 * on; the policy produces an empty result or a Postgres error. Neither is redundant: a route can be
 * added without its check (which is what the registry census catches), and a policy cannot explain
 * itself to a person. Where they disagree, the policy wins, because it is the one no code path can
 * skip.
 *
 * BUY SIDE. /plt/vendors and /plt/vendors/:id read partner_vendors and vendor_rates. They are STAFF
 * (registered as such in migration 063 and classified in the AT-COM-014 census), they demand a
 * vendors permission, and migration 064's cost-visibility policy answers a session without one with
 * zero rows even if this file forgot to ask.
 */
import type { LaneMount } from '../server';
import { requireAny, resolveAuthority, writePathsFor, PermissionDeniedError } from '../../domain/src/authz';
import { VENDOR_CATEGORY_VALUES } from '../../domain/src/rateCardService';

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const VENDOR = new RegExp(`^/plt/vendors/(${UUID})$`);

const REFERENCE_READ = ['reference_data.view', 'reference_data.manage'] as const;
const REFERENCE_WRITE = ['reference_data.manage'] as const;
const NOTIFY_READ = ['notifications.view', 'notifications.manage', 'notifications.dispatch'] as const;
const NOTIFY_WRITE = ['notifications.manage'] as const;
const VENDOR_READ = ['vendors.view', 'vendors.manage', 'partners.manage'] as const;
const VENDOR_WRITE = ['vendors.manage', 'partners.manage'] as const;

/** A Postgres error the operator should read as a sentence, not as a 500. */
function statusFor(e: any): number | null {
  if (e instanceof PermissionDeniedError) return 403;
  if (e?.code === '42501') return 403;   // insufficient_privilege · a policy or a function refused
  if (e?.code === '23514') return 400;   // check_violation · the request itself is not valid
  if (e?.code === '23505') return 409;   // unique_violation
  if (e?.code === 'P0002') return 404;   // no_data_found
  return null;
}

export const mountPlt: LaneMount = async ({ req, res, url, sess, asUser, json, rec, readBody }) => {
  if (!url.pathname.startsWith('/plt/')) return false;
  const body = async () => JSON.parse((await readBody(req)) || '{}');

  try {
    /* ── who am I, according to the PLATFORM ───────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/plt/whoami') {
      const out = await asUser(sess, async (q) => {
        const authority = await resolveAuthority(q, sess.account_id);
        // dom114 gated the census on members.manage | roles.manage, and before that gate this
        // line asked for the ALL-TENANT census and filtered by account in the client, for every
        // seat including a driver. The permission set is asked of the DATABASE rather than typed
        // here, for the reason the head of packages/domain/src/authz.ts gives: a permission string
        // in TypeScript is a second copy of the matrix.
        const mayCensus = (await q(
          `select public.trz_has_any($1::uuid, public.trz_membership_admin_permissions()) as ok`,
          [sess.account_id])).rows[0]?.ok === true;
        // `null`, not `[]`. "You may not ask" and "there is no drift" are different answers, and
        // returning [] for both hides one of them - the rule routes/cus.ts states for its DELETE.
        const drift = mayCensus
          ? (await q(`select * from public.trz_persona_role_drift($1::uuid)`, [sess.account_id])).rows
          : null;
        return {
          name: sess.name,
          user_id: sess.user_id,
          account_id: sess.account_id,
          // What the DEMO API decided at sign-in, from field_personas...
          demo_persona: sess.persona,
          // ...and what the platform says, from accounts_memberships + role_permissions. Both are
          // shown because they are two different answers to one question, and the whole point of
          // this lane is that the second one is the authority. `agrees` is the check that matters.
          platform: authority,
          agrees: authority ? authority.accepted_personas.includes(sess.persona) : false,
          // null when this seat may not ask; see mayCensus above.
          drift_on_this_account: drift,
        };
      });
      rec(`PLT      whoami ${sess.name} demo=${out.demo_persona} platform=${out.platform?.account_role ?? 'none'} agrees=${out.agrees} perms=${out.platform?.permissions.length ?? 0}`);
      json(res, 200, out);
      return true;
    }

    /* ── the matrix · AT-PLT-009 ──────────────────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/plt/roles') {
      const out = await asUser(sess, async (q) => ({
        // The five domestic roles, with the client's own words for each.
        domestic: (await q(
          `select d.*, m.hierarchy_level, m.permissions
             from public.trz_domestic_roles d
             join public.trz_permission_matrix m on m.role_name = d.role_name
            order by d.sort_order`)).rows,
        // ...and every other platform role, so the screen can show what a seat would inherit.
        all_roles: (await q(
          `select role_name, hierarchy_level, display_name, surface, permissions
             from public.trz_permission_matrix order by hierarchy_level`)).rows,
        // Who actually holds what, on this account.
        members: (await q(
          // coalesce to a SENTENCE, not to the uuid: a raw id in a UI is noise, and a seat with no
          // field persona (the account owner, typically) is a real and unremarkable state.
          `select m.account_role, count(*)::int as people,
                  array_agg(coalesce(fp.display_name, 'seat with no field persona')
                            order by coalesce(fp.display_name, 'seat with no field persona')) as names
             from public.accounts_memberships m
             left join public.field_personas fp on fp.user_id = m.user_id and fp.account_id = m.account_id
            where m.account_id = $1
            group by m.account_role order by m.account_role`, [sess.account_id])).rows,
      }));
      rec(`PLT      roles domestic=${out.domestic.length} platform=${out.all_roles.length} seats=${out.members.length}`);
      json(res, 200, out);
      return true;
    }

    /* ── the write-path registry, with this caller's verdict · AT-PLT-015 ──── */
    if (req.method === 'GET' && url.pathname === '/plt/write-paths') {
      const rows = await asUser(sess, (q) => writePathsFor(q, sess.account_id));
      const writes = rows.filter((r) => r.is_write);
      rec(`PLT      write-paths ${rows.length} total, ${writes.length} writes, ${writes.filter((r) => r.allowed).length} allowed for ${sess.persona}`);
      json(res, 200, { count: rows.length, writes: writes.length, paths: rows });
      return true;
    }

    /* ── AT-PLTX-005 / AT-WEBQ-013 · reference data ───────────────────────── */
    if (req.method === 'GET' && url.pathname === '/plt/reference') {
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, REFERENCE_READ, 'read the reference tables');
        return (await q(`select public.trz_reference_data($1::uuid) as r`, [sess.account_id])).rows[0].r;
      });
      rec(`PLT      reference airports=${out.airports.length} charge_codes=${out.charge_codes.length} brackets=${out.weight_brackets.length} can_manage=${out.can_manage}`);
      json(res, 200, out);
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/plt/reference/airports') {
      const b = await body();
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, REFERENCE_WRITE, 'maintain the airport list');
        return (await q(`select public.trz_upsert_domestic_airport($1::uuid,$2,$3,$4,$5,$6) as r`,
          [sess.account_id, String(b.location_code ?? '').toUpperCase().trim(), b.description ?? null,
           b.city_name ?? null, b.state_province ?? null, b.is_active ?? true])).rows[0].r;
      });
      rec(`PLT      airport ${out.created ? 'created' : 'updated'} ${out.location_code}`);
      json(res, out.created ? 201 : 200, out);
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/plt/reference/charge-codes') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, REFERENCE_WRITE, 'maintain the charge codes');
        return (await q(`select * from public.trz_upsert_charge_code($1::uuid,$2,$3,$4,$5::numeric,$6,$7,$8)`,
          [sess.account_id, b.charge_code, b.display_name, b.sac_code ?? null, b.gst_rate_pct ?? 0,
           b.is_disbursement ?? false, b.is_active ?? true, b.sort_order ?? 0])).rows[0];
      });
      rec(`PLT      charge-code ${row.charge_code} sac=${row.sac_code ?? '-'} gst=${row.gst_rate_pct}%${row.is_disbursement ? ' (disbursement)' : ''}`);
      json(res, 200, row);
      return true;
    }

    // A bracket is never an orphan: domestic_rate_weight_brackets_one_parent makes every row belong
    // to exactly one of a customer rate line or a vendor rate. So this EDITS an existing bracket
    // rather than creating one - creating a bracket is creating a rate line, which is the COM lane's
    // POST /com/rate-cards/:id/lines. The screen says so rather than offering a button that cannot work.
    if (req.method === 'POST' && url.pathname === '/plt/reference/brackets') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, REFERENCE_WRITE, 'maintain the weight brackets');
        const r = await q(
          `update public.domestic_rate_weight_brackets
              set bracket_name = coalesce($3, bracket_name),
                  rate_paise = coalesce($4::bigint, rate_paise),
                  minimum_charge_paise = case when $5::boolean then $6::bigint else minimum_charge_paise end,
                  is_active = coalesce($7::boolean, is_active),
                  last_modified = now()
            where id = $2::uuid and account_id = $1::uuid
            returning *`,
          [sess.account_id, b.id, b.bracket_name ?? null, b.rate_paise ?? null,
           Object.prototype.hasOwnProperty.call(b, 'minimum_charge_paise'), b.minimum_charge_paise ?? null,
           b.is_active ?? null]);
        if (!r.rows[0]) { const e: any = new Error('That bracket is not on this account.'); e.code = 'P0002'; throw e; }
        return r.rows[0];
      });
      rec(`PLT      bracket ${row.id.slice(0, 8)} ${row.weight_from_kg}-${row.weight_to_kg ?? '∞'}kg rate=${row.rate_paise}`);
      json(res, 200, row);
      return true;
    }

    /* ── AT-SVC-010 · notification settings ───────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/plt/notification-settings') {
      const customer = url.searchParams.get('customer');
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, NOTIFY_READ, 'read notification settings');
        return (await q(`select public.trz_notification_settings($1::uuid, $2::uuid) as r`,
          [sess.account_id, customer])).rows[0].r;
      });
      rec(`PLT      notify-settings owner=${out.settings_owner} customers=${out.customers.length} can_manage=${out.can_manage}`);
      json(res, 200, out);
      return true;
    }

    if (req.method === 'POST' && url.pathname === '/plt/notification-settings') {
      const b = await body();
      const row = await asUser(sess, async (q) => {
        // The FUNCTION is the authority here, not this check: it branches on the tenant_config key
        // notifications.settings_owner, and under `customer_editable` it accepts a caller who holds
        // nothing on this account at all. Asking here first only produces a better message for the
        // ops case, which is the configured one.
        await requireAny(q, sess.account_id, NOTIFY_WRITE, 'change notification settings');
        return (await q(
          `select * from public.trz_set_notification_config($1::uuid,$2::uuid,$3,$4::public.notification_channel,$5::boolean,$6::uuid[])`,
          [sess.account_id, b.customer_id, b.event_type, b.channel, b.enabled ?? true,
           Array.isArray(b.contact_ids) ? b.contact_ids : null])).rows[0];
      });
      rec(`PLT      notify-config ${row.event_type}/${row.channel} enabled=${row.enabled} contacts=${(row.contact_ids ?? []).length}`);
      json(res, 200, row);
      return true;
    }

    /* ── AT-COM-006 · the vendor network ──────────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/plt/vendors') {
      const category = url.searchParams.get('category');
      const state = url.searchParams.get('window');     // current | future | expired | inactive
      // Migration 078 made `category` the enum public.vendor_category, so the parameter is cast to
      // the enum and an unknown one is refused HERE. Without this the cast reaches postgres and a
      // typo in a query string is a 500 on the admin vendor screen.
      if (category !== null && !VENDOR_CATEGORY_VALUES.includes(category)) {
        json(res, 400, { error: 'UnknownVendorCategory', message: `category must be one of ${VENDOR_CATEGORY_VALUES.join(', ')}` });
        return true;
      }
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, VENDOR_READ, 'read the partner network');
        return (await q(
          `select v.vendor_id, v.vendor_code, v.vendor_name, v.category, v.contact_email, v.gstin, v.is_active,
                  count(v.rate_id) filter (where v.rate_id is not null)::int as rate_count,
                  count(*) filter (where v.window_state = 'current')::int  as rates_current,
                  count(*) filter (where v.window_state = 'expired')::int  as rates_expired,
                  count(*) filter (where v.window_state = 'future')::int   as rates_future,
                  min(v.effective_from) as earliest_from,
                  max(coalesce(v.effective_to, 'infinity'::date)) as latest_to
             from public.trz_vendor_detail v
            where v.account_id = $1
              and ($2::text is null or v.category = $2::public.vendor_category)
              and ($3::text is null or v.window_state = $3)
            group by v.vendor_id, v.vendor_code, v.vendor_name, v.category, v.contact_email, v.gstin, v.is_active
            order by v.category, v.vendor_code`, [sess.account_id, category, state])).rows;
      });
      rec(`PLT      vendors category=${category ?? '*'} window=${state ?? '*'} -> ${out.length}`);
      json(res, 200, { count: out.length, category: category ?? null, vendors: out });
      return true;
    }

    const vm = VENDOR.exec(url.pathname);
    if (req.method === 'GET' && vm) {
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, VENDOR_READ, 'read the partner network');
        const rows = (await q(
          `select * from public.trz_vendor_detail
            where account_id = $1 and vendor_id = $2
            order by cost_code, effective_from desc`, [sess.account_id, vm[1]!])).rows;
        if (!rows.length) return null;
        const { rate_id, cost_code, ...header } = rows[0];
        return {
          vendor: {
            vendor_id: header.vendor_id, vendor_code: header.vendor_code, vendor_name: header.vendor_name,
            category: header.category, contact_email: header.contact_email, contact_phone: header.contact_phone,
            gstin: header.gstin, is_active: header.is_active, notes: header.notes,
          },
          rates: rows.filter((r: any) => r.rate_id).map((r: any) => ({
            rate_id: r.rate_id, cost_code: r.cost_code, mode: r.mode, rate_basis: r.rate_basis,
            rate_paise: r.rate_paise, percent_bp: r.percent_bp, percent_of_cost_code: r.percent_of_cost_code,
            minimum_charge_paise: r.minimum_charge_paise, currency: r.currency,
            effective_from: r.effective_from, effective_to: r.effective_to,
            is_active: r.rate_is_active, window_state: r.window_state,
            origin_code: r.origin_code, destination_code: r.destination_code,
            contract_reference: r.contract_reference, bracket_count: r.bracket_count,
          })),
        };
      });
      if (!out) { json(res, 404, { error: 'not_found', message: 'That vendor is not on your account.' }); return true; }
      rec(`PLT      vendor ${out.vendor.vendor_code} rates=${out.rates.length} expired=${out.rates.filter((r: any) => r.window_state === 'expired').length}`);
      json(res, 200, out);
      return true;
    }

    if (req.method === 'PATCH' && vm) {
      const b = await body();
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, VENDOR_WRITE, 'change the partner network');
        if (b.rate_id) {
          // effective_to is passed through AS GIVEN, including null: "open ended" is a real answer,
          // and coalescing it would make an open window unsettable once it had been closed.
          const r = await q(`select * from public.trz_set_vendor_rate_window($1::uuid,$2::uuid,$3::date,$4::date,$5::boolean)`,
            [sess.account_id, b.rate_id, b.effective_from ?? null, b.effective_to ?? null, b.is_active ?? null]);
          if (!r.rows[0]) { const e: any = new Error('That rate is not on this account.'); e.code = 'P0002'; throw e; }
          return { rate: r.rows[0] };
        }
        const r = await q(
          `update public.partner_vendors
              set vendor_name = coalesce($3, vendor_name), contact_email = coalesce($4, contact_email),
                  gstin = coalesce($5, gstin), is_active = coalesce($6::boolean, is_active), last_modified = now()
            where id = $2::uuid and account_id = $1::uuid returning *`,
          [sess.account_id, vm[1]!, b.vendor_name ?? null, b.contact_email ?? null, b.gstin ?? null, b.is_active ?? null]);
        if (!r.rows[0]) { const e: any = new Error('That vendor is not on this account.'); e.code = 'P0002'; throw e; }
        return { vendor: r.rows[0] };
      });
      rec(`PLT      vendor PATCH ${JSON.stringify(out).slice(0, 90)}`);
      json(res, 200, out);
      return true;
    }

    json(res, 404, { error: 'not_found' });
    return true;
  } catch (e: any) {
    const code = statusFor(e);
    if (code === null) throw e;
    rec(`PLT      ${req.method} ${url.pathname} -> ${code} ${e.code ?? e.name}: ${String(e.message).slice(0, 100)}`);
    json(res, code, { error: e.code ?? 'forbidden', message: e.message });
    return true;
  }
};
