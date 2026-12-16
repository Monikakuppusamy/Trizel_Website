/**
 * TRZ-249 · the deploy guard refuses every deploy target it cannot prove is Svaan's own.
 *
 * Each case starts from a target that passes and changes one fact, so a refusal is pinned to the rule
 * that makes it. lookUpFacts and main are run against a stubbed fetch, so the API paths are covered with
 * no network. The last block runs the script itself as the workflows do, with GUARD_FACTS in place of the
 * API lookups: that is the dry run, and it needs no account and no network. It also runs the script from a
 * path with a space and through a symlink, which is where a string comparison of the entry point failed.
 */
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { afterAll, describe, expect, it, vi } from 'vitest';

import {
  evaluateDeployTarget,
  isEntryPoint,
  lookUpFacts,
  main,
} from '../check-deploy-target.mjs';

const vercelOk = {
  target: 'vercel',
  environment: 'develop',
  repository: 'svaanglobaltech/trizel-ai',
  ref: 'refs/heads/develop',
  vercelScope: 'svaan',
  vercelOrgId: 'team_svaan',
  expectedVercelTeamId: 'team_svaan',
  vercelTeamId: 'team_svaan',
  vercelTeamSlug: 'svaan',
};

const supabaseOk = {
  target: 'supabase',
  environment: 'develop',
  repository: 'svaanglobaltech/trizel-ai',
  ref: 'refs/heads/develop',
  supabaseProjectId: 'snzzxpbbddzjgvdpfops',
  expectedSupabaseOrgId: 'svaan-org',
  supabaseOrgId: 'svaan-org',
  supabaseRegion: 'ap-south-1',
};

