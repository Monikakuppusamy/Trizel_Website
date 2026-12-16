import { describe, it, expect } from "vitest";
import {
  ConfigService,
  UnregisteredConfigKeyError,
  InvalidConfigValueError,
  ConfigScopeError,
  MissingConfigValueError,
  customerScopedKey,
  type TenantConfigRow,
} from "../src/configService.js";

const ACC = "acc-A";
const ZF = "cust-zf-commercial";
const OTHER = "cust-someone-else";

function loaderFor(rows: ReadonlyArray<TenantConfigRow>) {
  return async (_accountId: string) => rows;
}

describe("REQ-PLT-06 · SFR appears for the configured customer only", () => {
  it("is off by default for every customer", async () => {
    const svc = new ConfigService(loaderFor([]));
    expect(await svc.get<boolean>("lr.sfr_field.enabled", { accountId: ACC, customerId: ZF })).toBe(false);
  });

  it("is on for the configured customer and off for another, with no code branch on customer name", async () => {
    const svc = new ConfigService(
      loaderFor([{ key: customerScopedKey(ZF, "lr.sfr_field.enabled"), value: true }]),
    );
    expect(await svc.get<boolean>("lr.sfr_field.enabled", { accountId: ACC, customerId: ZF })).toBe(true);
    expect(await svc.get<boolean>("lr.sfr_field.enabled", { accountId: ACC, customerId: OTHER })).toBe(false);
  });

  it("lets a customer setting override a tenant-wide default", async () => {
    const svc = new ConfigService(
      loaderFor([
        { key: "lr.sfr_field.enabled", value: true },
        { key: customerScopedKey(OTHER, "lr.sfr_field.enabled"), value: false },
      ]),
    );
    expect(await svc.get<boolean>("lr.sfr_field.enabled", { accountId: ACC, customerId: ZF })).toBe(true);
    expect(await svc.get<boolean>("lr.sfr_field.enabled", { accountId: ACC, customerId: OTHER })).toBe(false);
  });

  it("does not hardcode any customer identity in the registry", () => {
    const svc = new ConfigService(loaderFor([]));
    const blob = svc.registeredKeys().join(" ") + svc.describe("lr.sfr_field.enabled").key;
    expect(blob.toLowerCase()).not.toContain("zf");
  });
});

describe("resolution order and defaults", () => {
  it("falls back to the registry default when no row exists", async () => {
    const svc = new ConfigService(loaderFor([]));
    expect(await svc.get<number>("volumetric_divisor.AIR_A2A", { accountId: ACC })).toBe(6000);
    expect(await svc.get<string>("invoice.format_label", { accountId: ACC })).toBe("STANDARD");
    expect(await svc.get<number>("spend_authorisation.alert_threshold_pct", { accountId: ACC })).toBe(80);
  });

  it("prefers a stored tenant value over the default", async () => {
    const svc = new ConfigService(loaderFor([{ key: "volumetric_divisor.AIR_A2A", value: 5000 }]));
    expect(await svc.get<number>("volumetric_divisor.AIR_A2A", { accountId: ACC })).toBe(5000);
  });

  it("divisor defaults match migration 004 for all six modes", async () => {
    const svc = new ConfigService(loaderFor([]));
    const expected = { AIR_A2A: 6000, AIR_D2D: 6000, ROAD_FTL: 5000, ROAD_PTL: 4000, RAIL: 28000, SEA: 1_000_000 };
    for (const [mode, v] of Object.entries(expected)) {
      expect(await svc.get<number>(`volumetric_divisor.${mode}`, { accountId: ACC })).toBe(v);
    }
  });
});

describe("unregistered keys are rejected", () => {
  it("throws on get", async () => {
    const svc = new ConfigService(loaderFor([{ key: "totally.unknown", value: 1 }]));
    await expect(svc.get("totally.unknown", { accountId: ACC })).rejects.toThrow(UnregisteredConfigKeyError);
  });

  it("throws on describe", () => {
    const svc = new ConfigService(loaderFor([]));
    expect(() => svc.describe("nope")).toThrow(UnregisteredConfigKeyError);
  });

  it("ignores a stored row whose key was never registered", async () => {
    const svc = new ConfigService(loaderFor([{ key: "ghost.key", value: 99 }]));
    expect(svc.registeredKeys()).not.toContain("ghost.key");
  });
});

describe("stored values are validated, not trusted", () => {
  it("rejects a non-boolean for a boolean key", async () => {
    const svc = new ConfigService(loaderFor([{ key: customerScopedKey(ZF, "lr.sfr_field.enabled"), value: "yes" }]));
    await expect(svc.get("lr.sfr_field.enabled", { accountId: ACC, customerId: ZF })).rejects.toThrow(InvalidConfigValueError);
  });

  it("rejects a zero or negative divisor", async () => {
    const svc = new ConfigService(loaderFor([{ key: "volumetric_divisor.RAIL", value: 0 }]));
    await expect(svc.get("volumetric_divisor.RAIL", { accountId: ACC })).rejects.toThrow(InvalidConfigValueError);
  });

  it("rejects a threshold above 100 percent", async () => {
    const svc = new ConfigService(loaderFor([{ key: "spend_authorisation.alert_threshold_pct", value: 140 }]));
    await expect(svc.get("spend_authorisation.alert_threshold_pct", { accountId: ACC })).rejects.toThrow(InvalidConfigValueError);
  });
});

