#!/usr/bin/env node
/**
 * TRZ-314 · every place that creates the all-access (service-role) client is classified.
 *
 * check-gate-census.mjs (TRZ-357) already requires a `serviceRole` reason on every route method and server action whose
 * code reaches the client. It does not see a call site that no route or action reaches: a page, a component, a plain
 * server module a page imports, a package service, a Supabase edge function. A new one there got past every check.
 *
 * This finds every top-level declaration, in every non-test source file under SITE_ROOTS, whose text creates the client
 * (getSupabaseServerAdminClient(, or the service-role key itself), and requires each to be either
 *   · reached by a census entry in gate-census.json (its text is in what the census reads for that entry), which then
 *     carries the serviceRole reason or is a listed gap, or
 *   · named in service-role-sites.json as `file#declaration` with a gate and a reason: why the caller's own session is
 *     not enough. A `gap` there needs an owner (TRZ-nnn), as in the census.
 * A listed site that no longer exists, or that a census entry now reaches, fails too, so the list stays true. Code that
 * creates the client outside any declaration (an edge function's top-level `serve(...)`) is the site `file#<module>`.
 *
 * WHAT IT IS NOT, as the census says of itself: it reads source text. It proves every site is classified and the
 * declared kind of gate shows in the file's text (a super-admin check, a secret, a token), not that the gate is right.
 *
 * Usage: node apps/web/scripts/check-service-role-sites.mjs   (also run by check-gate-census.mjs)
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// check-gate-census.mjs imports this file and this file imports it: only its functions are used, and only when called,
// so the cycle is safe. Its constants are not read here at load time, which is why the root is worked out again.
import {
  blankComments,
  collectEntries,
  loadDeclarations,
  normalise,
  topLevelDeclarations,
} from './check-gate-census.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const SITES_PATH = join(REPO_ROOT, 'apps', 'web', 'scripts', 'service-role-sites.json');

/** Where call sites are looked for, relative to the repository root. */
export const SITE_ROOTS = ['apps/web/app', 'apps/web/lib', 'packages', 'domestic/packages/actions', 'apps/web/supabase/functions'];

export const SITE_GATES = ['super-admin', 'secret', 'token', 'permission', 'internal', 'public', 'gap'];

