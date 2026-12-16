import { describe, expect, it } from "vitest";
import {
  ChargeableWeightError,
  computeChargeableWeight,
  VOLUMETRIC_DIVISORS,
} from "../src/chargeableWeight";

describe("computeChargeableWeight - per-mode vectors (docs/01-requirement-baseline.md §5)", () => {
  it("AIR_A2A: divisor 6,000, volumetric wins", () => {
    // 100 x 50 x 50 cm = 250,000 / 6,000 = 41.666...
    const result = computeChargeableWeight({
      mode: "AIR_A2A",
      actualWeightKg: 30,
      packages: [{ lengthCm: 100, widthCm: 50, heightCm: 50 }],
    });
    expect(result.divisor).toBe(6_000);
    expect(result.volumetricWeightKg).toBeCloseTo(41.6667, 3);
    expect(result.chargeableWeightKg).toBeCloseTo(41.6667, 3);
  });

  it("AIR_D2D: divisor 6,000, actual wins", () => {
    // 60 x 50 x 40 cm = 120,000 / 6,000 = 20
    const result = computeChargeableWeight({
      mode: "AIR_D2D",
      actualWeightKg: 25,
      packages: [{ lengthCm: 60, widthCm: 50, heightCm: 40 }],
    });
    expect(result.divisor).toBe(6_000);
    expect(result.volumetricWeightKg).toBeCloseTo(20, 5);
    expect(result.chargeableWeightKg).toBe(25);
  });

  it("ROAD_FTL: divisor 5,000, volumetric wins", () => {
    // 100 x 100 x 100 cm = 1,000,000 / 5,000 = 200
    const result = computeChargeableWeight({
      mode: "ROAD_FTL",
      actualWeightKg: 150,
      packages: [{ lengthCm: 100, widthCm: 100, heightCm: 100 }],
    });
    expect(result.divisor).toBe(5_000);
    expect(result.volumetricWeightKg).toBeCloseTo(200, 5);
    expect(result.chargeableWeightKg).toBe(200);
  });

  it("ROAD_PTL: divisor 4,000, actual wins", () => {
    // 50 x 50 x 50 cm = 125,000 / 4,000 = 31.25
    const result = computeChargeableWeight({
      mode: "ROAD_PTL",
      actualWeightKg: 40,
      packages: [{ lengthCm: 50, widthCm: 50, heightCm: 50 }],
    });
    expect(result.divisor).toBe(4_000);
    expect(result.volumetricWeightKg).toBeCloseTo(31.25, 5);
    expect(result.chargeableWeightKg).toBe(40);
  });

  it("RAIL: divide by 28,000 then multiply by 4, volumetric wins", () => {
    // 100 x 100 x 100 cm = 1,000,000 / 28,000 = 35.7142857... * 4 = 142.857142...
    const result = computeChargeableWeight({
      mode: "RAIL",
      actualWeightKg: 100,
      packages: [{ lengthCm: 100, widthCm: 100, heightCm: 100 }],
    });
    expect(result.divisor).toBe(28_000);
    expect(result.volumetricWeightKg).toBeCloseTo(142.857143, 4);
    expect(result.chargeableWeightKg).toBeCloseTo(142.857143, 4);
  });

  it("SEA: divisor 1,000,000 (CBM), actual wins", () => {
    // 200 x 200 x 200 cm = 8,000,000 / 1,000,000 = 8
    const result = computeChargeableWeight({
      mode: "SEA",
      actualWeightKg: 10,
      packages: [{ lengthCm: 200, widthCm: 200, heightCm: 200 }],
    });
    expect(result.divisor).toBe(1_000_000);
    expect(result.volumetricWeightKg).toBeCloseTo(8, 5);
    expect(result.chargeableWeightKg).toBe(10);
  });
});

describe("computeChargeableWeight - divisor table integrity", () => {
  it("covers exactly the six documented modes", () => {
    expect(Object.keys(VOLUMETRIC_DIVISORS).sort()).toEqual(
      ["AIR_A2A", "AIR_D2D", "ROAD_FTL", "ROAD_PTL", "RAIL", "SEA"].sort(),
    );
  });
});

