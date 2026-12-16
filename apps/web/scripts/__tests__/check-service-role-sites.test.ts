/**
 * TRZ-314 · every place that creates the service-role client is classified: reached by a gate-census entry, or listed
 * in service-role-sites.json with a gate and a reason. Each case writes a small repository into a temporary directory,
 * so a failure is pinned to the one rule it breaks; the first runs the check on this repository itself.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { afterEach, describe, expect, it } from 'vitest';

import { collectEntries } from '../check-gate-census.mjs';
import { censusCoverage, collectSites, main, runSites } from '../check-service-role-sites.mjs';

const dirs: string[] = [];

function repo(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'service-role-sites-'));
  dirs.push(root);
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  return root;
}

afterEach(() => {
  for (const d of dirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

function check(root: string, declarations: Record<string, unknown>, listed: Record<string, unknown>) {
  const sites = collectSites(root);
  const entries = collectEntries(root);
  return runSites(sites, censusCoverage(sites, entries, declarations), listed);
}

const PAGE = `import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
export default async function Page({ token }: { token: string }) {
  const admin = getSupabaseServerAdminClient();
  return admin.from('invitations').select('*').eq('invite_token', token);
}
`;

describe('this repository', () => {
  it('classifies every call site of the service-role client', () => {
    expect(main()).toBe(0);
  });
});

describe('a call site no census entry reaches', () => {
  it('fails when it is not listed', () => {
    const root = repo({ 'apps/web/app/join/page.tsx': PAGE });
    const { findings } = check(root, {}, {});
    expect(findings.map((f) => f.key)).toEqual(['apps/web/app/join/page.tsx#Page']);
  });

  it('passes when it is listed with a gate its file shows and a reason', () => {
    const root = repo({ 'apps/web/app/join/page.tsx': PAGE });
    const listed = { 'apps/web/app/join/page.tsx#Page': { gate: 'token', reason: 'reads the invitation by its token' } };
    expect(check(root, {}, listed).findings).toEqual([]);
  });

  it('fails when the declared gate does not show in the file', () => {
    const root = repo({ 'apps/web/app/join/page.tsx': PAGE });
    const listed = { 'apps/web/app/join/page.tsx#Page': { gate: 'super-admin', reason: 'only a super admin reaches it' } };
    expect(check(root, {}, listed).findings[0].problem).toMatch(/shows no super-admin check/);
  });

  it('a page under app/admin shows super-admin by its path (proxy.ts gates /admin)', () => {
    const root = repo({ 'apps/web/app/admin/x/page.tsx': PAGE });
    const listed = { 'apps/web/app/admin/x/page.tsx#Page': { gate: 'super-admin', reason: 'super-admin view across tenants' } };
    expect(check(root, {}, listed).findings).toEqual([]);
  });

  it('reads a gate in a file the site imports directly', () => {
    const root = repo({
      'apps/web/app/join/page.tsx': `import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { loadInvite } from './load';
export default async function Page() { return loadInvite(getSupabaseServerAdminClient()); }
`,
      'apps/web/app/join/load.ts': `export function loadInvite(c) { return c.from('invitations').select('*').eq('invite_token', 'x'); }\n`,
    });
    const listed = { 'apps/web/app/join/page.tsx#Page': { gate: 'token', reason: 'reads the invitation by its token' } };
    expect(check(root, {}, listed).findings).toEqual([]);
  });

  it('a gap needs an owner', () => {
    const root = repo({ 'apps/web/app/join/page.tsx': PAGE });
    const listed = { 'apps/web/app/join/page.tsx#Page': { gate: 'gap', reason: 'not reviewed yet, reads invitations' } };
    expect(check(root, {}, listed).findings[0].problem).toMatch(/owner/);
  });

  it('needs a reason', () => {
    const root = repo({ 'apps/web/app/join/page.tsx': PAGE });
    const listed = { 'apps/web/app/join/page.tsx#Page': { gate: 'token' } };
    expect(check(root, {}, listed).findings[0].problem).toMatch(/reason/);
  });

  it('code outside any declaration is the site file#<module>', () => {
    const root = repo({
      'apps/web/supabase/functions/f/index.ts': `serve(async () => createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')));\n`,
    });
    expect(check(root, {}, {}).findings.map((f) => f.key)).toEqual(['apps/web/supabase/functions/f/index.ts#<module>']);
  });
});

describe('the list stays true', () => {
  it('a listed site that no longer exists fails', () => {
    const root = repo({ 'apps/web/app/x/page.tsx': 'export default function Page() { return null; }\n' });
    const listed = { 'apps/web/app/x/page.tsx#Page': { gate: 'token', reason: 'reads the invitation by its token' } };
    expect(check(root, {}, listed).findings[0].problem).toMatch(/no such call site/);
  });

  it('a listed site that a census entry now reaches fails', () => {
    const root = repo({
      'apps/web/app/x/actions.ts': `'use server';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
export async function act() { return getSupabaseServerAdminClient(); }
`,
    });
    const declarations = { 'apps/web/app/x/actions.ts#act': { gate: 'gap', owner: 'TRZ-314', reason: 'r' } };
    const listed = { 'apps/web/app/x/actions.ts#act': { gate: 'token', reason: 'reads the invitation by its token' } };
    expect(check(root, declarations, listed).findings[0].problem).toMatch(/census entry .* reaches it/);
  });

  it('a site a census entry reaches through a helper needs no line', () => {
    const root = repo({
      'apps/web/app/x/actions.ts': `'use server';
import { load } from './load';
export async function act() { return load(); }
`,
      'apps/web/app/x/load.ts': `import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
export function load() { return getSupabaseServerAdminClient(); }
`,
    });
    const declarations = { 'apps/web/app/x/actions.ts#act': { gate: 'gap', owner: 'TRZ-314', reason: 'r' } };
    expect(check(root, declarations, {}).findings).toEqual([]);
  });
});
