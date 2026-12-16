/**
 * AT-PLTX-007 · PLT-07 · typed tenant configuration service
 *
 * A read layer over `public.tenant_config` with a per-key schema registry.
 * REQ-PLT-06 "configuration over hardcoding": client specifics are configuration,
 * never branches in code. The canonical example is the SFR number, which docs/01
 * §9 records as "ZF Commercial only" - that must be a configured customer, not a
 * customer name compiled into the product.
 *
 * Resolution order, most specific first:
 *   1. customer scope   customer:<customerId>:<key>
 *   2. tenant scope     <key>
 *   3. registry default
 *
 * BOUNDARY · Q-04..Q-12 NOT ENCODED. No key is registered whose *semantics* an open
 * client question defines: nothing for GSP choice (Q-11), invoice trigger (Q-09),
 * PO exhaustion behaviour (Q-10), GP finality (Q-07) or billing-weight authority
 * (Q-06). The divisor keys below carry VALUES only. The registry is deliberately
 * extendable at runtime via `registerKey` so those arrive without a migration.
 *
 * Broekman answered Q-04..Q-12 in writing on 20 Oct 2026 (OQ-006, OQ-013, OQ-019, OQ-020,
 * OQ-025, OQ-044, OQ-047, OQ-048, OQ-050, OQ-079), so the semantics above are now decided.
 * This registry stays neutral because those keys belong to the domain modules (finConfig.ts
 * registers the finance keys with the ASM value as their default), not to this read layer.
 * The billing-weight authority key (Q-06) does not exist yet; TRZ-055 adds it per customer.
 * docs/programme/14-demo-assumptions.md records, per ASM row, whether the answer confirmed
 * or changed it and which task carries each change (TRZ-069).
 */

export type ConfigScope = "tenant" | "customer";

export interface ConfigKeyDefinition<T> {
  readonly key: string;
  /** Narrowest scope this key may be set at. "customer" keys may also be set tenant-wide. */
  readonly scope: ConfigScope;
  /** Used when neither a customer nor a tenant row exists. */
  readonly defaultValue: T;
  /** Parses/validates a raw jsonb value. Throw to reject a malformed stored value. */
  readonly parse: (raw: unknown) => T;
  /**
   * OPTIONAL, and lenient where `parse` is strict. A WRITE (the Settings screen) runs `parse`; a READ of an
   * already stored value runs `parseStored` when the key has one. A key whose rule tightened after tenants stored
   * values under the older rule (invoice.number_format and the GST 16-character limit) needs both: refuse the
   * new bad value, but never make an existing tenant's stored value unreadable.
   */
  readonly parseStored?: (raw: unknown) => T;
  readonly description: string;
  /**
   * AT-PLTX-008 · optional presentation metadata for the tenant Settings screen.
   *
   * OPTIONAL, and that is the design: the screen renders EVERY registered key, whether or not it
   * carries this. A key with no `ui` lands in the "Unsorted" group with a control inferred from
   * its default value, so `registerKey` stays a one-liner and adding a config key never means
   * editing a screen. This only says where a key belongs and how it reads to a person.
   */
  readonly ui?: ConfigKeyUi;
}

/** How one registered key presents on the Settings screen. Every field is optional. */
export interface ConfigKeyUi {
  /** Section heading. Keys with no group collect under "Unsorted". */
  readonly group?: string;
  /** Human label. Falls back to the key itself, which is always meaningful here. */
  readonly label?: string;
  /**
   * Control to render. Omitted, it is inferred from `defaultValue`: boolean -> toggle,
   * number -> number, everything else -> text. Inference cannot see through a null default
   * (every supplier.* key defaults to null), which is exactly when to state it.
   */
  readonly control?: "text" | "textarea" | "number" | "boolean" | "select";
  /** The permitted values for `control: "select"`. The parse function is still the authority. */
  readonly options?: ReadonlyArray<string>;
  /** Unit suffix shown beside a number ("days", "%", "hours"). */
  readonly unit?: string;
  /** The demo-assumption id this key is the swap point for (docs/14), e.g. "ASM-06". */
  readonly assumption?: string;
  /**
   * True when a caller reads this key with `getRequired`, so removing the stored row makes that
   * caller throw rather than fall back. The screen warns before removing one.
   */
  readonly required?: boolean;
}

export class UnregisteredConfigKeyError extends Error {
  constructor(key: string) {
    super(`Unregistered config key: "${key}". Register it before use so the type and default are declared in one place.`);
    this.name = "UnregisteredConfigKeyError";
  }
}

