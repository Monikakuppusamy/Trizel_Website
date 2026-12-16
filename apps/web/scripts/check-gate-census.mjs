#!/usr/bin/env node
/**
 * TRZ-357 · every API route and every server action names its gate.
 *
 * ADR-018 Amendment 1 section 5(a): "a census test over routes and actions, so that a route without a declared access
 * rule fails the build". This is that census. It finds every exported HTTP method in a `route.ts` under apps/web/app,
 * and every export of a `'use server'` file under apps/web/app, apps/web/lib, packages/ and domestic/packages/actions,
 * and requires each to be named in scripts/gate-census.json with one of these gates:
 *
 *   permission    the caller's permission on the account is checked: has_permission, a check*Permission helper, the
 *                 route wrapper's `permission:` option, or a domestic trz_may_see / trz_has_any call
 *   super-admin   only a super admin passes: adminAction, isSuperAdmin, requireSuperAdmin, AdminGuard
 *   secret        a shared secret or a signature: CRON_SECRET, a webhook secret, a signature verification
 *   token         a one-time token in the request is the credential (an invitation, a claim, a reset link)
 *   self          it acts only for the signed-in caller, by the id (or address) the session gives: it makes or sends
 *                 something for the caller alone and takes no other account or user as input (an OTP to the caller's
 *                 own address, a team the caller will own). Signed in, its body reads the caller's identity, and the
 *                 reason says what it acts on; whether the input names anybody else is the reviewer's to check
 *   sql           the caller's own session does the work (the user-scoped client, signed in or not), so row security or
 *                 the database function it calls decides; no service-role client is used
 *   internal      exported from a 'use server' file but takes a database client as its first argument, which a browser
 *                 cannot send, so a direct call can do nothing; it belongs in a plain server module
 *   public        open by design, with the reason written down
 *   gap           no gate yet: a current failure, listed with the task that owns it and the reason
 *
 * A declaration is checked against the code: a `permission` entry with no permission check, an `sql` entry that uses
 * the service-role client, or a `super-admin` entry with no super-admin check fails. So does an entry that is not
 * declared, a declaration whose entry no longer exists, a `gap` without an owner (TRZ-nnn) and a reason, and a `public`
 * `token` or `self` entry without a reason, and a `self` entry that is not signed in or whose body does not read the
 * caller's identity (user.id, user.email, auth.uid()).
 *
 * Every entry whose code reaches the service-role client carries a `serviceRole` reason: why the caller's own session
 * is not enough (another account's rows, auth.admin, a function granted to the service role only). A gap's own reason
 * covers it. A `serviceRole` reason on an entry that no longer reaches the client fails too, so the reasons stay true.
 *
 * WHAT IT IS NOT, as check-slice-pattern.py says of itself: it reads source text. It reads an entry's own body and the
 * helpers in the same file that the body calls, by name; a helper imported from another file counts by its name only
 * (requireRoleManager, checkEditPermission). It proves that each entry is declared and that the code shows the declared
 * kind of gate, not that the gate is correct. Row security and the permission tables are pgTAP's job. The demo API's
 * routes are censused separately, by the write-path registry (public.trz_write_paths) and the route registry in
 * domestic/packages/domain/tests/buySideConfidentiality.test.ts.
 *
 * It runs before every push (.githooks/pre-push) and in the clean room (domestic/scripts/cleanroom-verify.sh), since
 * hosted CI is not running yet. Node built-ins only.
 *
 * Usage: node apps/web/scripts/check-gate-census.mjs             check; exit 1 on any finding
 *        node apps/web/scripts/check-gate-census.mjs --suggest   also print a declaration to copy for each undeclared
 *                                                                entry, from what its code shows (it writes nothing)
 */
import { existsSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

import { main as checkServiceRoleSites } from './check-service-role-sites.mjs';

export const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const DECLARATIONS_PATH = join(REPO_ROOT, 'apps', 'web', 'scripts', 'gate-census.json');

export const GATES = ['permission', 'super-admin', 'secret', 'token', 'self', 'sql', 'internal', 'public', 'gap'];

const HTTP_METHODS = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD', 'OPTIONS']);
const SKIP_DIRS = new Set(['node_modules', '.next', '.turbo', 'dist', 'build', '__tests__', '__mocks__', 'coverage']);

/** Where routes and actions are looked for, relative to the repository root. */
export const SEARCH_ROOTS = [
  { dir: 'apps/web/app', routes: true },
  { dir: 'apps/web/lib', routes: false },
  { dir: 'packages', routes: false },
  { dir: 'domestic/packages/actions', routes: false },
];

// ── reading source text ─────────────────────────────────────────────────────────────────────────

/** Replace comments with spaces, keeping offsets, so prose cannot satisfy a rule and offsets stay valid. */
export function blankComments(src) {
  let out = '';
  let i = 0;
  const n = src.length;
  let quote = null;
  const templateDepth = [];

  while (i < n) {
    const c = src[i];
    const next = src[i + 1];

    if (quote) {
      out += c;
      if (c === '\\') {
        out += src[i + 1] ?? '';
        i += 2;
        continue;
      }
      if (quote === '`' && c === '$' && next === '{') {
        out += '{';
        templateDepth.push(0);
        quote = null;
        i += 2;
        continue;
      }
      if (c === quote) quote = null;
      i += 1;
      continue;
    }

    if (c === '/' && next === '/') {
      while (i < n && src[i] !== '\n') {
        out += ' ';
        i += 1;
      }
      continue;
    }
    if (c === '/' && next === '*') {
      while (i < n && !(src[i] === '*' && src[i + 1] === '/')) {
        out += src[i] === '\n' ? '\n' : ' ';
        i += 1;
      }
      out += '  ';
      i += 2;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') {
      quote = c;
      out += c;
      i += 1;
      continue;
    }
    if (templateDepth.length > 0) {
      if (c === '{') templateDepth[templateDepth.length - 1] += 1;
      if (c === '}') {
        if (templateDepth[templateDepth.length - 1] === 0) {
          templateDepth.pop();
          quote = '`';
          out += c;
          i += 1;
          continue;
        }
        templateDepth[templateDepth.length - 1] -= 1;
      }
    }
    out += c;
    i += 1;
  }

  return out;
}

/**
 * The end offset (exclusive) of the top-level statement that starts at `start`, in comment-free source. A statement
 * ends at a `;` outside every bracket, at the `}` that closes a function or class declaration, or at a line break
 * after its brackets have closed. Strings and template literals are skipped.
 */
export function statementEnd(src, start) {
  let depth = 0;
  let opened = false;
  let bodyOpened = false;
  let quote = null;
  const templateDepth = [];
  const head = src.slice(start, start + 80);
  const isDeclaration = /^(export\s+)?(default\s+)?(async\s+)?(function|class)\b/.test(head);

  for (let i = start; i < src.length; i++) {
    const c = src[i];

    if (quote) {
      if (c === '\\') {
        i += 1;
        continue;
      }
      if (quote === '`' && c === '$' && src[i + 1] === '{') {
        templateDepth.push(depth);
        depth += 1;
        quote = null;
        i += 1;
        continue;
      }
      if (c === quote) quote = null;
      continue;
    }

    if (c === "'" || c === '"' || c === '`') {
      quote = c;
      continue;
    }
    if (c === '(' || c === '[' || c === '{') {
      // A declaration's body is the first `{` at depth 0 that does not open a type literal in its signature
      // (`: Promise<{ ok: boolean }>`): one after `)`, `>`, `}` or a type name, not after `:`, `<`, `|`, `&` or `,`.
      if (c === '{' && depth === 0 && isDeclaration && !bodyOpened) {
        const before = src.slice(start, i).replace(/\s+$/, '');
        const prev = before[before.length - 1] ?? '';
        if (!/[:<|&,=(]/.test(prev)) bodyOpened = true;
      }
      depth += 1;
      opened = true;
      continue;
    }
    if (c === ')' || c === ']' || c === '}') {
      depth -= 1;
      if (c === '}' && templateDepth.length > 0 && templateDepth[templateDepth.length - 1] === depth) {
        templateDepth.pop();
        quote = '`';
        continue;
      }
      if (depth === 0 && c === '}' && isDeclaration && bodyOpened) return i + 1;
      continue;
    }
    if (depth === 0 && c === ';' && !(isDeclaration && !bodyOpened)) return i + 1;
    if (depth === 0 && c === '\n' && opened && !isDeclaration) {
      const rest = src.slice(i + 1);
      // A continuation line (a chained call, an operator, a closing bracket) belongs to the same statement.
      if (!/^\s*([.)\]},?:&|+\-*/=]|as\b|satisfies\b)/.test(rest)) return i;
    }
  }

  return src.length;
}

