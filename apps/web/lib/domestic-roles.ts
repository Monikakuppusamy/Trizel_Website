/**
 * The domestic platform roles, in one place.
 *
 * WHY THIS EXISTS. `apps/web` names `account_role` in 105 places and every one of them is a bare
 * string. Unlike permission names, roles CANNOT be checked against a generated type: `account_role`
 * is `varchar(50) references public.roles (name)`, so the vocabulary is table data rather than an
 * enum, and nothing in `database.types.ts` constrains it. A misspelled role name therefore fails
 * exactly the way a misspelled permission used to: `has_role_on_account` returns false, the screen
 * refuses, and it reads as a permissions problem for the user rather than a typo for the developer.
 *
 * `lib/permissions.ts` solved that for permissions with `satisfies Record<string, AppPermission>`.
 * That tool is not available here, so the honesty has to come from somewhere else: see
 * `__tests__/domestic-roles-match-migration.test.ts`, which reads migration dom062 and fails if this
 * file and the database disagree in either direction. **This module is a mirror, and the test is the
 * mirror's only guarantee.** Do not edit one without the other.
 *
 * THE AUTHORITY IS SQL, NOT THIS FILE. `public.trz_personas_for_role(text)` in dom062 decides which
 * personas a role may present, and the trigger in that migration enforces it. Nothing here is a
 * gate. This module exists so that code which needs to NAME a role can do so without inventing a
 * spelling.
 */

/** The nine roles dom062 recognises as domestic operational seats. */
export const DOMESTIC_ROLES = [
  'lsp_driver',
  'lsp_airport_staff',
  'lsp_delivery_staff',
  'lsp_accounts',
  'lsp_billing_specialist',
  'lsp_operations_manager',
  'lsp_management',
  'lsp_account_manager',
  'lsp_owner',
] as const;

export type DomesticRole = (typeof DOMESTIC_ROLES)[number];

/** The personas of dom062. Mirrors the `public.field_persona` enum. */
export const FIELD_PERSONAS = [
  'driver',
  'airport',
  'delivery',
  'finance',
  'operations',
  'supervisor',
  'management',
  'customer',
] as const;

export type FieldPersona = (typeof FIELD_PERSONAS)[number];

/**
 * Which personas a role may legitimately present, canonical first.
 *
 * Mirrors `public.trz_personas_for_role`. The two supervisor seats carry two accepted values on
 * purpose: `supervisor` and `operations` hold identical command lists in both catalogues, so
 * insisting on one would be a rule the running code cannot justify.
 */
export const PERSONAS_FOR_ROLE = {
  lsp_driver: ['driver'],
  lsp_airport_staff: ['airport'],
  lsp_delivery_staff: ['delivery'],
  lsp_accounts: ['finance'],
  lsp_billing_specialist: ['finance'],
  lsp_operations_manager: ['operations'],
  lsp_management: ['management'],
  lsp_account_manager: ['supervisor', 'operations'],
  lsp_owner: ['supervisor', 'operations'],
} as const satisfies Record<DomesticRole, readonly FieldPersona[]>;

/** The canonical persona for a role: the first of `PERSONAS_FOR_ROLE`. */
export function personaForRole(role: DomesticRole): FieldPersona {
  return PERSONAS_FOR_ROLE[role][0];
}

/**
 * The role a new seat of this persona should be given. Mirrors `public.trz_role_for_persona`.
 *
 * `customer` is absent on purpose and that absence is load-bearing. A customer principal is the
 * customer side of a `customer_relationships` row and holds `owner` on its OWN account
 * (ADR-013 / DEC-23). **It must never hold a membership on the LSP's account at all**, so there is
 * no LSP role to map it to. `finance` is held by two roles, so this names only the canonical one.
 */
export const ROLE_FOR_PERSONA = {
  driver: 'lsp_driver',
  airport: 'lsp_airport_staff',
  delivery: 'lsp_delivery_staff',
  finance: 'lsp_accounts',
  operations: 'lsp_operations_manager',
  supervisor: 'lsp_account_manager',
  management: 'lsp_management',
  customer: null,
} as const satisfies Record<FieldPersona, DomesticRole | null>;

/**
 * The four seats the TRZ-032 acceptance criteria name, as the register words them.
 *
 * `customer` is deliberately not a `DomesticRole`. It is the one seat that is not a membership on
 * the LSP account, and typing it as a domestic role would invite exactly the mistake dom062's
 * trigger exists to prevent.
 */
export const WEB_SEATS = {
  ops: 'lsp_operations_manager',
  accounts: 'lsp_accounts',
  management: 'lsp_management',
} as const satisfies Record<string, DomesticRole>;

/** True when the role is one of the nine domestic operational seats. */
export function isDomesticRole(role: string): role is DomesticRole {
  return (DOMESTIC_ROLES as readonly string[]).includes(role);
}
