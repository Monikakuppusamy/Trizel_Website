/**
 * AT-DECC-019 · the domestic module boundary, as a test rather than a convention.
 *
 * `packages/domain` is meant to be the one place business logic lives, reachable from the demo API
 * today and from apps/web route handlers once TRZ-PLT wires them up (tenantContext.ts §"WHAT A ROUTE
 * HANDLER IN apps/web WILL DO WITH IT"). That only stays true if nothing in domain/src ever imports
 * apps/web, a @kit/* platform package, or the ocean/InAudit modules — because the day one of those
 * imports lands, domain stops being portable to whichever caller wires it next, and the "three ports,
 * no HTTP type" seam tenantContext.ts documents in prose becomes a claim nothing checks.
 *
 * This is a plain vitest file: it derives every import in domain/src from the source with a regex
 * census (the AT-COM-014 pattern in buySideConfidentiality.test.ts), classifies each specifier, and
 * fails on anything unclassified. No database, no network — it runs on every invocation, unlike the
 * DBNAME-gated integration suites in this directory.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SRC_DIR = join(ROOT, 'packages', 'domain', 'src');

/**
 * Matches `import ... from '...'`, `export { ... } from '...'` / `export * from '...'`, and
 * `require('...')`. Deliberately anchored on the `import`/`export`/`require(` keyword rather than
 * a bare `from '...'`, because domain/src has real string literals containing the word "from"
 * (e.g. `line('Pickup from', ...)` in notificationRender.ts, `${from}` in spendAuthService.ts) that
 * a bare `from\s*['"]` regex would misread as a module specifier. Verified against the full source
 * tree: this pattern extracts exactly the real import/export/require specifiers and nothing else.
 */
const IMPORT_RE = /\bimport\s+(?:type\s+)?[\s\S]*?\bfrom\s*['"]([^'"]+)['"]/g;
const EXPORT_FROM_RE = /\bexport\s+(?:type\s+)?(?:\*|\{[\s\S]*?\})\s*from\s*['"]([^'"]+)['"]/g;
const REQUIRE_RE = /\brequire\(\s*['"]([^'"]+)['"]\s*\)/g;

function importsOf(source: string): string[] {
  const specs = new Set<string>();
  for (const m of source.matchAll(IMPORT_RE)) specs.add(m[1]!);
  for (const m of source.matchAll(EXPORT_FROM_RE)) specs.add(m[1]!);
  for (const m of source.matchAll(REQUIRE_RE)) specs.add(m[1]!);
  return [...specs];
}

/** node builtins, and the three third-party packages domain/src is allowed to depend on. */
function isAllowedExternal(spec: string): boolean {
  if (spec.startsWith('node:')) return true;
  if (spec === 'pg' || spec.startsWith('pg/')) return true;
  if (spec === 'zod' || spec.startsWith('zod/')) return true;
  if (spec === 'react' || spec.startsWith('react/')) return true;
  return false;
}

/** A relative import that resolves to a path still inside packages/domain/src. */
function isInternal(spec: string, fromFile: string): boolean {
  if (!spec.startsWith('./') && !spec.startsWith('../')) return false;
  const resolved = resolve(dirname(fromFile), spec);
  return resolved === SRC_DIR || resolved.startsWith(SRC_DIR + '/');
}

describe('AT-DECC-019 · the domestic module boundary', () => {
  const files = readdirSync(SRC_DIR).filter((f) => f.endsWith('.ts'));

  it('every import in packages/domain/src is internal, an allowed external, or fails the census', () => {
    expect(files.length, 'domain/src must contain source files, or this census proves nothing').toBeGreaterThan(0);

    const unclassified: string[] = [];

    for (const file of files) {
      const fullPath = join(SRC_DIR, file);
      const source = readFileSync(fullPath, 'utf8');

      for (const spec of importsOf(source)) {
        if (isInternal(spec, fullPath)) continue;
        if (isAllowedExternal(spec)) continue;
        unclassified.push(`${file}: ${spec}`);
      }
    }

    // This is the assertion the milestone's TEST step exercises: add `import { x } from
    // '@kit/supabase/foo'` to any file in domain/src and this array stops being empty, naming the
    // file and the import.
    expect(unclassified, 'every import in domain/src must be internal or an allowed external (node, pg, zod, react)').toEqual([]);
  });

  it('no file in domain/src names apps/web, a @kit/* package, or the ocean/InAudit modules — even in a comment', () => {
    // Belt-and-suspenders over the classification above: the milestone's ban list is spelled out
    // literally here so it stays legible without having to reason through the allowlist to derive it.
    // tenantContext.ts is excluded from the raw-text scan: it is the one file this milestone's INPUT
    // names as already documenting the seam IN PROSE ("apps/web" appears in its module comment,
    // describing the caller that will implement TenantContextPorts) — that file gets its own,
    // narrower check below (it must never reference apps/web through an actual import).
    const bannedPatterns = ['apps/web', '@kit/', 'apps/ocean', 'ocean/', 'InAudit', 'inaudit'];

    const offenders: string[] = [];
    for (const file of files) {
      if (file === 'tenantContext.ts') continue;
      const source = readFileSync(join(SRC_DIR, file), 'utf8');
      for (const pattern of bannedPatterns) {
        if (source.includes(pattern)) offenders.push(`${file}: contains "${pattern}"`);
      }
    }

    expect(offenders, 'domain/src must never reference apps/web, @kit/*, or the ocean/InAudit modules').toEqual([]);
  });

  it('tenantContext.ts names the one seam allowed to cross, and stays caller-agnostic itself', () => {
    // tenantContext.ts §"THREE PORTS, NO HTTP TYPE" (lines 11-97 as of this writing): the crossing
    // direction is a CALLER — apps/web's route handlers, or today's demo API — implementing
    // TenantContextPorts and calling INTO domain, never domain importing the caller. That is the one
    // seam this boundary allows, and it is a seam in the CALL GRAPH, not an import: domain/src never
    // imports apps/web or the demo API, it only exports an interface (TenantContextPorts) narrow
    // enough that any caller — Next.js, node's http, or none of the above — can implement it.
    const src = readFileSync(join(SRC_DIR, 'tenantContext.ts'), 'utf8');

    expect(src, 'tenantContext.ts must export the port-based TenantContextPorts interface').toMatch(
      /export interface TenantContextPorts/,
    );

    // No HTTP type: the PORTS INTERFACE ITSELF must stay structurally typed (query/session/account
    // as plain functions) rather than accepting a framework request object, which is what would turn
    // this seam into a dependency running the wrong way. The module comment is allowed to NAME
    // NextRequest/IncomingMessage in prose (it does, explaining exactly why they are absent below) —
    // what must never happen is either type appearing inside the interface body.
    const portsBody = src.slice(
      src.indexOf('export interface TenantContextPorts'),
      src.indexOf('}', src.indexOf('export interface TenantContextPorts')),
    );
    expect(portsBody, 'TenantContextPorts must not reference a framework HTTP request type').not.toMatch(
      /IncomingMessage|NextRequest/,
    );

    // And the seam is documented in prose at the point a future implementer will actually read it.
    expect(src, 'tenantContext.ts must document the apps/web seam in its module comment').toMatch(
      /WHAT A ROUTE HANDLER IN apps\/web WILL DO WITH IT/,
    );
  });
});
