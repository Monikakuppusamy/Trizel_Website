/**
 * TRZ-CFG · AT-PLTX-008 · one assembled registry, and the presentation metadata the tenant
 * Settings screen renders from.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHY THIS FILE EXISTS
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * Until now every caller built its OWN ConfigService with only the keys it cared about:
 * `financeConfig(run)` registered the finance keys, `documentConfig(run)` the one document key,
 * `new ConfigService(load, OPS_CONFIG_KEYS)` the ops keys. That is right for a service - the
 * invoice generator has no business knowing about board thresholds - and wrong for a settings
 * screen, which is the one caller whose subject is the registry itself.
 *
 * So: `tenantSettingsConfig(run)` is every registered key in the build, in one service. Add a key
 * to ANY module registry and it appears on the screen; no screen edit, no route edit, no migration.
 * That is the acceptance criterion for this half of the task and it is checked by a test that
 * counts the assembled registry against the sum of its parts, not by reading this comment.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHY THE `ui` METADATA IS AN OVERLAY AND NOT EDITED INTO EACH MODULE
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * `ConfigKeyDefinition.ui` is optional and a module may carry its own - if it does, it WINS, and
 * this overlay is skipped for that key. The overlay exists because grouping is a property of the
 * SCREEN, not of the finance service, and because four lanes are editing this repository at once:
 * a presentation change to finConfig.ts, docConfig.ts and opsConfig.ts to add a group name is
 * three merge conflicts bought for nothing. A key with no entry here still renders, in "Unsorted",
 * with its control inferred from its default value. Nothing is hidden by omission.
 *
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * WHAT TENANT TWO NEEDS ON DAY ONE - the design test for the whole lane
 * ─────────────────────────────────────────────────────────────────────────────────────────────
 * The groups below are that answer, and each one is a thing a second tenant CANNOT inherit from
 * Broekman: its own registrations, its own document numbering, its own weight rules, its own
 * invoicing policy, its own notification recipients. Anything still hard-coded when a group is
 * missing here is the finding, and the lane's report says which.
 */
import { ConfigService, InvalidConfigValueError, type ConfigKeyDefinition, type ConfigKeyUi } from './configService';
import { FIN_CONFIG_KEYS } from './finConfig';
import { DOC_CONFIG_KEYS } from './docConfig';
import { OPS_CONFIG_KEYS } from './opsConfig';
import type { QueryRunner } from './spendAuthService';

/* ───────────────────────────────────────────────────── the keys this lane registers itself */

const asOwner = (key: string) => (raw: unknown): string => {
  if (raw !== 'ops_managed' && raw !== 'customer_editable') {
    throw new InvalidConfigValueError(key, `expected ops_managed | customer_editable, got ${JSON.stringify(raw)}`);
  }
  return raw;
};

const asContact = (key: string) => (raw: unknown): { name?: string; email?: string } | null => {
  if (raw === null || raw === undefined) return null;
  if (typeof raw !== 'object' || Array.isArray(raw)) throw new InvalidConfigValueError(key, 'expected an object { name, email }');
  const o = raw as Record<string, unknown>;
  for (const f of ['name', 'email']) {
    if (o[f] !== undefined && typeof o[f] !== 'string') throw new InvalidConfigValueError(key, `${f} must be a string`);
  }
  // Built key by key rather than `{ name: o.name as string | undefined, ... }`, which is what this
  // line was. Under exactOptionalPropertyTypes the declared `{ name?: string }` means "absent, or a
  // string" - it does NOT mean "present and undefined", and the old form always produced the second.
  // The declared contract and what the function returned were two different shapes; this makes them
  // one. The `as` casts go with it: the loop above has already refused anything but a string.
  const contact: { name?: string; email?: string } = {};
  if (typeof o.name === 'string') contact.name = o.name;
  if (typeof o.email === 'string') contact.email = o.email;
  return contact;
};

const asIdentity = (key: string) => (raw: unknown): Record<string, string> => {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
    throw new InvalidConfigValueError(key, 'expected the identity object migration 076 writes');
  }
  return raw as Record<string, string>;
};