/** The top-level statements of a file that declare something: exports and same-file helpers. */
export function topLevelDeclarations(code) {
  const found = [];
  const pattern =
    /^(export\s+)?(?:default\s+)?(?:async\s+)?(?:(function)\s*\*?\s*([A-Za-z_$][\w$]*)|(?:const|let|var)\s+([A-Za-z_$][\w$]*)|(class)\s+([A-Za-z_$][\w$]*))/gm;
  let match;

  while ((match = pattern.exec(code)) !== null) {
    const start = match.index;
    const name = match[3] ?? match[4] ?? match[6];
    const end = statementEnd(code, start);
    found.push({ name, exported: Boolean(match[1]), start, end, text: code.slice(start, end) });
    pattern.lastIndex = Math.max(end, start + 1);
  }

  return found;
}

function isUseServerFile(code) {
  return /^\s*['"]use server['"]/.test(code);
}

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
 * Every route method and server action under the search roots, each with the source the census reads for it: its own
 * body and the same-file helpers it reaches by name.
 */
export function collectEntries(repoRoot = REPO_ROOT, roots = SEARCH_ROOTS) {
  const entries = [];

  for (const root of roots) {
    walk(join(repoRoot, root.dir), (file) => {
      const raw = readFileSync(file, 'utf8');
      const isRoute = root.routes && /^route\.tsx?$/.test(file.split(sep).pop());
      const isAction = isUseServerFile(raw);
      if (!isRoute && !isAction) return;

      const { declarations, imports } = parsedFile(file, repoRoot);
      const named = declarations.filter((d) => d.name);
      const rel = relative(repoRoot, file).split(sep).join('/');

      for (const d of declarations) {
        if (!d.exported || !d.name) continue;
        if (isRoute && !HTTP_METHODS.has(d.name)) continue;
        if (!isRoute && /^export\s+(type|interface)\b/.test(d.text)) continue;

        entries.push({
          key: `${rel}#${d.name}`,
          kind: isRoute ? 'route' : 'action',
          file: rel,
          name: d.name,
          body: d.text,
          context: reachable(d.text, named.filter((h) => h !== d), imports, repoRoot),
        });
      }
    });
  }

  return entries.sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
}

const parsedCache = new Map();

/** A file's top-level declarations and its imports from files in this repository (relative or `~/`). */
function parsedFile(file, repoRoot) {
  if (parsedCache.has(file)) return parsedCache.get(file);
  const code = blankComments(readFileSync(file, 'utf8'));
  const imports = new Map();
  const importPattern = /^import\s+(?:type\s+)?\{([^}]*)\}\s*from\s*['"]([^'"]+)['"]/gm;
  let m;
  while ((m = importPattern.exec(code)) !== null) {
    const target = resolveImport(file, m[2], repoRoot);
    if (!target) continue;
    for (const part of m[1].split(',')) {
      const [original, local] = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/);
      if (original) imports.set((local ?? original).trim(), { file: target, name: original.trim() });
    }
  }
  const parsed = { declarations: topLevelDeclarations(code), imports };
  parsedCache.set(file, parsed);
  return parsed;
}

function resolveImport(fromFile, spec, repoRoot) {
  let base;
  if (spec.startsWith('.')) base = resolve(dirname(fromFile), spec);
  else if (spec.startsWith('~/')) base = join(repoRoot, 'apps', 'web', spec.slice(2));
  else return null;
  for (const candidate of [`${base}.ts`, `${base}.tsx`, join(base, 'index.ts'), join(base, 'index.tsx'), base]) {
    if (existsSync(candidate) && /\.tsx?$/.test(candidate)) return candidate;
  }
  return null;
}

const mentions = (text, name) => new RegExp(`\\b${name.replace(/\$/g, '\\$')}\\b`).test(text);