describe('evaluateDeployTarget', () => {
  it('lets a Svaan target through', () => {
    expect(evaluateDeployTarget(vercelOk)).toEqual([]);
    expect(evaluateDeployTarget(supabaseOk)).toEqual([]);
  });

  it('refuses a run outside svaanglobaltech/trizel-ai', () => {
    expect(evaluateDeployTarget({ ...vercelOk, repository: 'someone/trizel-ai' })).toEqual([
      'runs in someone/trizel-ai, not svaanglobaltech/trizel-ai',
    ]);
  });

  it('refuses an environment it does not know', () => {
    expect(evaluateDeployTarget({ ...vercelOk, environment: 'staging' })).toHaveLength(1);
  });

  it('refuses a branch that is not the environment branch', () => {
    expect(
      evaluateDeployTarget({ ...vercelOk, environment: 'Production', ref: 'refs/heads/develop' }),
    ).toEqual(["environment 'Production' runs branch 'main', but this run is on 'refs/heads/develop'"]);
  });

  it('refuses a tag that carries the environment branch name', () => {
    expect(evaluateDeployTarget({ ...vercelOk, ref: 'refs/tags/develop' })).toEqual([
      "environment 'develop' runs branch 'develop', but this run is on 'refs/tags/develop'",
    ]);
  });

  describe('Vercel', () => {
    it("refuses the client's team named in VERCEL_SCOPE", () => {
      expect(
        evaluateDeployTarget({ ...vercelOk, vercelScope: 'malvin-scm', vercelTeamSlug: 'malvin-scm' }),
      ).toEqual([
        "VERCEL_SCOPE names the client's team 'malvin-scm'",
        "VERCEL_ORG_ID resolves to the client's team 'malvin-scm'",
      ]);
    });

    it("refuses a VERCEL_ORG_ID that still resolves to the client's team after the scope is changed", () => {
      expect(evaluateDeployTarget({ ...vercelOk, vercelTeamSlug: 'malvin-scm' })).toEqual([
        "VERCEL_ORG_ID resolves to the client's team 'malvin-scm'",
      ]);
    });

    it('refuses a team whose id is not the Svaan team, even when its slug matches the scope', () => {
      expect(
        evaluateDeployTarget({ ...vercelOk, vercelTeamId: 'team_renamed', vercelTeamSlug: 'svaan' }),
      ).toEqual(["VERCEL_ORG_ID resolves to team id 'team_renamed', not the Svaan team"]);
    });

    it('refuses the client team in any letter case', () => {
      expect(
        evaluateDeployTarget({ ...vercelOk, vercelScope: 'Malvin-SCM', vercelTeamSlug: 'Malvin-SCM' }),
      ).toEqual([
        "VERCEL_SCOPE names the client's team 'Malvin-SCM'",
        "VERCEL_ORG_ID resolves to the client's team 'Malvin-SCM'",
      ]);
    });

    it('refuses when the Svaan team id to check against is not configured', () => {
      expect(evaluateDeployTarget({ ...vercelOk, expectedVercelTeamId: '' })).toEqual([
        'SVAAN_VERCEL_TEAM_ID is not set, so the team cannot be checked',
      ]);
    });

    it('refuses a team that does not match the scope', () => {
      expect(evaluateDeployTarget({ ...vercelOk, vercelTeamSlug: 'another-team' })).toEqual([
        "VERCEL_ORG_ID resolves to team 'another-team', but VERCEL_SCOPE is 'svaan'",
      ]);
    });

    it('refuses when the scope, the org id or the team lookup is missing', () => {
      expect(evaluateDeployTarget({ ...vercelOk, vercelScope: '' })).toContain('VERCEL_SCOPE is not set');
      expect(evaluateDeployTarget({ ...vercelOk, vercelOrgId: '' })).toContain('VERCEL_ORG_ID is not set');
      expect(evaluateDeployTarget({ ...vercelOk, vercelTeamSlug: null })).toContain(
        'the Vercel team for VERCEL_ORG_ID could not be resolved',
      );
      expect(evaluateDeployTarget({ ...vercelOk, vercelTeamId: null })).toContain(
        'the Vercel team for VERCEL_ORG_ID could not be resolved',
      );
    });
  });

  describe('Supabase', () => {
    it('lets qa apply to the staging project, and only to it', () => {
      const qa = { ...supabaseOk, environment: 'qa', ref: 'refs/heads/qa' };

      expect(evaluateDeployTarget({ ...qa, supabaseProjectId: 'evtdhrwhjkcutizcppct' })).toEqual([]);
      expect(evaluateDeployTarget(qa)).toEqual([
        "the Supabase project 'snzzxpbbddzjgvdpfops' is not the project environment 'qa' may apply to",
      ]);
    });

    it('refuses develop pointed at the staging project', () => {
      expect(evaluateDeployTarget({ ...supabaseOk, supabaseProjectId: 'evtdhrwhjkcutizcppct' })).toEqual([
        "the Supabase project 'evtdhrwhjkcutizcppct' is not the project environment 'develop' may apply to",
      ]);
    });

    it('allows production only on trizel-prod (TRZ-085), from main', () => {
      expect(
        evaluateDeployTarget({
          ...supabaseOk,
          environment: 'production',
          ref: 'refs/heads/main',
          supabaseProjectId: 'bhdykniqalsofypkttyg',
        }),
      ).toEqual([]);
    });

    it('refuses production on any other project, the sandbox and staging included', () => {
      for (const supabaseProjectId of ['snzzxpbbddzjgvdpfops', 'evtdhrwhjkcutizcppct', 'anyotherprojectref']) {
        expect(
          evaluateDeployTarget({ ...supabaseOk, environment: 'production', ref: 'refs/heads/main', supabaseProjectId }),
        ).toEqual([`the Supabase project '${supabaseProjectId}' is not the project environment 'production' may apply to`]);
      }
    });

    it('refuses the production project from any environment but production, and production from any branch but main', () => {
      for (const [environment, ref] of [
        ['develop', 'refs/heads/develop'],
        ['qa', 'refs/heads/qa'],
      ] as const) {
        expect(
          evaluateDeployTarget({ ...supabaseOk, environment, ref, supabaseProjectId: 'bhdykniqalsofypkttyg' }),
        ).toEqual([`the Supabase project 'bhdykniqalsofypkttyg' is not the project environment '${environment}' may apply to`]);
      }
      expect(
        evaluateDeployTarget({
          ...supabaseOk,
          environment: 'production',
          ref: 'refs/heads/qa',
          supabaseProjectId: 'bhdykniqalsofypkttyg',
        }),
      ).not.toEqual([]);
    });

    it('refuses production on trizel-prod outside Mumbai or outside the Svaan organisation', () => {
      const production = {
        ...supabaseOk,
        environment: 'production',
        ref: 'refs/heads/main',
        supabaseProjectId: 'bhdykniqalsofypkttyg',
      };

      expect(evaluateDeployTarget({ ...production, supabaseRegion: 'us-east-1' })).toEqual([
        "the Supabase project runs in 'us-east-1', not 'ap-south-1'",
      ]);
      expect(evaluateDeployTarget({ ...production, supabaseOrgId: 'client-org' })).toEqual([
        "the Supabase project belongs to organisation 'client-org', not the Svaan organisation",
      ]);
      expect(evaluateDeployTarget({ ...production, supabaseRegion: null })).toEqual([
        'the region of the Supabase project could not be resolved',
      ]);
      expect(evaluateDeployTarget({ ...production, supabaseOrgId: null })).toEqual([
        'the organisation of the Supabase project could not be resolved',
      ]);
    });

    it('refuses a project outside the Svaan organisation', () => {
      expect(evaluateDeployTarget({ ...supabaseOk, supabaseOrgId: 'client-org' })).toEqual([
        "the Supabase project belongs to organisation 'client-org', not the Svaan organisation",
      ]);
    });

    it('refuses a project outside Mumbai', () => {
      expect(evaluateDeployTarget({ ...supabaseOk, supabaseRegion: 'us-east-1' })).toEqual([
        "the Supabase project runs in 'us-east-1', not 'ap-south-1'",
      ]);
    });

    it('refuses when the organisation to check against is not configured', () => {
      expect(evaluateDeployTarget({ ...supabaseOk, expectedSupabaseOrgId: '' })).toEqual([
        'SVAAN_SUPABASE_ORG_ID is not set, so the project owner cannot be checked',
      ]);
    });

    it('refuses when the project cannot be looked up', () => {
      expect(
        evaluateDeployTarget({ ...supabaseOk, supabaseOrgId: null, supabaseRegion: null }),
      ).toEqual([
        'the organisation of the Supabase project could not be resolved',
        'the region of the Supabase project could not be resolved',
      ]);
    });
  });

  it('refuses an unknown deploy target', () => {
    expect(evaluateDeployTarget({ ...vercelOk, target: 'netlify' })).toEqual([
      "DEPLOY_TARGET 'netlify' is not vercel or supabase",
    ]);
  });
});

