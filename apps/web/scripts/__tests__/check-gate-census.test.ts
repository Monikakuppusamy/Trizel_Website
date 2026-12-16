/**
 * TRZ-357 · the gate census fails when a route or action declares no gate, or declares one its code does not show.
 *
 * Each case writes a small repository into a temporary directory, so a failure is pinned to the one rule it breaks.
 * The first block runs the census on this repository itself, which is what the pre-push hook and the clean room do.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  blankComments,
  collectEntries,
  evidenceFor,
  main,
  runCensus,
  statementEnd,
  suggestGate,
} from '../check-gate-census.mjs';

const ROOTS = [
  { dir: 'apps/web/app', routes: true },
  { dir: 'packages', routes: false },
];

const dirs: string[] = [];

function repo(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'gate-census-'));
  dirs.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

const ACTION_FILE = 'apps/web/app/home/[account]/things/_lib/server/thing-actions.ts';
const ROUTE_FILE = 'apps/web/app/api/things/route.ts';

const permissionAction = `'use server';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export const updateThingAction = enhanceAction(
  async (data, user) => {
    const client = getSupabaseServerClient();
    const { data: allowed } = await client.rpc('has_permission', {
      user_id: user.id, account_id: data.accountId, permission_name: 'things.manage',
    });
    if (!allowed) return { success: false };
    return { success: true };
  },
  { auth: true, schema: Schema },
);
`;

const adminClientAction = `'use server';
import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

export const removeThingAction = enhanceAction(
  async (data) => {
    await getSupabaseServerAdminClient().from('things').delete().eq('id', data.id);
    return { success: true };
  },
  { auth: true, schema: Schema },
);
`;

function census(files: Record<string, string>, declarations: Record<string, unknown>) {
  return runCensus(collectEntries(repo(files), ROOTS), declarations);
}

describe('this repository', () => {
  it('declares a gate for every route and action, each borne out by its code', () => {
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const code = main([]);

    expect(errors.mock.calls.join('\n')).toBe('');
    expect(code).toBe(0);
  });
});

describe('the census', () => {
  it('fails a server action that declares no gate, and says what its code supports', () => {
    const { findings } = census({ [ACTION_FILE]: permissionAction }, {});

    expect(findings).toEqual([
      { key: `${ACTION_FILE}#updateThingAction`, problem: 'action declares no gate', suggestion: 'permission' },
    ]);
  });

  it('fails a route method that declares no gate, and ignores route config exports', () => {
    const { findings } = census(
      {
        [ROUTE_FILE]: `export const dynamic = 'force-dynamic';
export async function GET() {
  return Response.json({ ok: true });
}
`,
      },
      {},
    );

    expect(findings.map((f) => f.key)).toEqual([`${ROUTE_FILE}#GET`]);
    expect(findings[0]!.suggestion).toBe('gap');
  });

  it('passes the same action once it is declared', () => {
    const { findings, counts } = census({ [ACTION_FILE]: permissionAction }, { [`${ACTION_FILE}#updateThingAction`]: 'permission' });

    expect(findings).toEqual([]);
    expect(counts.permission).toBe(1);
  });

  it('fails a declaration the code does not bear out', () => {
    const { findings } = census(
      { [ACTION_FILE]: adminClientAction },
      { [`${ACTION_FILE}#removeThingAction`]: 'permission' },
    );

    expect(findings).toEqual([
      {
        key: `${ACTION_FILE}#removeThingAction`,
        problem: 'declared permission, but the code shows no permission check',
        suggestion: 'gap',
      },
    ]);
  });

  it('refuses sql for code that uses the service-role client', () => {
    const { findings } = census({ [ACTION_FILE]: adminClientAction }, { [`${ACTION_FILE}#removeThingAction`]: 'sql' });

    expect(findings[0]!.problem).toMatch(/uses the service-role client/);
  });

  it('refuses super-admin, secret and token without the matching code', () => {
    for (const gate of ['super-admin', 'secret', 'token', 'internal']) {
      const { findings } = census({ [ACTION_FILE]: adminClientAction }, { [`${ACTION_FILE}#removeThingAction`]: gate });
      expect(findings, gate).toHaveLength(1);
    }
  });

  it('accepts a gap only with an owner and a reason, and lists it', () => {
    const key = `${ACTION_FILE}#removeThingAction`;

    expect(census({ [ACTION_FILE]: adminClientAction }, { [key]: 'gap' }).findings[0]!.problem).toMatch(/owner/);
    expect(
      census({ [ACTION_FILE]: adminClientAction }, { [key]: { gate: 'gap', owner: 'later', reason: 'x' } }).findings,
    ).toHaveLength(1);

    const listed = census({ [ACTION_FILE]: adminClientAction }, { [key]: { gate: 'gap', owner: 'TRZ-314', reason: 'review' } });
    expect(listed.findings).toEqual([]);
    expect(listed.gaps).toEqual([{ key, owner: 'TRZ-314', reason: 'review' }]);
  });

  it('accepts public only with a reason', () => {
    const files = { [ROUTE_FILE]: 'export async function GET() {\n  return Response.json({ ok: true });\n}\n' };

    expect(census(files, { [`${ROUTE_FILE}#GET`]: 'public' }).findings[0]!.problem).toMatch(/needs a reason/);
    expect(census(files, { [`${ROUTE_FILE}#GET`]: { gate: 'public', reason: 'a fixed status for the uptime check' } }).findings).toEqual([]);
  });

  it('accepts self only for a signed-in action that reads the caller, with a reason (TRZ-314)', () => {
    const selfAction = `'use server';
export const sendCodeAction = enhanceAction(
  async (data, user) => {
    await getSupabaseServerAdminClient().rpc('create_nonce', { p_user_id: user.id });
  },
  { auth: true, schema: Schema },
);
`;
    const key = `${ACTION_FILE}#sendCodeAction`;
    const declared = { gate: 'self', reason: 'a one-time code for the caller', serviceRole: 'create_nonce is service_role only' };

    expect(census({ [ACTION_FILE]: selfAction }, { [key]: declared }).findings).toEqual([]);
    expect(census({ [ACTION_FILE]: selfAction }, { [key]: { ...declared, reason: '' } }).findings[0]!.problem).toMatch(
      /needs a reason saying what it does for the caller alone/,
    );

    const anonymous = selfAction.replace('{ auth: true, schema: Schema }', '{ auth: false, schema: Schema }');
    expect(census({ [ACTION_FILE]: anonymous }, { [key]: declared }).findings[0]!.problem).toMatch(/signed-in caller/);

    const anybody = selfAction.replace('p_user_id: user.id', 'p_user_id: data.userId');
    expect(census({ [ACTION_FILE]: anybody }, { [key]: declared }).findings[0]!.problem).toMatch(/caller's identity/);
  });

  it('never suggests self: it is declared after review, not inferred', () => {
    const { findings } = census({ [ACTION_FILE]: adminClientAction }, {});

    expect(findings[0]!.suggestion).toBe('gap');
  });

  it('fails a declaration whose route or action no longer exists', () => {
    const { findings } = census({}, { 'apps/web/app/api/gone/route.ts#GET': 'public' });

    expect(findings[0]!.problem).toMatch(/no such route or action/);
  });

  it('requires a serviceRole reason on every declared entry that reaches the service-role client', () => {
    const superAdminAction = `'use server';
export const purgeThingAction = adminAction(enhanceAction(async (data) => {
  await getSupabaseServerAdminClient().from('things').delete().eq('id', data.id);
}, {}));
`;
    const key = `${ACTION_FILE}#purgeThingAction`;

    expect(census({ [ACTION_FILE]: superAdminAction }, { [key]: 'super-admin' }).findings[0]!.problem).toMatch(
      /add a serviceRole reason/,
    );
    expect(
      census(
        { [ACTION_FILE]: superAdminAction },
        { [key]: { gate: 'super-admin', serviceRole: 'a super admin acts across every account' } },
      ).findings,
    ).toEqual([]);
  });

  it('fails a serviceRole reason on an entry that no longer reaches the service-role client', () => {
    const { findings } = census(
      { [ACTION_FILE]: permissionAction },
      { [`${ACTION_FILE}#updateThingAction`]: { gate: 'permission', serviceRole: 'reads another account' } },
    );

    expect(findings[0]!.problem).toMatch(/no longer reaches the service-role client/);
  });

  it('lets a gap reason stand for the service-role reason', () => {
    const { findings } = census(
      { [ACTION_FILE]: adminClientAction },
      { [`${ACTION_FILE}#removeThingAction`]: { gate: 'gap', owner: 'TRZ-314', reason: 'for the call-site review' } },
    );

    expect(findings).toEqual([]);
  });

  it('rejects a gate it does not know', () => {
    const { findings } = census({ [ACTION_FILE]: permissionAction }, { [`${ACTION_FILE}#updateThingAction`]: 'trusted' });

    expect(findings[0]!.problem).toMatch(/is not a gate/);
  });
});

describe('what counts as evidence', () => {
  function evidence(files: Record<string, string>, key: string) {
    const entry = collectEntries(repo(files), ROOTS).find((e) => e.key === key);
    if (!entry) throw new Error(`no entry ${key}`);
    return evidenceFor(entry);
  }

  it('does not count a permission check that is only written in a comment', () => {
    const src = `'use server';
export async function deleteThing(id: string) {
  // has_permission(user, account, 'things.manage') should be checked here
  /* hasPermission( */
  return getSupabaseServerAdminClient().from('things').delete().eq('id', id);
}
`;
    const ev = evidence({ [ACTION_FILE]: src }, `${ACTION_FILE}#deleteThing`);

    expect(ev.permission).toBe(false);
    expect(suggestGate(ev)).toBe('gap');
  });

  it('counts decline_received_invitation as a permission check, and assertAccountAccess too (TRZ-314)', () => {
    const decline = `'use server';
export const declineThing = enhanceAction(async (data) => {
  await getSupabaseServerClient().rpc('decline_received_invitation', { p_invitation_id: data.id });
}, {});
`;
    const assertCall = `'use server';
export async function readThing(accountId: string) {
  await assertAccountAccess(accountId);
}
`;
    expect(evidence({ [ACTION_FILE]: decline }, `${ACTION_FILE}#declineThing`).permission).toBe(true);
    expect(evidence({ [ACTION_FILE]: assertCall }, `${ACTION_FILE}#readThing`).permission).toBe(true);
  });

  it('counts a same-file helper the action calls, and not one it does not call', () => {
    const src = `'use server';
async function requireManager(client, accountId) {
  return client.rpc('has_permission', { account_id: accountId });
}
async function unused() {
  return isSuperAdmin(client);
}
export const saveThing = enhanceAction(async (data) => {
  await requireManager(getSupabaseServerClient(), data.accountId);
}, {});
`;
    const ev = evidence({ [ACTION_FILE]: src }, `${ACTION_FILE}#saveThing`);

    expect(ev.permission).toBe(true);
    expect(ev.superAdmin).toBe(false);
  });

  it('follows a helper imported from another file in the repository', () => {
    const files = {
      'apps/web/app/home/[account]/things/_lib/server/guard.ts': `export async function ensureAllowed(accountId: string) {
  return getSupabaseServerClient().rpc('has_permission', { account_id: accountId });
}
`,
      [ACTION_FILE]: `'use server';
import { ensureAllowed } from './guard';
export async function archiveThing(accountId: string) {
  await ensureAllowed(accountId);
  return getSupabaseServerClient().from('things').update({ archived: true });
}
`,
    };

    expect(evidence(files, `${ACTION_FILE}#archiveThing`).permission).toBe(true);
  });

  it("does not take an entry's own name as a call", () => {
    const src = `'use server';
export async function canAccessThing(id: string) {
  return getSupabaseServerClient().from('things').select('id').eq('id', id);
}
`;
    const ev = evidence({ [ACTION_FILE]: src }, `${ACTION_FILE}#canAccessThing`);

    expect(ev.permission).toBe(false);
    expect(suggestGate(ev)).toBe('sql');
  });

  it('reads the whole body of a function whose return type contains braces', () => {
    const src = `'use server';
export async function createThing(
  accountId: string,
): Promise<{ success: boolean; id?: string }> {
  const admin = getSupabaseServerAdminClient();
  return { success: true };
}
`;
    expect(evidence({ [ACTION_FILE]: src }, `${ACTION_FILE}#createThing`).adminClient).toBe(true);
  });

  it('marks an export that takes a database client as internal', () => {
    const src = `'use server';
export async function publishThing(client: SupabaseClient, id: string) {
  return client.from('things').update({ published: true }).eq('id', id);
}
`;
    expect(suggestGate(evidence({ [ACTION_FILE]: src }, `${ACTION_FILE}#publishThing`))).toBe('internal');
  });

  it('ignores files that are neither a route nor a use server module, and type exports', () => {
    const entries = collectEntries(
      repo({
        'apps/web/app/home/[account]/things/_lib/server/plain.ts': 'export async function helper() {\n  return 1;\n}\n',
        [ACTION_FILE]: `'use server';\nexport type Thing = { id: string };\nexport async function getThing() {\n  return getSupabaseServerClient().from('things').select();\n}\n`,
      }),
      ROOTS,
    );

    expect(entries.map((e) => e.name)).toEqual(['getThing']);
  });
});