/**
 * Three keys the product ALREADY STORES and never declared. Found by listing the stored rows on the
 * demo tenant against the assembled registry: they came back "not registered", which is the state
 * the Settings screen flags. Registering them here is the fix, and it is why the screen shows
 * unregistered keys instead of filtering them out - an undeclared key is a finding, not noise.
 */
export const CFG_CONFIG_KEYS: ReadonlyArray<ConfigKeyDefinition<unknown>> = [
  {
    key: 'notifications.settings_owner',
    scope: 'tenant',
    defaultValue: 'ops_managed',
    parse: asOwner('notifications.settings_owner'),
    description:
      'AT-SVC-010 · who holds the pen on a customer\'s notification settings. ops_managed demands notifications.manage; ' +
      'customer_editable also lets a customer change its own. Read by public.trz_set_notification_config on every write (migration 065).',
    ui: { group: 'Notifications', label: 'Who edits notification settings', control: 'select', options: ['ops_managed', 'customer_editable'] },
  },
  {
    key: 'notifications.tenant_finance_contact',
    scope: 'tenant',
    defaultValue: null,
    parse: asContact('notifications.tenant_finance_contact'),
    description:
      'The name and email an outbound finance notification comes FROM (packages/domain/src/outboxProcessor.ts). ' +
      'Unset, the notification carries no named sender.',
    ui: { group: 'Notifications', label: 'Finance sender (name + email)', control: 'textarea' },
  },
  {
    key: 'supplier.identity_placeholder',
    scope: 'tenant',
    defaultValue: null,
    parse: asIdentity('supplier.identity_placeholder'),
    description:
      'A RECORD, not a setting: the invented identity this tenant shipped with (migration 076). ' +
      'public.trz_supplier_identity compares the live supplier.* values against it to decide the red placeholder banner. ' +
      'Both writers refuse it - editing it would clear the banner without changing a single invented number.',
    ui: { group: 'Supplier identity', label: 'Placeholder on record (read-only)', control: 'textarea' },
  },
];

/* ─────────────────────────────────────────────────────────────────── the presentation overlay */

/**
 * group · label · control · options · unit · assumption · required, per key.
 *
 * `required: true` means a caller reads the key with `getRequired`, so REMOVING the stored row does
 * not fall back to the default - it throws. The screen warns before removing one. Today that is
 * lr.number_format (an LR number is a document identifier) and the volumetric divisors (a
 * chargeable weight billed off a divisor nobody configured is a finance defect, not a fallback).
 */