describe('lookUpFacts and main, against a stubbed fetch', () => {
  const vercelEnv = {
    DEPLOY_TARGET: 'vercel',
    DEPLOY_ENVIRONMENT: 'develop',
    GITHUB_REPOSITORY: 'svaanglobaltech/trizel-ai',
    GITHUB_REF: 'refs/heads/develop',
    VERCEL_SCOPE: 'svaan',
    VERCEL_ORG_ID: 'team_svaan',
    VERCEL_TOKEN: 'token',
    SVAAN_VERCEL_TEAM_ID: 'team_svaan',
  };

  const supabaseEnv = {
    DEPLOY_TARGET: 'supabase',
    DEPLOY_ENVIRONMENT: 'develop',
    GITHUB_REPOSITORY: 'svaanglobaltech/trizel-ai',
    GITHUB_REF: 'refs/heads/develop',
    SUPABASE_PROJECT_ID: 'snzzxpbbddzjgvdpfops',
    SUPABASE_ACCESS_TOKEN: 'token',
    SVAAN_SUPABASE_ORG_ID: 'svaan-org',
  };

  function respond(status: number, body: unknown) {
    return vi.fn(async () =>
      typeof body === 'string'
        ? new Response(body, { status })
        : new Response(JSON.stringify(body), { status }),
    ) as unknown as typeof fetch;
  }

  function quiet() {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    vi.spyOn(console, 'log').mockImplementation(() => undefined);
  }

  it('reads the Vercel team id and slug', async () => {
    const fetchStub = respond(200, { id: 'team_svaan', slug: 'svaan' });

    await expect(lookUpFacts(vercelEnv, fetchStub)).resolves.toEqual({
      vercelTeamId: 'team_svaan',
      vercelTeamSlug: 'svaan',
    });
    expect(fetchStub).toHaveBeenCalledWith('https://api.vercel.com/v2/teams/team_svaan', {
      headers: { Authorization: 'Bearer token' },
    });
  });

  it('reads the Supabase organisation and region', async () => {
    const fetchStub = respond(200, { organization_id: 'svaan-org', region: 'ap-south-1' });

    await expect(lookUpFacts(supabaseEnv, fetchStub)).resolves.toEqual({
      supabaseOrgId: 'svaan-org',
      supabaseRegion: 'ap-south-1',
    });
  });

  it('lets a Svaan target through when the APIs agree', async () => {
    quiet();

    await expect(main(vercelEnv, respond(200, { id: 'team_svaan', slug: 'svaan' }))).resolves.toBe(0);
    await expect(
      main(supabaseEnv, respond(200, { organization_id: 'svaan-org', region: 'ap-south-1' })),
    ).resolves.toBe(0);
  });

  it.each([
    ['a 403', respond(403, { error: 'forbidden' })],
    ['a 404', respond(404, { error: 'not found' })],
    ['a body that is not JSON', respond(200, '<html>')],
    ['a body with no id or slug', respond(200, {})],
    ['a network failure', vi.fn(async () => Promise.reject(new Error('ECONNRESET'))) as unknown as typeof fetch],
  ])('refuses the Vercel deploy on %s', async (_label, fetchStub) => {
    quiet();

    await expect(main(vercelEnv, fetchStub)).resolves.toBe(1);
  });

  it.each([
    ['a 404', respond(404, { message: 'not found' })],
    ['a body with no organisation or region', respond(200, {})],
    ['a project in another organisation', respond(200, { organization_id: 'client-org', region: 'ap-south-1' })],
  ])('refuses the Supabase deploy on %s', async (_label, fetchStub) => {
    quiet();

    await expect(main(supabaseEnv, fetchStub)).resolves.toBe(1);
  });

  it('ignores GUARD_FACTS inside GitHub Actions and asks the API instead', async () => {
    const fetchStub = respond(200, { id: 'team_client', slug: 'svaan' });
    quiet();

    await expect(
      main(
        {
          ...vercelEnv,
          GITHUB_ACTIONS: 'true',
          GUARD_FACTS: '{"vercelTeamId":"team_svaan","vercelTeamSlug":"svaan"}',
        },
        fetchStub,
      ),
    ).resolves.toBe(1);
    expect(fetchStub).toHaveBeenCalledOnce();
  });
});

