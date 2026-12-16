#!/usr/bin/env node
/**
 * TRZ-249 · the deploy guard. Both deploy workflows run this before anything is built or applied.
 *
 * It refuses a deploy unless every one of these holds:
 *   1. the workflow runs in svaanglobaltech/trizel-ai;
 *   2. the run is on the chosen environment's branch (develop, qa, main), read from GITHUB_REF so a tag
 *      of the same name does not count, so the code that ships is the code that environment is meant to run;
 *   3. Vercel: the team VERCEL_ORG_ID resolves to has the id SVAAN_VERCEL_TEAM_ID names. Team ids do not
 *      change, unlike slugs, so this is an allowlist of one. VERCEL_SCOPE must also be set, must not be the
 *      client's team, and must equal the resolved team's slug, so the CLI's --scope and the token's team agree;
 *   4. Supabase: the project SUPABASE_PROJECT_ID is one this environment may apply to (a ref pinned in
 *      ENVIRONMENTS: develop to trizel-dev, qa to trizel-staging, production to trizel-prod), belongs to the Svaan
 *      organisation (SVAAN_SUPABASE_ORG_ID) and runs in the environment's region, Mumbai (ap-south-1, OQ-088).
 * Any fact it cannot establish is a refusal: the guard fails closed.
 *
 * Facts come from the Vercel and Supabase APIs, using the tokens the deploy already holds. For a dry run,
 * GUARD_FACTS (JSON: vercelTeamId, vercelTeamSlug, supabaseOrgId, supabaseRegion) replaces the lookups, so
 * the rules can be exercised with no account and no network. Inside GitHub Actions (GITHUB_ACTIONS=true)
 * GUARD_FACTS is ignored, so nothing an earlier step writes to the environment can stand in for the lookups.
 * Node built-ins only, so it runs before install.
 *
 *   DEPLOY_TARGET=vercel DEPLOY_ENVIRONMENT=develop GITHUB_REPOSITORY=... GITHUB_REF=refs/heads/develop \
 *   VERCEL_SCOPE=svaan VERCEL_ORG_ID=team_x SVAAN_VERCEL_TEAM_ID=team_x \
 *   GUARD_FACTS='{"vercelTeamId":"team_x","vercelTeamSlug":"svaan"}' \
 *   node apps/web/scripts/check-deploy-target.mjs
 */

import { realpathSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const ALLOWED_REPOSITORY = 'svaanglobaltech/trizel-ai';

/** The client's Vercel team. A deploy from this repository never lands there (TRZ-093). */
export const FORBIDDEN_VERCEL_TEAMS = ['malvin-scm'];

/**
 * Each environment, the branch it runs, the Supabase region it lives in, and the Supabase project refs it
 * may ever apply to (TRZ-081, checklist step 13). A ref is an identifier, not a secret. `develop` is the
 * development sandbox and `qa` is the hosted staging project, both in Svaan's own organisation in Mumbai.
 * `production` is `trizel-prod` (TRZ-085), created by Sai on 24 Nov 2026 in Mumbai (Postgres 17, point-in-time
 * recovery 7 days); it was pinned by a reviewed pull request, as every entry here must be. An empty list refuses,
 * it never means "any".
 */
export const ENVIRONMENTS = {
  develop: { branch: 'develop', region: 'ap-south-1', supabaseProjects: ['snzzxpbbddzjgvdpfops'] },
  qa: { branch: 'qa', region: 'ap-south-1', supabaseProjects: ['evtdhrwhjkcutizcppct'] },
  production: { branch: 'main', region: 'ap-south-1', supabaseProjects: ['bhdykniqalsofypkttyg'] },
  // Lovisa's deployment in Sydney (TRZ-333) gets its own entry here when its environments are decided.
};

/**
 * @param {{
 *   target: string, environment: string, repository: string, ref: string,
 *   vercelScope?: string, vercelOrgId?: string, expectedVercelTeamId?: string,
 *   vercelTeamId?: string | null, vercelTeamSlug?: string | null,
 *   supabaseProjectId?: string, expectedSupabaseOrgId?: string,
 *   supabaseOrgId?: string | null, supabaseRegion?: string | null,
 * }} input
 * @returns {string[]} one line per refusal; empty means the deploy may go ahead
 */
export function evaluateDeployTarget(input) {
  const refusals = [];

  if (input.repository !== ALLOWED_REPOSITORY) {
    refusals.push(`runs in ${input.repository || '(unknown)'}, not ${ALLOWED_REPOSITORY}`);
  }

  const environment = ENVIRONMENTS[(input.environment || '').toLowerCase()];

  if (!environment) {
    refusals.push(`environment '${input.environment || ''}' is not one of ${Object.keys(ENVIRONMENTS).join(', ')}`);
  } else if (input.ref !== `refs/heads/${environment.branch}`) {
    refusals.push(
      `environment '${input.environment}' runs branch '${environment.branch}', but this run is on '${input.ref || '(unknown)'}'`,
    );
  }

  if (input.target === 'vercel') {
    const scope = (input.vercelScope || '').trim();
    const slug = (input.vercelTeamSlug || '').trim();
    const teamId = (input.vercelTeamId || '').trim();
    const expectedTeamId = (input.expectedVercelTeamId || '').trim();

    if (!scope) {
      refusals.push('VERCEL_SCOPE is not set');
    } else if (FORBIDDEN_VERCEL_TEAMS.includes(scope.toLowerCase())) {
      refusals.push(`VERCEL_SCOPE names the client's team '${scope}'`);
    }

    if (!input.vercelOrgId) {
      refusals.push('VERCEL_ORG_ID is not set');
    } else if (!expectedTeamId) {
      refusals.push('SVAAN_VERCEL_TEAM_ID is not set, so the team cannot be checked');
    } else if (!teamId || !slug) {
      refusals.push('the Vercel team for VERCEL_ORG_ID could not be resolved');
    } else if (FORBIDDEN_VERCEL_TEAMS.includes(slug.toLowerCase())) {
      refusals.push(`VERCEL_ORG_ID resolves to the client's team '${slug}'`);
    } else if (teamId !== expectedTeamId) {
      refusals.push(`VERCEL_ORG_ID resolves to team id '${teamId}', not the Svaan team`);
    } else if (scope && slug.toLowerCase() !== scope.toLowerCase()) {
      refusals.push(`VERCEL_ORG_ID resolves to team '${slug}', but VERCEL_SCOPE is '${scope}'`);
    }
  } else if (input.target === 'supabase') {
    if (!input.supabaseProjectId) {
      refusals.push('SUPABASE_PROJECT_ID is not set');
    }

    if (!input.expectedSupabaseOrgId) {
      refusals.push('SVAAN_SUPABASE_ORG_ID is not set, so the project owner cannot be checked');
    } else if (!input.supabaseOrgId) {
      refusals.push('the organisation of the Supabase project could not be resolved');
    } else if (input.supabaseOrgId !== input.expectedSupabaseOrgId) {
      refusals.push(`the Supabase project belongs to organisation '${input.supabaseOrgId}', not the Svaan organisation`);
    }

    if (environment && input.supabaseProjectId) {
      if (environment.supabaseProjects.length === 0) {
        refusals.push(`no Supabase project is allowed for environment '${input.environment}'`);
      } else if (!environment.supabaseProjects.includes(input.supabaseProjectId)) {
        refusals.push(
          `the Supabase project '${input.supabaseProjectId}' is not the project environment '${input.environment}' may apply to`,
        );
      }
    }

    if (environment) {
      if (!input.supabaseRegion) {
        refusals.push('the region of the Supabase project could not be resolved');
      } else if (input.supabaseRegion !== environment.region) {
        refusals.push(`the Supabase project runs in '${input.supabaseRegion}', not '${environment.region}'`);
      }
    }
  } else {
    refusals.push(`DEPLOY_TARGET '${input.target || ''}' is not vercel or supabase`);
  }

  return refusals;
}

/**
 * @param {Record<string, string | undefined>} env
 * @param {typeof fetch} [fetchImpl] injected by the tests; the real fetch otherwise
 */
export async function lookUpFacts(env, fetchImpl = fetch) {
  if (env.GUARD_FACTS && env.GITHUB_ACTIONS !== 'true') {
    return JSON.parse(env.GUARD_FACTS);
  }

  const facts = {};

  if (env.DEPLOY_TARGET === 'vercel' && env.VERCEL_ORG_ID && env.VERCEL_TOKEN) {
    const response = await fetchImpl(`https://api.vercel.com/v2/teams/${encodeURIComponent(env.VERCEL_ORG_ID)}`, {
      headers: { Authorization: `Bearer ${env.VERCEL_TOKEN}` },
    });

    if (response.ok) {
      const team = await response.json();
      facts.vercelTeamId = team.id ?? null;
      facts.vercelTeamSlug = team.slug ?? null;
    }
  }

  if (env.DEPLOY_TARGET === 'supabase' && env.SUPABASE_PROJECT_ID && env.SUPABASE_ACCESS_TOKEN) {
    const response = await fetchImpl(
      `https://api.supabase.com/v1/projects/${encodeURIComponent(env.SUPABASE_PROJECT_ID)}`,
      { headers: { Authorization: `Bearer ${env.SUPABASE_ACCESS_TOKEN}` } },
    );

    if (response.ok) {
      const project = await response.json();
      facts.supabaseOrgId = project.organization_id ?? null;
      facts.supabaseRegion = project.region ?? null;
    }
  }

  return facts;
}

/** @returns {Promise<number>} the exit code: 0 lets the deploy go ahead, 1 refuses it */
export async function main(env, fetchImpl = fetch) {
  let facts = {};

  try {
    facts = await lookUpFacts(env, fetchImpl);
  } catch (error) {
    console.error(`::error::The deploy guard could not look up the deploy target: ${error.message}`);
  }

  const refusals = evaluateDeployTarget({
    target: env.DEPLOY_TARGET,
    environment: env.DEPLOY_ENVIRONMENT,
    repository: env.GITHUB_REPOSITORY,
    ref: env.GITHUB_REF,
    vercelScope: env.VERCEL_SCOPE,
    vercelOrgId: env.VERCEL_ORG_ID,
    expectedVercelTeamId: env.SVAAN_VERCEL_TEAM_ID,
    vercelTeamId: facts.vercelTeamId,
    vercelTeamSlug: facts.vercelTeamSlug,
    supabaseProjectId: env.SUPABASE_PROJECT_ID,
    expectedSupabaseOrgId: env.SVAAN_SUPABASE_ORG_ID,
    supabaseOrgId: facts.supabaseOrgId,
    supabaseRegion: facts.supabaseRegion,
  });

  if (refusals.length > 0) {
    for (const refusal of refusals) {
      console.error(`::error::Deploy refused: ${refusal}.`);
    }

    return 1;
  }

  console.log(
    `Deploy guard: ${env.DEPLOY_TARGET} to ${env.DEPLOY_ENVIRONMENT} from ${env.GITHUB_REPOSITORY}@${env.GITHUB_REF} may go ahead.`,
  );

  return 0;
}

/**
 * True when node was asked to run this file, and false when a test imports it. Both sides go through
 * realpath, so a path with a space (percent-encoded in the URL) or a symlinked directory (macOS /tmp)
 * still matches. Comparing the raw strings let the guard exit 0 without checking anything in those cases.
 */
export function isEntryPoint(argvPath, moduleUrl) {
  if (!argvPath) {
    return false;
  }

  try {
    return realpathSync(argvPath) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}

if (isEntryPoint(process.argv[1], import.meta.url)) {
  process.exitCode = await main(process.env);
}