export class InvalidConfigValueError extends Error {
  constructor(key: string, reason: string) {
    // "value", not "stored value": the same error refuses a value being WRITTEN (the Settings route) and one being READ
    super(`Invalid value for config key "${key}": ${reason}`);
    this.name = "InvalidConfigValueError";
  }
}

export class ConfigScopeError extends Error {
  constructor(key: string) {
    super(`Config key "${key}" is tenant-scoped and cannot be resolved per customer.`);
    this.name = "ConfigScopeError";
  }
}

/**
 * Thrown by `getRequired` when no row is stored for the key at any scope. Some
 * callers must not silently compute on a registry default (a chargeable weight
 * billed off a divisor nobody configured is a finance defect, not a fallback).
 */
export class MissingConfigValueError extends Error {
  constructor(key: string, accountId: string) {
    super(
      `No stored value for config key "${key}" on account ${accountId}. ` +
        `This caller refuses the registry default: seed the account (public.seed_default_tenant_config) or set the key in tenant_config.`,
    );
    this.name = "MissingConfigValueError";
  }
}

/* ------------------------------------------------------------------ parsers */

const asBoolean = (key: string) => (raw: unknown): boolean => {
  if (typeof raw === "boolean") return raw;
  throw new InvalidConfigValueError(key, `expected boolean, got ${typeof raw}`);
};

const asPositiveNumber = (key: string) => (raw: unknown): number => {
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    throw new InvalidConfigValueError(key, `expected finite number, got ${typeof raw}`);
  }
  if (raw <= 0) throw new InvalidConfigValueError(key, `expected > 0, got ${raw}`);
  return raw;
};

const asNonEmptyString = (key: string) => (raw: unknown): string => {
  if (typeof raw !== "string" || raw.trim() === "") {
    throw new InvalidConfigValueError(key, "expected non-empty string");
  }
  return raw;
};

const asPercent = (key: string) => (raw: unknown): number => {
  const n = asPositiveNumber(key)(raw);
  if (n > 100) throw new InvalidConfigValueError(key, `expected 0 < n <= 100, got ${n}`);
  return n;
};

/* ----------------------------------------------------------------- registry */

function def<T>(d: ConfigKeyDefinition<T>): ConfigKeyDefinition<T> {
  return d;
}

/** Volumetric divisor keys, mirroring migration 004. Values only - see BOUNDARY above. */
const DIVISOR_MODES = ["AIR_A2A", "AIR_D2D", "ROAD_FTL", "ROAD_PTL", "RAIL", "SEA"] as const;

const BUILT_IN: ReadonlyArray<ConfigKeyDefinition<unknown>> = [
  def<boolean>({
    key: "lr.sfr_field.enabled",
    scope: "customer",
    defaultValue: false,
    parse: asBoolean("lr.sfr_field.enabled"),
    description: "REQ-PLT-06 · show the SFR number field on the LR. Enabled per customer (ZF Commercial today), never by customer name in code.",
  }),
  def<string>({
    key: "invoice.format_label",
    scope: "tenant",
    defaultValue: "STANDARD",
    parse: asNonEmptyString("invoice.format_label"),
    description: "Cosmetic template label for customer invoices. NOT the invoice trigger, which is Q-09 and unanswered.",
  }),
  def<number>({
    key: "spend_authorisation.alert_threshold_pct",
    scope: "customer",
    defaultValue: 80,
    parse: asPercent("spend_authorisation.alert_threshold_pct"),
    description: "Percentage consumed at which to raise a spend-authorisation alert. Threshold only: what CONSUMES an authorisation is Q-08 and unanswered.",
  }),
  def<boolean>({
    key: "notifications.email.enabled",
    scope: "customer",
    defaultValue: true,
    parse: asBoolean("notifications.email.enabled"),
    description: "Channel toggle for email notifications.",
  }),
  ...DIVISOR_MODES.map((m) =>
    def<number>({
      key: `volumetric_divisor.${m}`,
      scope: "tenant",
      defaultValue: { AIR_A2A: 6000, AIR_D2D: 6000, ROAD_FTL: 5000, ROAD_PTL: 4000, RAIL: 28000, SEA: 1_000_000 }[m],
      parse: asPositiveNumber(`volumetric_divisor.${m}`),
      description: `Volumetric divisor for ${m}, per docs/01 §5. A value only: billing-weight authority is Q-06 and unanswered.`,
    }),
  ),
  def<number>({
    key: "volumetric_multiplier.RAIL",
    scope: "tenant",
    defaultValue: 4,
    parse: asPositiveNumber("volumetric_multiplier.RAIL"),
    description: "docs/01 §5: RAIL is \"divide by 28,000 then multiply by 4\". Seeded by migration 004 next to the divisor so no caller hardcodes the exception.",
  }),
];

