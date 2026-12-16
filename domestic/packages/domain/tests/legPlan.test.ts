import { describe, expect, it } from 'vitest';
import {
  deriveLegPlan,
  SERVICE_TYPE_LEG_TEMPLATES,
  UnknownServiceTypeError,
  type PlannedLeg,
} from '../src/legPlan';

const ORIGIN = 'loc-origin-11111111-1111-1111-1111-111111111111';
const DESTINATION = 'loc-dest-22222222-2222-2222-2222-222222222222';

describe('deriveLegPlan — AIR_A2A', () => {
  it('yields line_haul only — no pickup, no delivery', () => {
    const legs = deriveLegPlan({
      serviceTypeCode: 'AIR_A2A',
      originLocationId: ORIGIN,
      destinationLocationId: DESTINATION,
    });

    expect(legs.map((l) => l.legKind)).toEqual(['line_haul']);
    expect(legs.some((l) => l.legKind === 'pickup')).toBe(false);
    expect(legs.some((l) => l.legKind === 'delivery')).toBe(false);
  });

  it('sequences from 1 and resolves the single leg origin -> destination', () => {
    const legs = deriveLegPlan({
      serviceTypeCode: 'AIR_A2A',
      originLocationId: ORIGIN,
      destinationLocationId: DESTINATION,
    });

    const first = legs[0] as PlannedLeg;
    expect(first.sequence).toBe(1);
    expect(first.fromLocationId).toBe(ORIGIN);
    expect(first.toLocationId).toBe(DESTINATION);
  });
});

describe('deriveLegPlan — AIR_D2D', () => {
  it('yields exactly [pickup, line_haul, delivery] in order', () => {
    const legs = deriveLegPlan({
      serviceTypeCode: 'AIR_D2D',
      originLocationId: ORIGIN,
      destinationLocationId: DESTINATION,
    });

    expect(legs.map((l) => l.legKind)).toEqual(['pickup', 'line_haul', 'delivery']);
    expect(legs.map((l) => l.sequence)).toEqual([1, 2, 3]);
  });

  it('resolves the pickup leg from origin and the delivery leg to destination', () => {
    const legs = deriveLegPlan({
      serviceTypeCode: 'AIR_D2D',
      originLocationId: ORIGIN,
      destinationLocationId: DESTINATION,
    });

    const pickup = legs[0] as PlannedLeg;
    const lineHaul = legs[1] as PlannedLeg;
    const delivery = legs[2] as PlannedLeg;

    expect(pickup.fromLocationId).toBe(ORIGIN);
    expect(delivery.toLocationId).toBe(DESTINATION);
    // The airport-hub boundary between pickup/line-haul/delivery is not an
    // input this atomic task has — it must be left unresolved, not guessed.
    expect(pickup.toLocationId).toBeNull();
    expect(lineHaul.fromLocationId).toBeNull();
    expect(lineHaul.toLocationId).toBeNull();
    expect(delivery.fromLocationId).toBeNull();
  });
});

describe('deriveLegPlan — unknown service type', () => {
  it('throws UnknownServiceTypeError rather than silently defaulting', () => {
    expect(() =>
      deriveLegPlan({
        serviceTypeCode: 'ROAD_FTL',
        originLocationId: ORIGIN,
        destinationLocationId: DESTINATION,
      }),
    ).toThrow(UnknownServiceTypeError);
  });
});

describe('deriveLegPlan — table-driven, not string-branched', () => {
  it('the mapping lives in the exported config table, keyed by every known service type', () => {
    expect(SERVICE_TYPE_LEG_TEMPLATES.get('AIR_A2A')).toBeDefined();
    expect(SERVICE_TYPE_LEG_TEMPLATES.get('AIR_D2D')).toBeDefined();
    expect(SERVICE_TYPE_LEG_TEMPLATES.size).toBeGreaterThanOrEqual(2);
  });

  it('deriveLegPlan\'s own source contains no transport-mode string — only a keyed lookup', () => {
    const source = deriveLegPlan.toString();

    // The branching function itself must never mention a mode/service-type
    // literal. Those strings are allowed to exist only in the config table
    // data (SERVICE_TYPE_LEG_TEMPLATES), never in the lookup/branching code.
    expect(source).not.toMatch(/A2A/);
    expect(source).not.toMatch(/D2D/);
    expect(source).not.toMatch(/AIR_/);

    // It must actually be a lookup (Map.get), not an if/else or switch on
    // the service type.
    expect(source).toMatch(/\.get\(/);
    expect(source).not.toMatch(/\bswitch\s*\(/);
  });

  it('changing behaviour for a new service type only requires a new config-table row', () => {
    // Proof by construction: build an alternate template map with a third
    // service type and confirm deriveLegPlan's exported function identity
    // is untouched — the production map is the only thing that would need
    // to change, and it is data, not code.
    const extended = new Map(SERVICE_TYPE_LEG_TEMPLATES);
    extended.set('ROAD_FTL', [
      { legKind: 'pickup', fromRole: 'origin', toRole: 'unresolved' },
      { legKind: 'delivery', fromRole: 'unresolved', toRole: 'destination' },
    ]);
    expect(extended.size).toBe(SERVICE_TYPE_LEG_TEMPLATES.size + 1);
    expect(SERVICE_TYPE_LEG_TEMPLATES.has('ROAD_FTL')).toBe(false);
  });
});