describe('the dry run, as the workflows call it', () => {
  const script = resolve(__dirname, '../check-deploy-target.mjs');

  function run(env: Record<string, string>) {
    try {
      const out = execFileSync('node', [script], {
        env: { PATH: process.env.PATH ?? '', ...env },
        encoding: 'utf8',
        stdio: 'pipe',
      });

      return { code: 0, out };
    } catch (error) {
      const failed = error as { status: number; stderr: string };
      return { code: failed.status, out: failed.stderr };
    }
  }

  const base = {
    DEPLOY_TARGET: 'vercel',
    DEPLOY_ENVIRONMENT: 'develop',
    GITHUB_REPOSITORY: 'svaanglobaltech/trizel-ai',
    GITHUB_REF: 'refs/heads/develop',
    VERCEL_SCOPE: 'svaan',
    VERCEL_ORG_ID: 'team_svaan',
    SVAAN_VERCEL_TEAM_ID: 'team_svaan',
  };

  const svaanFacts = '{"vercelTeamId":"team_svaan","vercelTeamSlug":"svaan"}';

  it('exits 0 for a Svaan target', () => {
    const result = run({ ...base, GUARD_FACTS: svaanFacts });

    expect(result.code).toBe(0);
    expect(result.out).toContain('may go ahead');
  });

  it("exits 1, naming the rule, for the client's Vercel team", () => {
    const result = run({
      ...base,
      GUARD_FACTS: '{"vercelTeamId":"team_svaan","vercelTeamSlug":"malvin-scm"}',
    });

    expect(result.code).toBe(1);
    expect(result.out).toContain("::error::Deploy refused: VERCEL_ORG_ID resolves to the client's team 'malvin-scm'.");
  });

  it('exits 1 in a fork', () => {
    const result = run({
      ...base,
      GITHUB_REPOSITORY: 'someone/trizel-ai',
      GUARD_FACTS: svaanFacts,
    });

    expect(result.code).toBe(1);
  });

  it('exits 0 for qa on the staging project and 1 for production on it, and 0 for production on trizel-prod', () => {
    const staging = {
      DEPLOY_TARGET: 'supabase',
      GITHUB_REPOSITORY: 'svaanglobaltech/trizel-ai',
      SUPABASE_PROJECT_ID: 'evtdhrwhjkcutizcppct',
      SVAAN_SUPABASE_ORG_ID: 'svaan-org',
      GUARD_FACTS: '{"supabaseOrgId":"svaan-org","supabaseRegion":"ap-south-1"}',
    };

    expect(run({ ...staging, DEPLOY_ENVIRONMENT: 'qa', GITHUB_REF: 'refs/heads/qa' }).code).toBe(0);

    const production = run({ ...staging, DEPLOY_ENVIRONMENT: 'production', GITHUB_REF: 'refs/heads/main' });

    expect(production.code).toBe(1);
    expect(production.out).toContain(
      "the Supabase project 'evtdhrwhjkcutizcppct' is not the project environment 'production' may apply to",
    );

    expect(
      run({
        ...staging,
        SUPABASE_PROJECT_ID: 'bhdykniqalsofypkttyg',
        DEPLOY_ENVIRONMENT: 'production',
        GITHUB_REF: 'refs/heads/main',
      }).code,
    ).toBe(0);
  });

  it('exits 1 for a Supabase project outside Mumbai', () => {
    const result = run({
      DEPLOY_TARGET: 'supabase',
      DEPLOY_ENVIRONMENT: 'develop',
      GITHUB_REPOSITORY: 'svaanglobaltech/trizel-ai',
      GITHUB_REF: 'refs/heads/develop',
      SUPABASE_PROJECT_ID: 'snzzxpbbddzjgvdpfops',
      SVAAN_SUPABASE_ORG_ID: 'svaan-org',
      GUARD_FACTS: '{"supabaseOrgId":"svaan-org","supabaseRegion":"us-east-1"}',
    });

    expect(result.code).toBe(1);
    expect(result.out).toContain("runs in 'us-east-1', not 'ap-south-1'");
  });

  describe('from a path the entry-point check used to miss', () => {
    const dir = mkdtempSync(join(tmpdir(), 'deploy guard '));
    const spaced = join(dir, 'check deploy target.mjs');
    const linkDir = `${dir}-link`;

    copyFileSync(script, spaced);
    symlinkSync(dir, linkDir);

    afterAll(() => {
      rmSync(linkDir, { force: true });
      rmSync(dir, { recursive: true, force: true });
    });

    function runAt(path: string, env: Record<string, string>) {
      try {
        execFileSync('node', [path], { env: { PATH: process.env.PATH ?? '', ...env }, stdio: 'pipe' });
        return 0;
      } catch (error) {
        return (error as { status: number }).status;
      }
    }

    it('still refuses with no settings at all, run from a path with a space', () => {
      expect(runAt(spaced, {})).toBe(1);
    });

    it('still refuses with no settings at all, run through a symlinked directory', () => {
      expect(runAt(join(linkDir, 'check deploy target.mjs'), {})).toBe(1);
    });

    it('treats an import as an import, not a run', () => {
      expect(isEntryPoint(undefined, pathToFileURL(spaced).href)).toBe(false);
      expect(isEntryPoint(script, pathToFileURL(spaced).href)).toBe(false);
      expect(isEntryPoint(join(linkDir, 'check deploy target.mjs'), pathToFileURL(spaced).href)).toBe(true);
    });
  });
});