const SKIP_DIRS = new Set(['node_modules', '.next', '.turbo', 'dist', 'build', '__tests__', '__mocks__', 'coverage']);
export const CREATES_CLIENT = /\bgetSupabaseServerAdminClient\s*\(|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/;

// What a declared gate must show somewhere in the file, read the way check-gate-census.mjs reads an entry.
const SHOWS = {
  'super-admin': /\badminAction\s*\(|\bisSuperAdmin\s*\(|\brequireSuperAdmin\s*\(|\bAdminGuard\b|\bis_super_admin\b/,
  secret:
    /process\.env\.[A-Z0-9_]*(?:SECRET|SIGNING|WEBHOOK|DRAIN)[A-Z0-9_]*|Deno\.env\.get\(\s*['"][A-Z0-9_]*(?:SECRET|SIGNING|WEBHOOK)[A-Z0-9_]*['"]|\btimingSafeEqual\b|\bverify\w*Signature\w*\s*\(|\bsvix\b|\bconstructEvent\w*\s*\(|\bverifyWebhook\w*\s*\(|\bhandleWebhookEvent\s*\(|\bauthorization\b/i,
  token: /\b\w*[Tt]oken\b/,
  permission:
    /\bhas_permission\b|\bhasPermission\s*\(|\b(?:check|require|assert|verify|ensure)\w*(?:Permission|Access|Member|Membership|Owner|Role|Manager)\w*\s*\(|\bcan(?:Lsp|Update|Add|Manage|Access|Edit|Approve)\w*\s*\(|\bhas_role_on_account\b|\bis_account_owner\b/,
};

// Paths whose every request already passed a super-admin check before reaching the file: apps/web/proxy.ts sends every
// /admin path through adminMiddleware (isSuperAdmin, else a redirect to /404), and the admin feature package's pages are
// rendered only under /admin (packages/features/admin/src/components/admin-account-page.tsx by app/admin/accounts/[id]).
export const SUPER_ADMIN_PATHS = ['apps/web/app/admin/', 'packages/features/admin/'];

function walk(dir, visit) {
  if (!existsSync(dir)) return;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, visit);
    else if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !/\.(test|spec|d)\.tsx?$/.test(entry.name)) visit(full);
  }
}

/**
 * The file's own text and the text of the files it imports directly from this repository (a relative path, `~/`, or a
 * Deno `./x.ts` spec), one level: where a declared gate is looked for. A gate further away is not seen, and the entry
 * then fails until it is listed with a gate the file or its direct imports show.
 */
function gateText(file, code, repoRoot) {
  let text = code;
  for (const m of code.matchAll(/^\s*import\s[^;]*?from\s*['"]([^'"]+)['"]/gm)) {
    const spec = m[1];
    let base;
    if (spec.startsWith('.')) base = resolve(dirname(file), spec);
    else if (spec.startsWith('~/')) base = join(repoRoot, 'apps', 'web', spec.slice(2));
    else continue;
    const hit = [base, `${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx')]
      .find((c) => existsSync(c) && /\.tsx?$/.test(c));
    if (hit) text += `\n${blankComments(readFileSync(hit, 'utf8'))}`;
  }
  return text;
}

/** Every call site: { key, file, name, text, fileText }. One per top-level declaration that creates the client. */
export function collectSites(repoRoot = REPO_ROOT, roots = SITE_ROOTS) {
  const sites = [];
  for (const root of roots) {
    walk(join(repoRoot, root), (file) => {
      const code = blankComments(readFileSync(file, 'utf8'));
      if (!CREATES_CLIENT.test(code)) return;
      const rel = relative(repoRoot, file).split(sep).join('/');
      const decls = topLevelDeclarations(code);
      const shown = gateText(file, code, repoRoot);
      let outside = code;
      for (const d of decls) {
        outside = outside.slice(0, d.start) + ' '.repeat(d.end - d.start) + outside.slice(d.end);
        if (d.name && CREATES_CLIENT.test(d.text)) sites.push({ key: `${rel}#${d.name}`, file: rel, name: d.name, text: d.text, fileText: shown });
      }
      if (CREATES_CLIENT.test(outside)) sites.push({ key: `${rel}#<module>`, file: rel, name: '<module>', text: outside, fileText: shown });
    });
  }
  return sites.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

/** The census entries that reach each site: { siteKey: [{ key, gate }] }. */
export function censusCoverage(sites, entries, declarations) {
  const out = {};
  for (const site of sites) {
    out[site.key] = entries
      .filter((e) => e.file === site.file && e.name === site.name || e.context.includes(site.text))
      .map((e) => ({ key: e.key, gate: declarations[e.key] === undefined ? undefined : normalise(declarations[e.key]).gate }));
  }
  return out;
}

/** { findings, listed, census, gaps } for the sites against the census and the list. */
export function runSites(sites, coverage, listed) {
  const findings = [];
  const gaps = [];
  let census = 0;
  let classified = 0;
  const present = new Set(sites.map((s) => s.key));

  for (const site of sites) {
    const reached = coverage[site.key] ?? [];
    const raw = listed[site.key];
    if (reached.length) {
      if (raw !== undefined) {
        findings.push({ key: site.key, problem: `listed, but census entry ${reached[0].key} reaches it and carries its reason: remove the line` });
      }
      census += 1;
      continue;
    }
    if (raw === undefined) {
      findings.push({ key: site.key, problem: 'creates the service-role client, and no census entry reaches it and service-role-sites.json does not list it' });
      continue;
    }
    const d = normalise(raw);
    if (!SITE_GATES.includes(d.gate)) {
      findings.push({ key: site.key, problem: `'${d.gate}' is not a gate here: use one of ${SITE_GATES.join(', ')}` });
      continue;
    }
    if ((d.reason ?? '').trim().length < 10) {
      findings.push({ key: site.key, problem: 'needs a reason saying why the caller\'s own session is not enough' });
      continue;
    }
    if (d.gate === 'gap') {
      if (!/^TRZ-\d+$/.test(d.owner ?? '')) {
        findings.push({ key: site.key, problem: 'a gap needs an owner (TRZ-nnn)' });
        continue;
      }
      gaps.push({ key: site.key, owner: d.owner, reason: d.reason });
    } else if (SHOWS[d.gate] && !SHOWS[d.gate].test(site.fileText) && !(d.gate === 'super-admin' && SUPER_ADMIN_PATHS.some((p) => site.file.startsWith(p)))) {
      findings.push({ key: site.key, problem: `declared ${d.gate}, but the file shows no ${d.gate} check` });
      continue;
    }
    classified += 1;
  }
  for (const key of Object.keys(listed)) {
    if (key.startsWith('_')) continue;
    if (!present.has(key)) findings.push({ key, problem: 'listed, but no such call site exists any more: remove the line' });
  }
  return { findings, gaps, census, classified };
}

export function loadSites(path = SITES_PATH) {
  return existsSync(path) ? JSON.parse(readFileSync(path, 'utf8')) : {};
}

/** @returns {number} the exit code */
export function main({ repoRoot = REPO_ROOT, sitesPath = SITES_PATH, declarationsPath, entries } = {}) {
  const sites = collectSites(repoRoot);
  const coverage = censusCoverage(sites, entries ?? collectEntries(repoRoot), loadDeclarations(declarationsPath));
  const { findings, gaps, census, classified } = runSites(sites, coverage, loadSites(sitesPath));
  if (findings.length) {
    console.error(`check-service-role-sites (TRZ-314): ${findings.length} problem(s):`);
    for (const f of findings) console.error(`  ${f.key}: ${f.problem}`);
    return 1;
  }
  console.log(`check-service-role-sites: ${sites.length} call sites of the service-role client, ${census} reached by the gate census, ${classified} listed in service-role-sites.json (${gaps.length} of them gaps).`);
  return 0;
}

if (process.argv[1] && process.argv[1].endsWith('check-service-role-sites.mjs')) {
  process.exitCode = main();
}