describe("scope discipline", () => {
  it("refuses to resolve a tenant-only key per customer", async () => {
    const svc = new ConfigService(loaderFor([]));
    await expect(svc.get("invoice.format_label", { accountId: ACC, customerId: ZF })).rejects.toThrow(ConfigScopeError);
  });
});

describe("extendable without a migration", () => {
  it("accepts a key registered at runtime", async () => {
    const svc = new ConfigService(loaderFor([{ key: "pilot.feature.enabled", value: true }]));
    await expect(svc.get("pilot.feature.enabled", { accountId: ACC })).rejects.toThrow(UnregisteredConfigKeyError);
    svc.registerKey<boolean>({
      key: "pilot.feature.enabled",
      scope: "tenant",
      defaultValue: false,
      parse: (raw) => raw === true,
      description: "registered at runtime",
    });
    expect(await svc.get<boolean>("pilot.feature.enabled", { accountId: ACC })).toBe(true);
  });

  it("registers no key whose semantics an open client question defines", () => {
    const svc = new ConfigService(loaderFor([]));
    const keys = svc.registeredKeys().join(" ");
    for (const forbidden of ["gsp", "irn_provider", "invoice_trigger", "po_exhaustion", "gp_final", "billing_weight"]) {
      expect(keys).not.toContain(forbidden);
    }
  });
});

describe("caching", () => {
  it("loads once per account and reloads after invalidate", async () => {
    let calls = 0;
    const svc = new ConfigService(async () => { calls++; return []; });
    await svc.get("invoice.format_label", { accountId: ACC });
    await svc.get("volumetric_divisor.SEA", { accountId: ACC });
    expect(calls).toBe(1);
    svc.invalidate(ACC);
    await svc.get("invoice.format_label", { accountId: ACC });
    expect(calls).toBe(2);
  });
});

describe("getRequired · stored rows only, never the registry default", () => {
  it("returns the stored tenant value", async () => {
    const svc = new ConfigService(loaderFor([{ key: "volumetric_divisor.AIR_A2A", value: 3000 }]));
    expect(await svc.getRequired<number>("volumetric_divisor.AIR_A2A", { accountId: ACC })).toBe(3000);
  });

  it("throws MissingConfigValueError when no row exists, even though a default is registered", async () => {
    const svc = new ConfigService(loaderFor([]));
    expect(await svc.get<number>("volumetric_divisor.AIR_A2A", { accountId: ACC })).toBe(6000); // get() still falls back
    await expect(svc.getRequired<number>("volumetric_divisor.AIR_A2A", { accountId: ACC })).rejects.toThrow(MissingConfigValueError);
    await expect(svc.getRequired<number>("volumetric_divisor.AIR_A2A", { accountId: ACC })).rejects.toThrow(/volumetric_divisor\.AIR_A2A.*acc-A/);
  });

  it("keeps the customer-over-tenant order and the other guards", async () => {
    const svc = new ConfigService(
      loaderFor([{ key: "lr.sfr_field.enabled", value: false }, { key: customerScopedKey(ZF, "lr.sfr_field.enabled"), value: true }]),
    );
    expect(await svc.getRequired<boolean>("lr.sfr_field.enabled", { accountId: ACC, customerId: ZF })).toBe(true);
    expect(await svc.getRequired<boolean>("lr.sfr_field.enabled", { accountId: ACC, customerId: OTHER })).toBe(false);
    await expect(svc.getRequired("nope.key", { accountId: ACC })).rejects.toThrow(UnregisteredConfigKeyError);
    await expect(svc.getRequired("invoice.format_label", { accountId: ACC, customerId: ZF })).rejects.toThrow(ConfigScopeError);
  });

  it("still validates a stored value", async () => {
    const svc = new ConfigService(loaderFor([{ key: "volumetric_divisor.RAIL", value: -1 }]));
    await expect(svc.getRequired("volumetric_divisor.RAIL", { accountId: ACC })).rejects.toThrow(InvalidConfigValueError);
  });
});

describe("RAIL multiplier mirrors migration 004", () => {
  it("is registered with the documented default of 4 and read like any other value", async () => {
    expect(await new ConfigService(loaderFor([])).get<number>("volumetric_multiplier.RAIL", { accountId: ACC })).toBe(4);
    expect(await new ConfigService(loaderFor([{ key: "volumetric_multiplier.RAIL", value: 5 }])).getRequired<number>("volumetric_multiplier.RAIL", { accountId: ACC })).toBe(5);
  });
});
