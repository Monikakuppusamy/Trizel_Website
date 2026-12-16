/**
 * TRZ-CFG lane routes · AT-PLTX-008 · the tenant Settings surface.
 *
 *   GET    /cfg/settings           every REGISTERED key with its stored value, grouped, plus every
 *                                  STORED key nobody registered - and the supplier identity verdict
 *   POST   /cfg/settings           set one key   { key, value }
 *   DELETE /cfg/settings?key=…     remove one key, so the registered default applies again
 *   GET    /cfg/supplier-identity  the supplier block and whether a document still gets the banner
 *
 * MANAGEMENT-ONLY, and three times over rather than once:
 *   1. this file demands `tenant_settings.manage` and produces a sentence,
 *   2. public.trz_tenant_settings / trz_set_tenant_config / trz_unset_tenant_config (migration 077)
 *      demand it again, because a route can be added without its check,
 *   3. migration 075's RESTRICTIVE policies refuse the write itself. The functions are SECURITY
 *      INVOKER precisely so that layer cannot be routed around.
 * Where they disagree the policy wins, which is the rule routes/plt.ts states and this follows.
 *
 * THE SCREEN IS BUILT FROM THE REGISTRY, NOT FROM A FORM. The list of keys, their types, their
 * defaults, their descriptions and their grouping all come from
 * packages/domain/src/settingsConfig.ts, which assembles every module's `ConfigKeyDefinition`.
 * Register a key anywhere - finConfig, docConfig, opsConfig, or at runtime with `registerKey` - and
 * it appears here and on the screen with no edit to either. That is the acceptance criterion.
 *
 * AND THE VALUE IS PARSED BEFORE IT IS STORED. A POST runs the key's own `parse` first, so a
 * divisor of "banana" or an invoice.trigger of `paid` is refused with the registry's own message
 * instead of becoming a stored value that throws later, inside whichever service reads it next.
 * An UNREGISTERED key cannot be created through this route at all: there is no type to check it
 * against, and a settings screen that can invent keys is how a registry stops being one.
 */
import type { LaneMount } from '../server';
import { requireAny, PermissionDeniedError } from '../../domain/src/authz';
import { InvalidConfigValueError, UnregisteredConfigKeyError, ConfigScopeError } from '../../domain/src/configService';
import { describeKey, settingsRegistry, tenantSettingsConfig, READ_ONLY_KEYS, type SettingsKeyDescriptor } from '../../domain/src/settingsConfig';

// `tenant_settings.manage` (migration 074), NOT the platform's older `settings.manage`. Ten roles
// hold that one - including `vendor` and `subcontractor` - so a screen gated on it would not have
// been management-only however clearly it was labelled.
const SETTINGS_READ = ['tenant_settings.manage'] as const;
const SETTINGS_WRITE = ['tenant_settings.manage'] as const;

/** A Postgres error the operator should read as a sentence, not as a 500. Same map as routes/plt.ts. */
function statusFor(e: any): number | null {
  if (e instanceof PermissionDeniedError) return 403;
  if (e instanceof InvalidConfigValueError) return 400;
  // An unknown key is a 404 and not a 500: the registry is the list of keys that exist, and asking
  // for one that is not on it is a request for something absent, not a server fault.
  if (e instanceof UnregisteredConfigKeyError) return 404;
  if (e instanceof ConfigScopeError) return 400;
  if (e?.code === '42501') return 403;   // insufficient_privilege · a policy or a function refused
  if (e?.code === '23514') return 400;   // check_violation · the request itself is not valid
  if (e?.code === '23505') return 409;   // unique_violation
  if (e?.code === 'P0002') return 404;   // no_data_found
  return null;
}

interface StoredRow { key: string; value: unknown; updated_at: string | null; updated_by: string | null; updated_by_name: string | null }

