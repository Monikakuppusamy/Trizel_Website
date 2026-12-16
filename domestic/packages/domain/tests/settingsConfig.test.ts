/**
 * TRZ-CFG · AT-PLTX-008 · the assembled configuration registry.
 *
 * The claim this file exists to hold: **the Settings screen is built from what is REGISTERED, not
 * from a form.** That claim is easy to make and easy to break — one `if (key === 'supplier.gstin')`
 * in the screen and it is false again, silently, because the screen still renders.
 *
 * So the assertions below are about the SHAPE of the registry rather than its contents: that every
 * module's keys survive assembly, that every key produces a complete descriptor without anyone
 * having written one, and that a key registered at RUNTIME — the path `registerKey` exists for —
 * appears with a usable control and no code change anywhere else.
 *
 * Pure: no database, no server, no fixtures. It runs anywhere and its failures are unambiguous.
 */
import { describe, expect, it } from 'vitest';
import { ConfigService, type ConfigKeyDefinition } from '../src/configService';
import { FIN_CONFIG_KEYS } from '../src/finConfig';
import { DOC_CONFIG_KEYS } from '../src/docConfig';
import { OPS_CONFIG_KEYS } from '../src/opsConfig';
import {
  ALL_CONFIG_KEYS, CFG_CONFIG_KEYS, READ_ONLY_KEYS,
  describeKey, inferControl, settingsRegistry, tenantSettingsConfig,
} from '../src/settingsConfig';

/** A loader that never runs: every assertion here is about the registry, not about stored rows. */
const noRows = async () => [];
const service = () => tenantSettingsConfig(noRows as never);