/**
 * The body plus everything it reaches by name, transitively: same-file declarations (a helper, or another export it
 * hands off to) and functions imported from this repository's own files, followed three files deep.
 */
function reachable(body, helpers, imports, repoRoot, depth = 0, seen = new Set()) {
  const included = new Set();
  let text = body;
  let grew = true;

  while (grew) {
    grew = false;
    for (const h of helpers) {
      if (included.has(h.name) || !mentions(text, h.name)) continue;
      included.add(h.name);
      text += `\n${h.text}`;
      grew = true;
    }
    if (depth >= 3) continue;
    for (const [local, target] of imports) {
      const id = `${target.file}#${target.name}`;
      if (included.has(`import:${local}`) || seen.has(id) || !mentions(text, local)) continue;
      included.add(`import:${local}`);
      seen.add(id);
      const other = parsedFile(target.file, repoRoot);
      const decl = other.declarations.find((d) => d.exported && d.name === target.name);
      if (!decl) continue;
      text += `\n${reachable(decl.text, other.declarations.filter((d) => d.name && d !== decl), other.imports, repoRoot, depth + 1, seen)}`;
      grew = true;
    }
  }

  return text;
}

// ── what the code shows ─────────────────────────────────────────────────────────────────────────

const MARKERS = {
  superAdmin: /\badminAction\s*\(|\bisSuperAdmin\s*\(|\brequireSuperAdmin\s*\(|\bAdminGuard\b|\bis_super_admin\b/,
  // submit_rate_card_for_approval and update_rate_card_approvers are SECURITY DEFINER functions whose first step is
  // the caller's permission check on the rate card (20261127130000_harden_rate_card_approval_function.sql); an action
  // that calls one is gated by it, the way can_action_account_member gates the member actions.
  // decline_received_invitation (20251207111328_add_received_invitations_functions.sql) is the same kind: SECURITY
  // DEFINER, and for both the vendor and the customer branch it raises 'Access denied' unless the caller holds a role on
  // an account whose email is the invited one, or is the invited user (TRZ-314).
  permission:
    /\bhas_permission\b|\bhasPermission\s*\(|\b(?:check|require|assert|verify|ensure)\w*(?:Permission|Access|Member|Membership|Owner|Role|Manager)\w*\s*\(|\bcan(?:Lsp|Update|Add|Manage|Access|Edit|Approve)\w*\s*\(|\btrz_has_any\b|\btrz_may_see\b|\bhas_role_on_account\b|\bis_account_owner\b|\bcan_action_account_member\b|\bsubmit_rate_card_for_approval\b|\bupdate_rate_card_approvers\b|\bdecline_received_invitation\b|\bpermission\s*:\s*\{/,
  // handleWebhookEvent: the billing gateway verifies the provider's signature before it reads the event
  // (packages/billing/gateway/src/server/services/billing-event-handler/billing-event-handler.service.ts).
  secret:
    /process\.env\.[A-Z0-9_]*(?:SECRET|SIGNING|WEBHOOK|DRAIN)[A-Z0-9_]*|\btimingSafeEqual\b|\bverify\w*Signature\w*\s*\(|\bsvix\b|\bconstructEvent\w*\s*\(|\bverifyWebhook\w*\s*\(|\bverifyCaptchaToken\s*\(|\bhandleWebhookEvent\s*\(/,
  token: /\b\w*[Tt]oken\b/,
  wrapped: /\benhance(?:Action|RouteHandler)\s*\(/,
  authOff: /\bauth\s*:\s*false\b/,
  signInCall:
    /\brequireUser\w*\s*\(|\bauth\.getUser\s*\(|\bauth\.getClaims\s*\(|\bgetUser\s*\(|\brequireUserInServerComponent\s*\(/,
  adminClient: /\bgetSupabaseServerAdminClient\s*\(|SUPABASE_SERVICE_ROLE_KEY|SUPABASE_SECRET_KEY/,
  userClient: /\bgetSupabaseServerClient\s*(?:<[^>]*>)?\s*\(/,
  // The caller's own identity, as the session gives it: what a `self` entry acts for (TRZ-314).
  callerId: /\buser\.(?:id|email)\b|\bauth\.uid\s*\(/,
  // The first parameter of the exported function is a database client the caller passes in.
  clientParam:
    /^export\s+(?:const\s+\w+\s*=\s*)?(?:async\s+)?(?:function\s*\w*\s*)?(?:<[^>]*>)?\s*\(\s*(?:client|supabase\w*|adminClient|db|serviceClient)\s*[:,)?]/,
};

/** Which kinds of gate the code of one entry shows. */
export function evidenceFor(entry) {
  // An entry's own name is not evidence: `export async function canAccessX(` is not a call to an access check.
  const t = entry.context.replace(new RegExp(`\\b${entry.name.replace(/\$/g, '\\$')}\\b`), '');
  const wrappedWithAuth = MARKERS.wrapped.test(entry.body) && !MARKERS.authOff.test(entry.body);

  return {
    superAdmin: MARKERS.superAdmin.test(t),
    permission: MARKERS.permission.test(t),
    secret: MARKERS.secret.test(t),
    token: MARKERS.token.test(t),
    signedIn: wrappedWithAuth || MARKERS.signInCall.test(t),
    adminClient: MARKERS.adminClient.test(t),
    userClient: MARKERS.userClient.test(t),
    clientParam: MARKERS.clientParam.test(entry.body),
    // Read from the entry's own body only: a helper reading user.id somewhere does not make the entry act for the caller.
    callerId: MARKERS.callerId.test(entry.body),
  };
}

/** The gate an entry's code supports, strongest first; `gap` when it shows none. */
export function suggestGate(evidence) {
  if (evidence.superAdmin) return 'super-admin';
  if (evidence.secret) return 'secret';
  if (evidence.permission) return 'permission';
  if (evidence.clientParam) return 'internal';
  if ((evidence.signedIn || evidence.userClient) && !evidence.adminClient) return 'sql';
  return 'gap';
}

/** Why a declared gate is not borne out by the code, or null when it is. */
export function contradiction(gate, evidence) {
  switch (gate) {
    case 'super-admin':
      return evidence.superAdmin ? null : 'declared super-admin, but the code shows no super-admin check';
    case 'permission':
      return evidence.permission ? null : 'declared permission, but the code shows no permission check';
    case 'secret':
      return evidence.secret ? null : 'declared secret, but the code reads no secret and verifies no signature';
    case 'token':
      return evidence.token ? null : 'declared token, but the code reads no token';
    case 'self':
      if (!evidence.signedIn) return 'declared self, but the code does not require a signed-in caller';
      return evidence.callerId ? null : "declared self, but its body does not read the caller's identity (user.id, user.email, auth.uid())";
    case 'sql':
      if (evidence.adminClient) return 'declared sql, but the code uses the service-role client, which row security does not govern';
      return evidence.signedIn || evidence.userClient ? null : 'declared sql, but the code uses neither the caller\'s session nor a sign-in check';
    case 'internal':
      return evidence.clientParam ? null : 'declared internal, but its first argument is not a database client';
    case 'public':
    case 'gap':
      return null;
    default:
      return `'${gate}' is not a gate: use one of ${GATES.join(', ')}`;
  }
}

// ── the census ──────────────────────────────────────────────────────────────────────────────────

/** A declaration is a gate name, or { gate, owner?, reason? }. */
export function normalise(declaration) {
  return typeof declaration === 'string' ? { gate: declaration } : { ...declaration };
}

/**
 * Compare what exists with what is declared. Returns { findings, gaps, counts }: findings fail the census, gaps are
 * the listed current failures.
 */
export function runCensus(entries, declarations) {
  const findings = [];
  const gaps = [];
  const counts = Object.fromEntries(GATES.map((g) => [g, 0]));
  const seen = new Set();

  for (const entry of entries) {
    seen.add(entry.key);
    const raw = declarations[entry.key];

    if (raw === undefined) {
      findings.push({ key: entry.key, problem: `${entry.kind} declares no gate`, suggestion: suggestGate(evidenceFor(entry)) });
      continue;
    }

    const d = normalise(raw);
    const evidence = evidenceFor(entry);
    const wrong = contradiction(d.gate, evidence);
    if (wrong) {
      findings.push({ key: entry.key, problem: wrong, suggestion: suggestGate(evidence) });
      continue;
    }

    if (d.gate === 'gap') {
      if (!/^TRZ-\d+$/.test(d.owner ?? '') || !(d.reason ?? '').trim()) {
        findings.push({ key: entry.key, problem: 'a gap needs an owner (TRZ-nnn) and a reason' });
        continue;
      }
      gaps.push({ key: entry.key, owner: d.owner, reason: d.reason });
    }

    if ((d.gate === 'public' || d.gate === 'token' || d.gate === 'self') && (d.reason ?? '').trim().length < 10) {
      const why = d.gate === 'self' ? 'what it does for the caller alone' : 'why it is open';
      findings.push({ key: entry.key, problem: `a ${d.gate} entry needs a reason saying ${why}` });
      continue;
    }

    if (evidence.adminClient && d.gate !== 'gap' && (d.serviceRole ?? '').trim().length < 10) {
      findings.push({
        key: entry.key,
        problem: 'reaches the service-role client: add a serviceRole reason saying why its own session is not enough',
      });
      continue;
    }
    if (!evidence.adminClient && d.serviceRole !== undefined) {
      findings.push({ key: entry.key, problem: 'carries a serviceRole reason but no longer reaches the service-role client: remove it' });
      continue;
    }

    counts[d.gate] += 1;
  }

  for (const key of Object.keys(declarations)) {
    if (key.startsWith('_')) continue;
    if (!seen.has(key)) findings.push({ key, problem: 'declared, but no such route or action exists any more: remove the line' });
  }

  return { findings, gaps, counts };
}

export function loadDeclarations(path = DECLARATIONS_PATH) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

/** @returns {number} the exit code */
export function main(argv = process.argv.slice(2), { repoRoot = REPO_ROOT, declarationsPath = DECLARATIONS_PATH } = {}) {
  const entries = collectEntries(repoRoot);
  const declarations = loadDeclarations(declarationsPath);
  const { findings, gaps, counts } = runCensus(entries, declarations);

  const routes = entries.filter((e) => e.kind === 'route').length;
  console.log(
    `Gate census (TRZ-357): ${entries.length} entries (${routes} route methods, ${entries.length - routes} server actions); ` +
      GATES.map((g) => `${g} ${counts[g]}`).join(', '),
  );

  const byOwner = new Map();
  for (const g of gaps) byOwner.set(g.owner, (byOwner.get(g.owner) ?? 0) + 1);
  if (gaps.length > 0) {
    console.log(`  ${gaps.length} listed gaps: ${[...byOwner].map(([o, n]) => `${o} ${n}`).join(', ')} (see ${relative(repoRoot, declarationsPath)})`);
  }

  // TRZ-314: every call site of the service-role client, not only those a route or action reaches.
  const sitesCode = checkServiceRoleSites({
    repoRoot,
    sitesPath: join(repoRoot, 'apps', 'web', 'scripts', 'service-role-sites.json'),
    declarationsPath,
    entries,
  });

  if (findings.length === 0) {
    console.log('  PASS: every route and action declares a gate the code bears out.');
    return sitesCode;
  }

  for (const f of findings) {
    console.error(`  FAIL ${f.key}: ${f.problem}${f.suggestion ? ` (the code supports: ${f.suggestion})` : ''}`);
  }
  if (argv.includes('--suggest')) {
    const suggestion = Object.fromEntries(
      findings.filter((f) => f.suggestion).map((f) => [f.key, f.suggestion === 'gap' ? { gate: 'gap', owner: 'TRZ-', reason: '' } : f.suggestion]),
    );
    console.error(`\nDeclarations the code supports (check each before copying; a gap needs an owner and a reason):\n${JSON.stringify(suggestion, null, 2)}`);
  }
  console.error(
    `\n  ${findings.length} finding(s). Declare each new route or action in ${relative(repoRoot, declarationsPath)} with the gate it uses; ` +
      'run with --suggest to see what its code supports.',
  );
  return 1;
}

/** True when node was asked to run this file, not when a test imports it (see check-deploy-target.mjs). */
export function isEntryPoint(argvPath, moduleUrl) {
  if (!argvPath) return false;
  try {
    return realpathSync(argvPath) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}

if (isEntryPoint(process.argv[1], import.meta.url)) {
  process.exitCode = main();
}