describe('the source reader', () => {
  it('blanks comments but keeps strings and offsets', () => {
    const src = "const a = 'x // not a comment'; // gone\n/* gone */ const b = `y ${1}`;";
    const out = blankComments(src);

    expect(out).toHaveLength(src.length);
    expect(out).toContain("'x // not a comment'");
    expect(out).not.toContain('gone');
  });

  it('ends an arrow-function export at its semicolon, not at the first closing brace', () => {
    const src = 'export const a = enhanceAction(async () => {\n  if (x) { y(); }\n}, { auth: true });\nexport const b = 1;\n';

    expect(src.slice(0, statementEnd(src, 0))).toBe('export const a = enhanceAction(async () => {\n  if (x) { y(); }\n}, { auth: true });');
  });
});

describe('the command line', () => {
  it('exits 1 and names the entry when an action is undeclared', () => {
    const root = repo({
      [ACTION_FILE]: adminClientAction,
      'apps/web/scripts/gate-census.json': '{}',
    });
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const errors = vi.spyOn(console, 'error').mockImplementation(() => undefined);

    const code = main(['--suggest'], { repoRoot: root, declarationsPath: join(root, 'apps/web/scripts/gate-census.json') });

    expect(code).toBe(1);
    expect(errors.mock.calls.flat().join('\n')).toContain(`${ACTION_FILE}#removeThingAction: action declares no gate`);
  });
});