describe('AT-PLTX-008 · the assembled registry', () => {
  it('carries every module registry, and loses none of them', () => {
    const assembled = new Set(ALL_CONFIG_KEYS.map((d) => d.key));
    for (const [name, keys] of Object.entries({ FIN: FIN_CONFIG_KEYS, DOC: DOC_CONFIG_KEYS, OPS: OPS_CONFIG_KEYS, CFG: CFG_CONFIG_KEYS })) {
      const missing = keys.map((d) => d.key).filter((k) => !assembled.has(k));
      expect(missing, `${name} keys must all survive assembly into ALL_CONFIG_KEYS`).toEqual([]);
    }
    // ...and the built-ins from configService.ts, which are registered by the constructor rather
    // than passed in, so they are reachable only through the service.
    const registered = new Set(service().registeredKeys());
    for (const k of ['lr.sfr_field.enabled', 'volumetric_divisor.AIR_A2A', 'volumetric_multiplier.RAIL']) {
      expect(registered.has(k), `${k} is a configService built-in and must be on the screen`).toBe(true);
    }
  });

  it('gives EVERY registered key a complete descriptor, without anyone writing one', () => {
    const rows = settingsRegistry(service());
    expect(rows.length, 'the registry is not empty').toBeGreaterThan(30);
    for (const r of rows) {
      expect(r.group, `${r.key} must land in a group`).toBeTruthy();
      expect(r.label, `${r.key} must have a label`).toBeTruthy();
      expect(['text', 'textarea', 'number', 'boolean', 'select']).toContain(r.control);
      expect(r.description.length, `${r.key} must say what it is for`).toBeGreaterThan(10);
      if (r.control === 'select') {
        expect(r.options?.length, `${r.key} renders a select and must name its options`).toBeGreaterThan(0);
      }
    }
  });

  it('a key registered at RUNTIME appears on the screen with no edit to the screen', () => {
    // The whole acceptance criterion, as an assertion. `registerKey` is the path configService.ts
    // documents for "a new client specific never needs a migration or a release"; if the screen were
    // a hardcoded form this would be impossible to satisfy.
    const cfg = service();
    const before = settingsRegistry(cfg).length;
    const invented: ConfigKeyDefinition<string> = {
      key: 'demo.invented_at_runtime',
      scope: 'tenant',
      defaultValue: 'x',
      parse: (raw) => String(raw),
      description: 'A key that exists only for the length of this test.',
    };
    cfg.registerKey(invented);
    const after = settingsRegistry(cfg);
    expect(after.length).toBe(before + 1);
    const row = after.find((r) => r.key === 'demo.invented_at_runtime');
    expect(row, 'the new key must be on the screen').toBeDefined();
    // No `ui` metadata and no overlay entry: it still renders, in Unsorted, with an inferred control.
    expect(row!.group).toBe('Unsorted');
    expect(row!.control).toBe('text');
    expect(row!.label).toBe('demo.invented_at_runtime');
  });

  it('infers a control when nobody stated one, and is stated for the cases inference cannot reach', () => {
    expect(inferControl({ defaultValue: true } as ConfigKeyDefinition<unknown>)).toBe('boolean');
    expect(inferControl({ defaultValue: 42 } as ConfigKeyDefinition<unknown>)).toBe('number');
    expect(inferControl({ defaultValue: 'x' } as ConfigKeyDefinition<unknown>)).toBe('text');
    expect(inferControl({ defaultValue: { a: 1 } } as ConfigKeyDefinition<unknown>)).toBe('textarea');
    // A null default tells inference nothing — every supplier.* key defaults to null — which is
    // exactly the case the overlay has to state. supplier.identifiers_verified is a BOOLEAN whose
    // default is false, so inference gets it right; the identity fields fall back to text, which is
    // correct, and the flag must not.
    const rows = settingsRegistry(service());
    expect(rows.find((r) => r.key === 'supplier.identifiers_verified')!.control).toBe('boolean');
    expect(rows.find((r) => r.key === 'supplier.gstin')!.control).toBe('text');
  });

  it('groups the keys a SECOND tenant has to set before it can operate', () => {
    // The design test for the lane, as an assertion rather than a claim in a comment. Each of these
    // is something tenant two cannot inherit from Broekman.
    const groups = new Set(settingsRegistry(service()).map((r) => r.group));
    for (const g of ['Supplier identity', 'Numbering', 'Weights', 'Invoicing and GST', 'Notifications']) {
      expect(groups.has(g), `a second tenant must be able to set its own ${g}`).toBe(true);
    }
  });

  it('marks the keys that do NOT fall back to a default when removed', () => {
    // `required` means a caller reads the key with getRequired: removing the stored row makes that
    // caller throw rather than silently compute on a registry default. The screen warns before
    // removing one, so the flag has to be true for exactly the keys read that way.
    const required = settingsRegistry(service()).filter((r) => r.required).map((r) => r.key).sort();
    expect(required).toContain('lr.number_format');
    expect(required.filter((k) => k.startsWith('volumetric_divisor.')).length).toBe(6);
  });

  it('marks the placeholder marker read-only, because both SQL writers refuse it', () => {
    expect(READ_ONLY_KEYS).toContain('supplier.identity_placeholder');
    const row = settingsRegistry(service()).find((r) => r.key === 'supplier.identity_placeholder');
    expect(row?.read_only, 'the screen must disable what migration 077 refuses').toBe(true);
  });

  it('every key the registry declares can be resolved, and an unregistered one is refused', async () => {
    const cfg = new ConfigService(noRows as never, ALL_CONFIG_KEYS);
    for (const d of ALL_CONFIG_KEYS) {
      if (d.scope === 'customer') continue;
      await expect(cfg.get(d.key, { accountId: '00000000-0000-0000-0000-000000000000' }))
        .resolves.toStrictEqual(d.defaultValue);
    }
    await expect(cfg.get('not.a.registered.key', { accountId: '00000000-0000-0000-0000-000000000000' }))
      .rejects.toThrow(/Unregistered config key/);
  });

  it('the three keys the product stored without declaring are now declared', () => {
    // Found by listing the stored rows on the demo tenant against the assembled registry: these
    // three came back "not registered". Registering them is the fix; asserting them is what stops
    // the finding from being undone by a later edit.
    const keys = new Set(CFG_CONFIG_KEYS.map((d) => d.key));
    expect(keys.has('notifications.settings_owner')).toBe(true);
    expect(keys.has('notifications.tenant_finance_contact')).toBe(true);
    expect(keys.has('supplier.identity_placeholder')).toBe(true);
  });

  it('the registered parsers actually refuse a wrong value, so the route can reject before SQL', () => {
    const cfg = service();
    expect(() => cfg.describe('volumetric_divisor.AIR_A2A').parse('banana')).toThrow();
    expect(() => cfg.describe('invoice.trigger').parse('paid')).toThrow();
    expect(() => cfg.describe('notifications.settings_owner').parse('anyone')).toThrow();
    expect(() => cfg.describe('supplier.identifiers_verified').parse('yes')).toThrow();
    // ...and accept the right ones, or the test above proves only that everything throws.
    expect(cfg.describe('volumetric_divisor.AIR_A2A').parse(5000)).toBe(5000);
    expect(cfg.describe('invoice.trigger').parse('pod_received')).toBe('pod_received');
    expect(cfg.describe('notifications.settings_owner').parse('ops_managed')).toBe('ops_managed');
    expect(cfg.describe('supplier.identifiers_verified').parse(true)).toBe(true);
  });

  it('describeKey lets a module override the overlay, so ownership can move back', () => {
    const own = describeKey({
      key: 'lr.number_format', scope: 'tenant', defaultValue: 'x', parse: String,
      description: 'd', ui: { group: 'Owned by the module', label: 'Its own label' },
    });
    expect(own.group).toBe('Owned by the module');
    expect(own.label).toBe('Its own label');
  });
});