const SETTINGS_UI: Readonly<Record<string, ConfigKeyUi>> = {
  /* ── Supplier identity · the block at the top of every document (docs/01 §14) ─────────── */
  'supplier.legal_name':   { group: 'Supplier identity', label: 'Legal name', assumption: 'ASM-11' },
  'supplier.gstin':        { group: 'Supplier identity', label: 'GSTIN', assumption: 'ASM-11' },
  'supplier.pan':          { group: 'Supplier identity', label: 'PAN', assumption: 'ASM-11' },
  'supplier.cin':          { group: 'Supplier identity', label: 'CIN', assumption: 'ASM-11' },
  'supplier.lut_number':   { group: 'Supplier identity', label: 'LUT number (export supplies)' },
  'supplier.address':      { group: 'Supplier identity', label: 'Address' },
  'supplier.city':         { group: 'Supplier identity', label: 'City' },
  'supplier.pin':          { group: 'Supplier identity', label: 'PIN code' },
  'supplier.state':        { group: 'Supplier identity', label: 'State (resolved to the GST state code)' },
  'supplier.email':        { group: 'Supplier identity', label: 'Accounts email' },
  'supplier.bank_details': { group: 'Supplier identity', label: 'Bank details (invoice footer)', control: 'textarea' },
  'supplier.identifiers_verified': {
    group: 'Supplier identity', label: 'Registrations confirmed against the real filings', control: 'boolean', assumption: 'ASM-11',
  },

  /* ── Numbering · every document series the tenant issues ───────────────────────────────── */
  'lr.number_format':          { group: 'Numbering', label: 'LR number format', assumption: 'ASM-10', required: true },
  'job.number_format':         { group: 'Numbering', label: 'Job number format' },
  'invoice.number_format':     { group: 'Numbering', label: 'Invoice number format' },
  'credit_note.number_format': { group: 'Numbering', label: 'Credit note number format' },

  /* ── Finance · where the money side of the books lives ─────────────────────────────────── */
  'finance.receivables_in_trizel': {
    group: 'Finance', label: 'Receivables, receipts and ageing are kept in Trizel', control: 'boolean',
    assumption: 'OQ-061',
  },

  /* ── Weights · what the tenant bills on ───────────────────────────────────────────────── */
  'volumetric_divisor.AIR_A2A':  { group: 'Weights', label: 'Volumetric divisor · air airport-to-airport', control: 'number', required: true },
  'volumetric_divisor.AIR_D2D':  { group: 'Weights', label: 'Volumetric divisor · air door-to-door', control: 'number', required: true },
  'volumetric_divisor.ROAD_FTL': { group: 'Weights', label: 'Volumetric divisor · road full truck', control: 'number', required: true },
  'volumetric_divisor.ROAD_PTL': { group: 'Weights', label: 'Volumetric divisor · road part truck', control: 'number', required: true },
  'volumetric_divisor.RAIL':     { group: 'Weights', label: 'Volumetric divisor · rail', control: 'number', required: true },
  'volumetric_divisor.SEA':      { group: 'Weights', label: 'Volumetric divisor · sea', control: 'number', required: true },
  'volumetric_multiplier.RAIL':  { group: 'Weights', label: 'Rail multiplier (divide by 28,000, then multiply)', control: 'number' },

  /* ── Invoicing and GST · the ASM block, every one of them a swap point ─────────────────── */
  'gst.default_rate_pct':      { group: 'Invoicing and GST', label: 'Default GST rate', control: 'number', unit: '%' },
  'gst.gsp':                   { group: 'Invoicing and GST', label: 'GSP for IRN filing', assumption: 'ASM-08' },
  'cw1.mapping_enforced':      { group: 'Invoicing and GST', label: 'Refuse to finalise documents with unmapped CargoWise One codes', control: 'boolean' },
  'invoice.trigger':           { group: 'Invoicing and GST', label: 'What makes an LR invoice-eligible', control: 'select', options: ['delivered', 'pod_received'], assumption: 'ASM-06' },
  'invoice.consolidation':     { group: 'Invoicing and GST', label: 'Consolidation period', control: 'select', options: ['calendar_month'], assumption: 'ASM-06' },
  'invoice.drawdown_basis':    { group: 'Invoicing and GST', label: 'What an invoice draws from the PO', control: 'select', options: ['grand_total', 'taxable_value'] },
  'invoice.format_label':      { group: 'Invoicing and GST', label: 'Invoice template label' },
  'ar.credit_days':            { group: 'Invoicing and GST', label: 'Payment term', control: 'number', unit: 'days' },
  'po.consumption_trigger':    { group: 'Invoicing and GST', label: 'What consumes a purchase order', control: 'select', options: ['invoice_issued', 'invoice_accepted', 'invoice_paid'], assumption: 'ASM-05' },
  'po.exhaustion_behaviour':   { group: 'Invoicing and GST', label: 'When a PO is exhausted mid-shipment', control: 'select', options: ['continue_hold_billing', 'hard_stop'], assumption: 'ASM-07' },
  'gp.late_cost_policy':       { group: 'Invoicing and GST', label: 'A cost line arriving after invoicing', control: 'select', options: ['restate', 'provision'], assumption: 'ASM-04' },
  'spend_authorisation.alert_threshold_pct': { group: 'Invoicing and GST', label: 'PO consumed alert threshold', control: 'number', unit: '%' },

  /* ── Operations board ─────────────────────────────────────────────────────────────────── */
  'ops.exceptions.weight_variance_pct':   { group: 'Operations board', label: 'Weight variance that raises an exception', control: 'number', unit: '%' },
  'ops.exceptions.pod_pending_hours':     { group: 'Operations board', label: 'Hours delivered without a POD', control: 'number', unit: 'hours' },
  'ops.exceptions.booking_waiting_hours': { group: 'Operations board', label: 'Hours a booking may wait', control: 'number', unit: 'hours' },

  /* ── Notifications and LR options ─────────────────────────────────────────────────────── */
  'notifications.email.enabled': { group: 'Notifications', label: 'Email notifications enabled', control: 'boolean' },
  'lr.sfr_field.enabled':        { group: 'LR options', label: 'Show the SFR number field on the LR', control: 'boolean' },
};

