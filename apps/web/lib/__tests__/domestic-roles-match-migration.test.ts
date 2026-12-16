import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  DOMESTIC_ROLES,
  PERSONAS_FOR_ROLE,
  ROLE_FOR_PERSONA,
  WEB_SEATS,
  isDomesticRole,
  personaForRole,
} from '../domestic-roles';

/**
 * `lib/domestic-roles.ts` is a mirror of migration dom062, and a mirror nobody checks is a lie
 * waiting to happen. Roles are `varchar(50) references public.roles (name)`, so unlike permission
 * names they cannot be constrained by a generated type. This file is the whole guarantee that the
 * TypeScript and the SQL still agree, so it compares them in BOTH directions: a role added to the
 * migration and not to the module fails, and so does the reverse.
 *
 * It parses the migration rather than a dump, because the migration is what runs. Every pattern here
 * is case-insensitive on purpose: the migrations use `create policy` 452 times and `CREATE POLICY`
 * 450 times, and a case-sensitive audit of this codebase silently sees about half of what is there.
 * That mistake was made while writing this test and is the reason the flag is spelled out.
 */

const MIGRATION = join(
  __dirname,
  '../../supabase/migrations/20260823140040_dom062_persona_role_binding.sql',
);

function sql(): string {
  return readFileSync(MIGRATION, 'utf8');
}

/** Pull `when 'role' then array['a','b']::public.field_persona[]` out of a named function body. */
function parseCaseArms(fnName: string): Record<string, string[]> {
  const body = sql();
  const start = body.toLowerCase().indexOf(`function public.${fnName}`);
  expect(
    start,
    `${fnName} is not defined in dom062. Either the migration was renamed or this test is ` +
      `pointed at the wrong file, and in both cases the mirror is unguarded.`,
  ).toBeGreaterThan(-1);

  // Stop at the function's terminator so a later function's arms cannot leak into this one.
  const rest = body.slice(start);
  const end = rest.indexOf('$$;');
  expect(end, `could not find the end of ${fnName}`).toBeGreaterThan(-1);
  const scope = rest.slice(0, end);

  const arms: Record<string, string[]> = {};
  const re = /when\s+'([a-z_]+)'\s+then\s+(?:array\[([^\]]*)\]|'([a-z_]+)')/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(scope)) !== null) {
    const key = m[1]!;
    const list = m[2] ?? m[3] ?? '';
    arms[key] = list
      .split(',')
      .map((s) => s.trim().replace(/^'|'$/g, ''))
      .filter((s) => s.length > 0);
  }
  return arms;
}

describe('lib/domestic-roles mirrors migration dom062', () => {
  it('parses a non-empty mapping out of the migration, so absence cannot pass as agreement', () => {
    const arms = parseCaseArms('trz_personas_for_role');
    // Without this, two empty objects would compare equal and the whole file would prove nothing.
    expect(Object.keys(arms).length).toBeGreaterThan(0);
    expect(Object.keys(arms).length).toBe(DOMESTIC_ROLES.length);
  });

  it('names exactly the roles the migration names, neither more nor fewer', () => {
    const inSql = Object.keys(parseCaseArms('trz_personas_for_role')).sort();
    const inTs = [...DOMESTIC_ROLES].sort();

    const onlyInSql = inSql.filter((r) => !inTs.includes(r as never));
    const onlyInTs = inTs.filter((r) => !inSql.includes(r));

    expect(
      onlyInSql,
      'these roles exist in dom062 but not in lib/domestic-roles.ts, so code cannot name them',
    ).toEqual([]);
    expect(
      onlyInTs,
      'these roles exist in lib/domestic-roles.ts but not in dom062, so naming one is a silent false',
    ).toEqual([]);
  });

  it('gives every role the same personas, in the same order, as the migration', () => {
    const arms = parseCaseArms('trz_personas_for_role');

    for (const role of DOMESTIC_ROLES) {
      expect(
        arms[role],
        `dom062 has no arm for ${role}, so its personas in TypeScript are unverified`,
      ).toBeDefined();
      // Order matters: the FIRST element is canonical and decides what a new seat gets.
      expect([...PERSONAS_FOR_ROLE[role]], `personas for ${role} disagree with dom062`).toEqual(
        arms[role],
      );
    }
  });

  it('agrees with the migration about the inverse, persona to canonical role', () => {
    const arms = parseCaseArms('trz_role_for_persona');
    expect(Object.keys(arms).length).toBeGreaterThan(0);

    for (const [persona, role] of Object.entries(arms)) {
      expect(
        ROLE_FOR_PERSONA[persona as keyof typeof ROLE_FOR_PERSONA],
        `dom062 maps persona ${persona} to ${role[0]}`,
      ).toBe(role[0]);
    }
  });

  it('keeps customer off the LSP account, which is the point of ADR-013 and DEC-23', () => {
    // A customer principal holds `owner` on its OWN account and must never hold a membership on
    // the LSP's. If this ever maps to a role, the handset and portal isolation both leak.
    expect(ROLE_FOR_PERSONA.customer).toBeNull();
    expect(isDomesticRole('customer')).toBe(false);
    expect(Object.values(WEB_SEATS)).not.toContain('customer');

    // and the migration must still say so, not just this file
    expect(sql()).toMatch(/'customer' has no LSP role on purpose/i);
  });

  it('names the three LSP web seats the TRZ-032 acceptance criteria ask for', () => {
    expect(WEB_SEATS.ops).toBe('lsp_operations_manager');
    expect(WEB_SEATS.accounts).toBe('lsp_accounts');
    expect(WEB_SEATS.management).toBe('lsp_management');
    for (const role of Object.values(WEB_SEATS)) {
      expect(isDomesticRole(role)).toBe(true);
    }
  });

  it('returns the canonical persona, not an arbitrary one, for the two-persona seats', () => {
    expect(personaForRole('lsp_account_manager')).toBe('supervisor');
    expect(personaForRole('lsp_owner')).toBe('supervisor');
    expect(personaForRole('lsp_accounts')).toBe('finance');
  });

  it('rejects a role that is not a domestic seat', () => {
    // lsp_viewer is a real seeded role and deliberately NOT a domestic operational seat: dom062
    // returns an empty array for it and the drift census reports that rather than hiding it.
    expect(isDomesticRole('lsp_viewer')).toBe(false);
    expect(isDomesticRole('owner')).toBe(false);
    expect(isDomesticRole('lsp_operations_manger')).toBe(false); // the typo this module prevents
  });
});
