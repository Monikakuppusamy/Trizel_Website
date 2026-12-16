/**
 * AT-OPS-006 (OPS-06) — leg-plan derivation.
 *
 * Table-driven derivation of the ordered `leg_kind` sequence for a service
 * type, per docs/05-domain-and-data-architecture.md §4.2 and §6.2 (migration 1,
 * `leg_kind` enum: 'pickup' | 'line_haul' | 'delivery' | 'interbranch') and
 * docs/01-requirement-baseline.md §5 (service type codes `AIR_A2A`, `AIR_D2D`).
 *
 * A2A yields `line_haul` only — no pickup, no delivery.
 * D2D yields exactly [pickup, line_haul, delivery].
 *
 * The mapping lives entirely in the exported `SERVICE_TYPE_LEG_TEMPLATES`
 * config table. `deriveLegPlan` never branches on a transport-mode string —
 * it only does a keyed lookup (`Map.get`) plus an undefined guard, and a
 * second keyed lookup into `ROLE_RESOLVERS`. No mode string appears in
 * either function body; they live solely in the config-table data.
 *
 * Pure, zero I/O, no DB, no imports outside this file.
 */

/** `public.leg_kind` enum, docs/05 §6.2 migration 1. */
export type LegKind = 'pickup' | 'line_haul' | 'delivery' | 'interbranch';

/**
 * Which of the two known journey endpoints (origin, destination) resolves a
 * leg's `from`/`to` location. `unresolved` marks an interior leg boundary
 * (e.g. the airport hub between a D2D pickup and its line-haul) that this
 * atomic task does not have inputs to resolve — it is intentionally left
 * `null` rather than guessed.
 */
type EndpointRole = 'origin' | 'destination' | 'unresolved';

interface LegKindTemplate {
  readonly legKind: LegKind;
  readonly fromRole: EndpointRole;
  readonly toRole: EndpointRole;
}

/**
 * The single source of truth for leg-plan shape by service type code.
 * Service type codes are free text (`public.service_types.service_type
 * varchar(50)`, docs/05 §6.1 "Service types … A2A / D2D become rows") — the
 * codes below (`AIR_A2A`, `AIR_D2D`) are the Phase 1A rows per docs/01 §5.
 *
 * Adding a new service type (e.g. a future `ROAD_FTL`) means adding a row
 * here, never adding a branch to `deriveLegPlan`.
 */
export const SERVICE_TYPE_LEG_TEMPLATES: ReadonlyMap<
  string,
  readonly LegKindTemplate[]
> = new Map([
  [
    'AIR_A2A',
    [{ legKind: 'line_haul', fromRole: 'origin', toRole: 'destination' }] as const,
  ],
  [
    'AIR_D2D',
    [
      { legKind: 'pickup', fromRole: 'origin', toRole: 'unresolved' },
      { legKind: 'line_haul', fromRole: 'unresolved', toRole: 'unresolved' },
      { legKind: 'delivery', fromRole: 'unresolved', toRole: 'destination' },
    ] as const,
  ],
]);

const ROLE_RESOLVERS: Readonly<
  Record<EndpointRole, (input: LegPlanInput) => string | null>
> = {
  origin: (input) => input.originLocationId,
  destination: (input) => input.destinationLocationId,
  unresolved: () => null,
};

export interface LegPlanInput {
  readonly serviceTypeCode: string;
  readonly originLocationId: string;
  readonly destinationLocationId: string;
}

export interface PlannedLeg {
  readonly legKind: LegKind;
  readonly sequence: number;
  readonly fromLocationId: string | null;
  readonly toLocationId: string | null;
}

export class UnknownServiceTypeError extends Error {
  readonly serviceTypeCode: string;

  constructor(serviceTypeCode: string) {
    super(`no leg-plan template registered for service type "${serviceTypeCode}"`);
    this.name = 'UnknownServiceTypeError';
    this.serviceTypeCode = serviceTypeCode;
  }
}

/**
 * Derive the ordered leg-plan for a service type. Looks up
 * `SERVICE_TYPE_LEG_TEMPLATES` by key and, for each template row, resolves
 * `from`/`to` via `ROLE_RESOLVERS`. Contains no conditional branching on a
 * transport-mode string — only a map lookup, an undefined guard, and a
 * role-keyed function-table lookup.
 */
export function deriveLegPlan(input: LegPlanInput): readonly PlannedLeg[] {
  const templates = SERVICE_TYPE_LEG_TEMPLATES.get(input.serviceTypeCode);
  if (templates === undefined) {
    throw new UnknownServiceTypeError(input.serviceTypeCode);
  }
  return templates.map((template, index) => ({
    legKind: template.legKind,
    sequence: index + 1,
    fromLocationId: ROLE_RESOLVERS[template.fromRole](input),
    toLocationId: ROLE_RESOLVERS[template.toRole](input),
  }));
}