/** The control to render when neither the definition nor the overlay states one. */
export function inferControl(d: ConfigKeyDefinition<unknown>): NonNullable<ConfigKeyUi['control']> {
  if (typeof d.defaultValue === 'boolean') return 'boolean';
  if (typeof d.defaultValue === 'number') return 'number';
  if (d.defaultValue !== null && typeof d.defaultValue === 'object') return 'textarea';
  return 'text';
}

/** A registered key as the Settings screen needs it: definition + presentation, never a form field. */
export interface SettingsKeyDescriptor {
  readonly key: string;
  readonly group: string;
  readonly label: string;
  readonly control: NonNullable<ConfigKeyUi['control']>;
  readonly options: ReadonlyArray<string> | null;
  readonly unit: string | null;
  readonly assumption: string | null;
  readonly required: boolean;
  readonly scope: 'tenant' | 'customer';
  readonly description: string;
  readonly default_value: unknown;
  /** Set by the route for the two keys migration 077 refuses to write. */
  readonly read_only?: boolean;
}

/** Keys the DATABASE refuses to write (migration 077). Stated here so the screen disables the field. */
export const READ_ONLY_KEYS: ReadonlyArray<string> = ['supplier.identity_placeholder'];

export function describeKey(d: ConfigKeyDefinition<unknown>): SettingsKeyDescriptor {
  const ui: ConfigKeyUi = { ...(SETTINGS_UI[d.key] ?? {}), ...(d.ui ?? {}) };
  return {
    key: d.key,
    group: ui.group ?? 'Unsorted',
    label: ui.label ?? d.key,
    control: ui.control ?? inferControl(d),
    options: ui.options ?? null,
    unit: ui.unit ?? null,
    assumption: ui.assumption ?? null,
    required: ui.required ?? false,
    scope: d.scope,
    description: d.description,
    default_value: d.defaultValue,
    read_only: READ_ONLY_KEYS.includes(d.key),
  };
}

/** Every registered key in the build, assembled once. The sum of its parts, and asserted as such. */
export const ALL_CONFIG_KEYS: ReadonlyArray<ConfigKeyDefinition<unknown>> = [
  ...FIN_CONFIG_KEYS,
  ...DOC_CONFIG_KEYS,
  ...OPS_CONFIG_KEYS,
  ...CFG_CONFIG_KEYS,
];

/**
 * A ConfigService over the caller's own session (RLS scopes tenant_config), carrying EVERY
 * registered key: the built-ins from configService.ts plus finance, document, ops and this lane's.
 */
export function tenantSettingsConfig(run: QueryRunner): ConfigService {
  return new ConfigService(
    async (accountId) => (await run('select key, value from public.tenant_config where account_id = $1', [accountId])).rows,
    ALL_CONFIG_KEYS,
  );
}

/** The whole registry as descriptors, group-sorted then key-sorted. What the screen is built from. */
export function settingsRegistry(cfg: ConfigService): ReadonlyArray<SettingsKeyDescriptor> {
  return cfg.definitions()
    .map(describeKey)
    .sort((a, b) => (a.group === b.group ? a.key.localeCompare(b.key) : a.group.localeCompare(b.group)));
}