export const mountCfg: LaneMount = async ({ req, res, url, sess, asUser, json, rec, readBody }) => {
  if (!url.pathname.startsWith('/cfg/')) return false;
  const body = async () => JSON.parse((await readBody(req)) || '{}');

  try {
    /* ── the settings screen's single read ─────────────────────────────────── */
    if (req.method === 'GET' && url.pathname === '/cfg/settings') {
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, SETTINGS_READ, 'read this account\'s configuration');
        const server = (await q(`select public.trz_tenant_settings($1::uuid) as r`, [sess.account_id])).rows[0].r as {
          account_id: string; can_manage: boolean; rows: StoredRow[]; supplier: Record<string, unknown>;
        };
        const stored = new Map<string, StoredRow>(server.rows.map((r) => [r.key, r]));
        const registry = settingsRegistry(tenantSettingsConfig((sql, params) => q(sql, params)));

        // Every registered key, with what is stored for it (if anything) and what actually applies.
        const keys = registry.map((d: SettingsKeyDescriptor) => {
          const row = stored.get(d.key);
          return {
            ...d,
            registered: true,
            stored: row !== undefined,
            value: row ? row.value : null,
            effective_value: row ? row.value : d.default_value,
            /** true when nothing is stored and the registry default is what the product is using. */
            on_default: row === undefined,
            updated_at: row?.updated_at ?? null,
            updated_by_name: row?.updated_by_name ?? null,
          };
        });

        // ...and the other direction: rows this tenant STORES that no module declared. Shown, never
        // filtered out. A value the product reads with no registered type, default or description is
        // a finding, and hiding it would make the registry look complete when it is not.
        const registered = new Set(registry.map((d) => d.key));
        const unregistered = server.rows
          .filter((r) => !registered.has(r.key) && !r.key.startsWith('customer:'))
          .map((r) => ({ key: r.key, value: r.value, updated_at: r.updated_at, updated_by_name: r.updated_by_name }));

        // Customer-scoped overrides (`customer:<uuid>:<key>`) are stored rows too, and they are the
        // reason a tenant-wide value can look ignored. Counted separately rather than lost.
        const customerOverrides = server.rows.filter((r) => r.key.startsWith('customer:')).length;

        const groups = [...new Set(keys.map((k) => k.group))]
          .sort()
          .map((group) => ({ group, keys: keys.filter((k) => k.group === group) }));

        return {
          account_id: server.account_id,
          can_manage: server.can_manage,
          read_only_keys: READ_ONLY_KEYS,
          counts: {
            registered: registry.length,
            stored: server.rows.length,
            unregistered: unregistered.length,
            customer_overrides: customerOverrides,
            on_default: keys.filter((k) => k.on_default).length,
          },
          groups,
          unregistered,
          supplier: server.supplier,
        };
      });
      rec(`CFG      settings registered=${out.counts.registered} stored=${out.counts.stored} unregistered=${out.counts.unregistered} on_default=${out.counts.on_default} banner=${(out.supplier as any).show_placeholder_banner}`);
      json(res, 200, out);
      return true;
    }

    /* ── set one key ───────────────────────────────────────────────────────── */
    if (req.method === 'POST' && url.pathname === '/cfg/settings') {
      const b = await body();
      const key = typeof b.key === 'string' ? b.key : '';
      const row = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, SETTINGS_WRITE, `change ${key || 'a setting'}`);
        const cfg = tenantSettingsConfig((sql, params) => q(sql, params));
        // The registry is the type authority: unknown key -> UnregisteredConfigKeyError (404),
        // wrong shape -> the key's own InvalidConfigValueError message (400). Neither reaches SQL.
        const d = cfg.describe(key);
        d.parse(b.value);
        return (await q(`select * from public.trz_set_tenant_config($1::uuid, $2, $3::jsonb)`,
          [sess.account_id, key, JSON.stringify(b.value)])).rows[0];
      });
      rec(`CFG      set ${row.key} = ${JSON.stringify(row.value)} by ${row.updated_by_name ?? sess.name}`);
      json(res, 200, row);
      return true;
    }

    /* ── remove one key, restoring the registered default ──────────────────── */
    if (req.method === 'DELETE' && url.pathname === '/cfg/settings') {
      const key = url.searchParams.get('key') ?? '';
      const out = await asUser(sess, async (q) => {
        await requireAny(q, sess.account_id, SETTINGS_WRITE, `remove ${key || 'a setting'}`);
        // Refuse to delete what we cannot describe: without a registered default there is nothing
        // to fall back TO, and "remove" would mean "make this key stop existing", which is a
        // different act from "use the product's answer".
        const d = tenantSettingsConfig((sql, params) => q(sql, params)).describe(key);
        const removed = (await q(`select public.trz_unset_tenant_config($1::uuid, $2) as removed`,
          [sess.account_id, key])).rows[0].removed as boolean;
        return { key, removed, now_using: d.defaultValue, required: describeKey(d).required };
      });
      rec(`CFG      unset ${key} removed=${out.removed}`);
      json(res, 200, out);
      return true;
    }

    /* ── the supplier identity and the banner verdict ──────────────────────── */
    // Deliberately NOT gated on settings.manage: this is what the document generator asks, and it
    // runs as whoever holds documents.generate. The route exists so the settings screen and a
    // document reach the same answer from the same function rather than two readings of one flag.
    if (req.method === 'GET' && url.pathname === '/cfg/supplier-identity') {
      const out = await asUser(sess, async (q) =>
        (await q(`select public.trz_supplier_identity($1::uuid) as r`, [sess.account_id])).rows[0].r);
      rec(`CFG      supplier gstin=${out.gstin ?? '-'} verified=${out.identifiers_verified} placeholder=${out.is_placeholder} banner=${out.show_placeholder_banner}`);
      json(res, 200, out);
      return true;
    }

    json(res, 404, { error: 'not_found' });
    return true;
  } catch (e: any) {
    const status = statusFor(e);
    if (status === null) throw e;
    rec(`CFG      ${status} ${url.pathname} ${e?.message ?? e}`);
    json(res, status, { error: status === 403 ? 'forbidden' : 'bad_request', message: String(e?.message ?? e) });
    return true;
  }
};