describe("computeChargeableWeight - actual vs volumetric", () => {
  it("actual weight greater than volumetric weight wins", () => {
    const result = computeChargeableWeight({
      mode: "AIR_A2A",
      actualWeightKg: 1000,
      packages: [{ lengthCm: 10, widthCm: 10, heightCm: 10 }],
    });
    expect(result.chargeableWeightKg).toBe(1000);
    expect(result.chargeableWeightKg).toBeGreaterThan(result.volumetricWeightKg);
  });

  it("volumetric weight greater than actual weight wins", () => {
    const result = computeChargeableWeight({
      mode: "AIR_A2A",
      actualWeightKg: 1,
      packages: [{ lengthCm: 100, widthCm: 100, heightCm: 100 }],
    });
    expect(result.chargeableWeightKg).toBe(result.volumetricWeightKg);
    expect(result.chargeableWeightKg).toBeGreaterThan(1);
  });
});

describe("computeChargeableWeight - multiple packages", () => {
  it("sums volumetric weight across packages, including a pieces multiplier", () => {
    // pkg1: 50x50x50 x1 = 125,000 / 6,000 = 20.8333...
    // pkg2: 40x40x40 x2 = 128,000 / 6,000 = 21.3333...
    // sum  = 42.1666...
    const result = computeChargeableWeight({
      mode: "AIR_A2A",
      actualWeightKg: 30,
      packages: [
        { lengthCm: 50, widthCm: 50, heightCm: 50 },
        { lengthCm: 40, widthCm: 40, heightCm: 40, pieces: 2 },
      ],
    });
    expect(result.volumetricWeightKg).toBeCloseTo(42.1667, 3);
    expect(result.chargeableWeightKg).toBeCloseTo(42.1667, 3);
  });
});

describe("computeChargeableWeight - invalid input rejection", () => {
  it("rejects zero actual weight combined with zero-dimension package", () => {
    expect(() =>
      computeChargeableWeight({
        mode: "AIR_A2A",
        actualWeightKg: 10,
        packages: [{ lengthCm: 0, widthCm: 10, heightCm: 10 }],
      }),
    ).toThrow(ChargeableWeightError);
  });

  it("rejects negative actual weight", () => {
    expect(() =>
      computeChargeableWeight({
        mode: "AIR_A2A",
        actualWeightKg: -5,
        packages: [{ lengthCm: 10, widthCm: 10, heightCm: 10 }],
      }),
    ).toThrow(ChargeableWeightError);
  });

  it("rejects negative dimensions", () => {
    expect(() =>
      computeChargeableWeight({
        mode: "ROAD_FTL",
        actualWeightKg: 10,
        packages: [{ lengthCm: 10, widthCm: -10, heightCm: 10 }],
      }),
    ).toThrow(ChargeableWeightError);
  });

  it("accepts a zero actual weight when a positive package is supplied", () => {
    const result = computeChargeableWeight({
      mode: "SEA",
      actualWeightKg: 0,
      packages: [{ lengthCm: 100, widthCm: 100, heightCm: 100 }],
    });
    expect(result.chargeableWeightKg).toBeCloseTo(1, 5);
  });

  it("rejects an empty packages array", () => {
    expect(() =>
      computeChargeableWeight({
        mode: "AIR_A2A",
        actualWeightKg: 10,
        packages: [],
      }),
    ).toThrow(ChargeableWeightError);
  });

  it("rejects an unknown transport mode", () => {
    expect(() =>
      computeChargeableWeight({
        // @ts-expect-error - deliberately invalid mode for the runtime check
        mode: "OCEAN",
        actualWeightKg: 10,
        packages: [{ lengthCm: 10, widthCm: 10, heightCm: 10 }],
      }),
    ).toThrow(ChargeableWeightError);
  });

  it("rejects non-positive pieces", () => {
    expect(() =>
      computeChargeableWeight({
        mode: "AIR_A2A",
        actualWeightKg: 10,
        packages: [{ lengthCm: 10, widthCm: 10, heightCm: 10, pieces: 0 }],
      }),
    ).toThrow(ChargeableWeightError);
  });
});