/** A stored row as read from public.tenant_config. */
export interface TenantConfigRow {
  readonly key: string;
  readonly value: unknown;
}

/** Supplies every tenant_config row for one account. Injected so this stays pure and testable. */
export type ConfigLoader = (accountId: string) => Promise<ReadonlyArray<TenantConfigRow>>;

export interface ResolveOptions {
  readonly accountId: string;
  readonly customerId?: string;
}

export function customerScopedKey(customerId: string, key: string): string {
  return `customer:${customerId}:${key}`;
}

export class ConfigService {
  readonly #registry = new Map<string, ConfigKeyDefinition<unknown>>();
  readonly #load: ConfigLoader;
  readonly #cache = new Map<string, ReadonlyMap<string, unknown>>();

  constructor(load: ConfigLoader, extra: ReadonlyArray<ConfigKeyDefinition<unknown>> = []) {
    this.#load = load;
    for (const d of [...BUILT_IN, ...extra]) this.#registry.set(d.key, d);
  }

  /** Extend at runtime, so a new client specific never needs a migration or a release. */
  registerKey<T>(d: ConfigKeyDefinition<T>): void {
    this.#registry.set(d.key, d as ConfigKeyDefinition<unknown>);
  }

  registeredKeys(): ReadonlyArray<string> {
    return [...this.#registry.keys()].sort();
  }

  describe(key: string): ConfigKeyDefinition<unknown> {
    const d = this.#registry.get(key);
    if (!d) throw new UnregisteredConfigKeyError(key);
    return d;
  }

  /**
   * Every registered definition, key-sorted. AT-PLTX-008: the Settings screen is built from THIS,
   * not from a form someone typed, so a key registered anywhere appears without a screen change.
   */
  definitions(): ReadonlyArray<ConfigKeyDefinition<unknown>> {
    return [...this.#registry.values()].sort((a, b) => a.key.localeCompare(b.key));
  }

  /** Whether a key is registered. The Settings screen uses it to flag STORED keys nobody declared. */
  isRegistered(key: string): boolean {
    return this.#registry.has(key);
  }

  async #rows(accountId: string): Promise<ReadonlyMap<string, unknown>> {
    const hit = this.#cache.get(accountId);
    if (hit) return hit;
    const map = new Map<string, unknown>();
    for (const r of await this.#load(accountId)) map.set(r.key, r.value);
    this.#cache.set(accountId, map);
    return map;
  }

  invalidate(accountId?: string): void {
    if (accountId === undefined) this.#cache.clear();
    else this.#cache.delete(accountId);
  }

  /** Shared resolution: registry + scope checks, then the most specific STORED value (or undefined). */
  async #lookup(key: string, opts: ResolveOptions): Promise<{ d: ConfigKeyDefinition<unknown>; stored: unknown }> {
    const d = this.#registry.get(key);
    if (!d) throw new UnregisteredConfigKeyError(key);
    if (opts.customerId !== undefined && d.scope === "tenant") {
      throw new ConfigScopeError(key);
    }

    const rows = await this.#rows(opts.accountId);

    if (opts.customerId !== undefined) {
      const scoped = rows.get(customerScopedKey(opts.customerId, key));
      if (scoped !== undefined) return { d, stored: scoped };
    }
    return { d, stored: rows.get(key) };
  }

  /**
   * Resolve one key. Throws UnregisteredConfigKeyError for an unknown key, and
   * ConfigScopeError when a customer scope is requested for a tenant-only key.
   */
  async get<T>(key: string, opts: ResolveOptions): Promise<T> {
    const { d, stored } = await this.#lookup(key, opts);
    if (stored !== undefined) return (d.parseStored ?? d.parse)(stored) as T;
    return d.defaultValue as T;
  }

  /**
   * Resolve one key from STORED rows only. Same resolution order as `get`, but the
   * registry default is never used: no row at any scope throws
   * MissingConfigValueError. For callers whose output is billed or audited (the
   * chargeable-weight recompute), an unconfigured tenant must fail loudly rather
   * than silently compute on a compiled-in number.
   */
  async getRequired<T>(key: string, opts: ResolveOptions): Promise<T> {
    const { d, stored } = await this.#lookup(key, opts);
    if (stored === undefined) throw new MissingConfigValueError(key, opts.accountId);
    return (d.parseStored ?? d.parse)(stored) as T;
  }
}
