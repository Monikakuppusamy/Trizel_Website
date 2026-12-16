/**
 * TRZ-199 · dom128 · the table-level SELECT on public.ai_provider_api_keys stays revoked, as a source census.
 *
 * WHY A SOURCE CHECK. dom106 gives `authenticated` SELECT on seven NAMED columns of this table so a signed-in member
 * can see that a provider key exists and never reads encrypted_api_key. A column grant cannot narrow a TABLE-level
 * grant, so the narrowing holds only where `authenticated` holds no table-level SELECT, and dom128 is the one
 * statement that makes sure of it: `revoke select on table public.ai_provider_api_keys from authenticated;`.
 *
 * The clean room cannot see that statement go. It reaches the same final state with or without it, because its
 * database holds no table-level grant to revoke: migrations/tests/ai_provider_keys_column_grants.test.sql passes
 * either way (its own header says so), and the only run that fails without dom128 is step 4b of
 * scripts/apply-reverse-rehearsal.sh, which needs a host with pgsodium (the Engine). So deleting the revoke, or
 * breaking it, left every clean-room step green. This file is the check that does not need the Engine, the same
 * way writeGates.integration.test.ts scanTruncateRevokes is for dom129: the migrations are text, so read them.
 *
 * WHAT IT ASKS, over the domestic migrations in filename order (the apply order, step 3 of the clean room asserts
 * the domestic block is contiguous and last): of every plain statement that grants or revokes a TABLE-level SELECT
 * on this table for `authenticated`, is the LAST one a revoke, and is there one at all? Order is part of the
 * question, because a later `grant select on table ... to authenticated` puts the exposure straight back and a
 * census that only asked "does a revoke exist anywhere" would stay green over it.
 *
 * WHAT COUNTS, and why it is strict. Only a statement a reader can grep and the database runs at the top level of
 * a migration: comments, string literals and dollar-quoted bodies (a DO block, a function body) are blanked
 * first. A revoke written in prose, inside a conditional, or inside a function nothing calls is not a revoke this
 * migration performs. A COLUMN-level revoke does not count either, and that one matters most: it looks like the
 * fix and removes nothing from a table-level grant. `revoke all` counts, since it clears SELECT too. REVOKE GRANT
 * OPTION FOR does not: it takes away the right to pass the privilege on and leaves the privilege.
 *
 * WHAT IT CANNOT SEE, so that a green is not read as more than it says. The blanking that keeps a prose revoke from
 * counting also hides a GRANT made by dynamic SQL, inside a DO block or a function body, or made to a role that
 * `authenticated` is a member of (whether such a grant is usable depends on the membership). A table named without
 * a schema is read as schema public, so a `set search_path` that points elsewhere is not followed. It does not follow
 * standard_conforming_strings either, however a migration changes it; it turns RED instead on the only input where the
 * setting could change what it reads, a plain literal with a backslash before a quote. The missing-revoke case,
 * which nothing else in the clean room can see, is what this file is for. The grant-back case is also caught by
 * GR-01 of ai_provider_keys_column_grants.test.sql, which asserts the clean room's END STATE holds no table-level
 * SELECT for `authenticated` on any path has_table_privilege counts (a direct grant, PUBLIC, dynamic SQL); this
 * census adds the order of plain statements and names the offender.
 *
 * The reader is shown to refuse before its silence is trusted: CASES below are synthetic migration sets, one per
 * way the revoke can go missing or be broken, and each must fail by name, with the real shape passing.
 * No database, no network. It is found by step 5b of the clean room (pure unit suites are discovered by
 * difference), so nothing has to be listed anywhere for it to run.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MIGRATIONS = join(ROOT, '..', 'apps', 'web', 'supabase', 'migrations');
const TABLE = 'ai_provider_api_keys';
/** What PostgreSQL's lexer takes as part of an identifier or a dollar-quote tag: a letter, digit or underscore, or ANY code point from U+0080 up. */
const IDENT_CHAR = /[A-Za-z0-9_\u{80}-\u{10FFFF}]/u;
const DOLLAR_TAG = /^\$(?:[A-Za-z_\u{80}-\u{10FFFF}][A-Za-z0-9_\u{80}-\u{10FFFF}]*)?\$/u;
const ROLE = 'authenticated';

interface Source { name: string; sql: string }
interface Effect { file: string; verdict: 'granted' | 'revoked' | 'unreadable'; statement: string }

/**
 * The statements a migration runs at its top level, one string each, with comments, string literals and
 * dollar-quoted bodies blanked (newlines kept) so nothing inside them can be read as a statement or split one.
 * Double-quoted identifiers are kept as written: `"public"."ai_provider_api_keys"` has to stay readable.
 *
 * `info.ambiguous` is set when a plain '...' literal holds a backslash before a quote. That is the one place where the two readings of a
 * string (standard_conforming_strings on: the backslash is an ordinary character and the quote ends the literal; off: the quote is
 * escaped and the literal goes on) disagree about where a statement is. A migration can switch the setting by SET, set_config(), an
 * UPDATE of pg_settings or dynamic SQL, and text cannot tell those apart reliably, so the setting is not chased: the file is marked
 * unreadable at the only place the setting could matter.
 */
function topLevelStatements(source: string, info?: { ambiguous: boolean }): string[] {
  const out: string[] = [];
  const blank = (s: string) => s.replace(/[^\n]/g, ' ');
  const n = source.length;
  let cur = '';
  let i = 0;
  while (i < n) {
    const ch = source[i]!;
    if (source.startsWith('--', i)) {
      const nl = source.indexOf('\n', i);
      const end = nl < 0 ? n : nl;
      cur += blank(source.slice(i, end));
      i = end;
    } else if (source.startsWith('/*', i)) {
      let depth = 1;
      let j = i + 2;
      while (j < n && depth > 0) {
        if (source.startsWith('/*', j)) { depth++; j += 2; }
        else if (source.startsWith('*/', j)) { depth--; j += 2; }
        else j++;
      }
      cur += blank(source.slice(i, j));
      i = j;
    } else if (ch === "'") {
      // E'...' is the one literal in which a backslash escapes the next character, so `E'it\'s; revoke ...'` is ONE literal.
      const escapes = i > 0 && /[eE]/.test(source[i - 1]!) && (i < 2 || !(IDENT_CHAR.test(source[i - 2]!) || source[i - 2] === '$'));
      let j = i + 1;
      while (j < n) {
        if (escapes && source[j] === '\\') { j += 2; continue; }
        if (source[j] === "'") {
          if (source[j + 1] === "'") { j += 2; continue; }
          break;
        }
        j++;
      }
      if (!escapes && info && source.slice(i + 1, j + 1).includes("\\'")) info.ambiguous = true;
      cur += `'${blank(source.slice(i + 1, j))}'`;
      i = j + 1;
    } else if (ch === '"') {
      let j = i + 1;
      while (j < n && source[j] !== '"') j++;
      cur += source.slice(i, j + 1);
      i = j + 1;
    } else if (ch === '$' && !(i > 0 && (IDENT_CHAR.test(source[i - 1]!) || source[i - 1] === '$')) && DOLLAR_TAG.test(source.slice(i, i + 64))) {
      // A `$tag$` straight after an identifier character is part of that identifier (`trz_probe$a$` is a name), and a tag may
      // hold any non-ASCII character: reading either wrongly would blank a statement that runs, or read one that never does.
      const tag = DOLLAR_TAG.exec(source.slice(i, i + 64))![0];
      const close = source.indexOf(tag, i + tag.length);
      const stop = close < 0 ? n : close + tag.length;
      cur += blank(source.slice(i, stop));
      i = stop;
    } else if (ch === ';') {
      out.push(cur);
      cur = '';
      i++;
    } else {
      cur += ch;
      i++;
    }
  }
  out.push(cur);
  return out.map((s) => s.replace(/\s+/g, ' ').trim()).filter((s) => s.length > 0);
}

/** Split on commas that are not inside parentheses: a column list has commas of its own. */
function splitTop(s: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const c of s) {
    if (c === '(') depth++;
    if (c === ')') depth--;
    if (c === ',' && depth === 0) { out.push(cur.trim()); cur = ''; } else cur += c;
  }
  out.push(cur.trim());
  return out.filter((p) => p.length > 0);
}

/** A TABLE-level SELECT: the word `select`, or `all`, with no column list. `select (id, account_id)` is column-level and does not match. */
function tableLevelSelect(privileges: string): boolean {
  return splitTop(privileges).some((p) => p === 'select' || p === 'all' || p === 'all privileges');
}

/** Does the object list name this table, or every table in schema public? Functions, sequences, schemas and the rest are not tables. */
function namesTable(objects: string): boolean {
  const everyTable = /^all tables in schema (.+)$/.exec(objects);
  if (everyTable) return splitTop(everyTable[1]!).some((s) => s.replace(/^"|"$/g, '') === 'public');
  if (/^(?:sequence|function|procedure|routine|schema|type|domain|database|tablespace|language|large object|foreign) /.test(objects)) return false;
  return splitTop(objects.replace(/^table /, ''))
    .map((o) => o.replace(/^"?public"?\./, '').replace(/^"|"$/g, ''))
    .includes(TABLE);
}

function roleList(roles: string): string[] {
  return splitTop(roles).map((r) => r.replace(/^group /, '').replace(/^"|"$/g, ''));
}

/**
 * The statement without the clauses that follow its role list: `cascade` / `restrict` (REVOKE), `with grant option` (GRANT) and
 * `granted by <role>` (either), in whatever order they come. None of them changes WHICH privilege moves, and leaving them on made
 * the last role read `authenticated granted by postgres`, which is a role nobody has.
 */
function withoutTail(s: string): string {
  let prev: string;
  do {
    prev = s;
    s = s.replace(/ (?:cascade|restrict)$/, '').replace(/ granted by (?:"[^"]*"|[^ ]+)$/, '').replace(/ with grant option$/, '');
  } while (s !== prev);
  return s;
}

/** What one statement does to `authenticated`'s table-level SELECT on this table, or null when it does nothing to it. */
function effectOf(statement: string): 'granted' | 'revoked' | null {
  const s = withoutTail(statement.toLowerCase());
  // REVOKE GRANT OPTION FOR removes the right to pass the privilege on and leaves the privilege itself, so it is not a revoke.
  // (Checked on PostgreSQL 15 on 18 Oct 2026, on a scratch table granted SELECT WITH GRANT OPTION: after the statement
  // has_table_privilege(.., 'SELECT') stayed true and only the 'SELECT WITH GRANT OPTION' test went false.)
  if (/^revoke grant option for /.test(s)) return null;
  const revoke = /^revoke (.+?) on (.+?) from (.+)$/.exec(s);
  if (revoke) {
    // From PUBLIC does not clear a grant made to authenticated directly, so only a revoke that names the role counts.
    return tableLevelSelect(revoke[1]!) && namesTable(revoke[2]!) && roleList(revoke[3]!).includes(ROLE) ? 'revoked' : null;
  }
  const grant = /^grant (.+?) on (.+?) to (.+)$/.exec(s);
  if (grant) {
    // A grant to PUBLIC reaches authenticated as well.
    return tableLevelSelect(grant[1]!) && namesTable(grant[2]!) && roleList(grant[3]!).some((r) => r === ROLE || r === 'public') ? 'granted' : null;
  }
  return null;
}

/** Every statement across the sources, in filename order, that grants or revokes the table-level SELECT, with what it did. */
function census(sources: Source[]): Effect[] {
  const out: Effect[] = [];
  for (const src of [...sources].sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    // A file the reader cannot tokenize with certainty is one it cannot read, and the answer to that is red, not a guess.
    const info = { ambiguous: false };
    const statements = topLevelStatements(src.sql, info);
    if (info.ambiguous) { out.push({ file: src.name, verdict: 'unreadable', statement: 'a plain string literal holds a backslash before a quote' }); continue; }
    for (const st of statements) {
      const verdict = effectOf(st);
      if (verdict) out.push({ file: src.name, verdict, statement: st });
    }
  }
  return out;
}

/** The census's answer: a revoke is on record AND nothing grants the privilege back after the last one. */
function verdict(effects: Effect[]): { ok: boolean; why: string } {
  const unreadable = effects.find((e) => e.verdict === 'unreadable');
  if (unreadable) {
    return { ok: false, why: `${unreadable.file} is unreadable to this census (${unreadable.statement}): whether that quote ends the literal depends on standard_conforming_strings, which this reader does not follow, so it cannot say what the file does. Write the literal as E'...' with the backslash doubled, or without the backslash` };
  }
  const last = effects[effects.length - 1];
  if (!effects.some((e) => e.verdict === 'revoked')) {
    return { ok: false, why: 'no domestic migration revokes table-level SELECT on public.ai_provider_api_keys from authenticated' };
  }
  if (last && last.verdict === 'granted') {
    return { ok: false, why: `${last.file} grants it back after the revoke: ${last.statement}` };
  }
  return { ok: true, why: 'revoked, and not granted back' };
}

function domesticMigrations(): Source[] {
  return readdirSync(MIGRATIONS)
    .filter((n) => /_dom\d{3}_.*\.sql$/.test(n))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(MIGRATIONS, name), 'utf8') }));
}

/* ───────────────────────────── the reader can refuse ───────────────────────────── */

const REVOKE = 'revoke select on table public.ai_provider_api_keys from authenticated;';
const COLUMNS = 'grant select (id, account_id, provider, is_active, created_at, updated_at, created_by) on table public.ai_provider_api_keys to authenticated;';
const dom106 = (sql = COLUMNS): Source => ({ name: '20260823194001_dom106_ai_token_tables_rls.sql', sql });
const dom128 = (sql: string): Source => ({ name: '20260823200020_dom128_ai_provider_keys_column_only.sql', sql: `${sql}\n${COLUMNS}` });
const later = (sql: string): Source => ({ name: '20260823200030_dom140_a_later_migration.sql', sql });

const CASES: ReadonlyArray<{ name: string; sources: Source[]; ok: boolean; why: RegExp }> = [
  { name: 'the real shape: the revoke, then the seven columns again', sources: [dom106(), dom128(REVOKE)], ok: true, why: /revoked, and not granted back/ },

  // ways the revoke goes missing
  { name: 'the revoke is deleted', sources: [dom106(), dom128('')], ok: false, why: /no domestic migration revokes/ },
  { name: 'the revoke is commented out with --', sources: [dom106(), dom128(`-- ${REVOKE}`)], ok: false, why: /no domestic migration revokes/ },
  { name: 'the revoke is commented out with /* */', sources: [dom106(), dom128(`/* ${REVOKE} */`)], ok: false, why: /no domestic migration revokes/ },
  { name: 'the revoke is only prose inside a string literal', sources: [dom106(), dom128(`comment on table public.ai_provider_api_keys is '${REVOKE}';`)], ok: false, why: /no domestic migration revokes/ },
  { name: 'the revoke is inside a DO block, where nothing says it runs', sources: [dom106(), dom128(`do $$ begin if false then ${REVOKE} end if; end $$;`)], ok: false, why: /no domestic migration revokes/ },
  { name: 'the revoke is inside a function body that nothing calls', sources: [dom106(), dom128(`create function public.f() returns void language plpgsql as $body$ begin ${REVOKE} end $body$;`)], ok: false, why: /no domestic migration revokes/ },

  // ways it is broken
  { name: 'it names another table', sources: [dom106(), dom128('revoke select on table public.ai_token_usage from authenticated;')], ok: false, why: /no domestic migration revokes/ },
  { name: 'it names a table that merely starts with the name', sources: [dom106(), dom128('revoke select on table public.ai_provider_api_keys_old from authenticated;')], ok: false, why: /no domestic migration revokes/ },
  { name: 'it names another role', sources: [dom106(), dom128('revoke select on table public.ai_provider_api_keys from anon;')], ok: false, why: /no domestic migration revokes/ },
  { name: 'it revokes from PUBLIC, which does not clear a grant made to authenticated', sources: [dom106(), dom128('revoke select on table public.ai_provider_api_keys from public;')], ok: false, why: /no domestic migration revokes/ },
  { name: 'it revokes another privilege', sources: [dom106(), dom128('revoke insert on table public.ai_provider_api_keys from authenticated;')], ok: false, why: /no domestic migration revokes/ },
  { name: 'it revokes only the ciphertext column, which removes nothing from a table-level grant', sources: [dom106(), dom128('revoke select (encrypted_api_key) on table public.ai_provider_api_keys from authenticated;')], ok: false, why: /no domestic migration revokes/ },
  { name: 'it is a revoke on a function of that name', sources: [dom106(), dom128('revoke select on function public.ai_provider_api_keys() from authenticated;')], ok: false, why: /no domestic migration revokes/ },
  { name: 'the revoke is prose inside an E-string whose escaped quote would end an ordinary literal early', sources: [dom106(), dom128("comment on table public.ai_provider_api_keys is E'it\\'s; " + REVOKE + " --';")], ok: false, why: /no domestic migration revokes/ },
  { name: 'the revoke sits in a DO block whose dollar-quote tag is a non-letter non-ASCII character', sources: [dom106(), dom128("do $\u00b7$ begin if false then perform 1; " + REVOKE + " end if; end $\u00b7$;")], ok: false, why: /no domestic migration revokes/ },
  { name: 'the setting is changed through pg_settings without ever naming it, so the census is red', sources: [dom106(), dom128("update pg_settings set setting = 'off' where name like 'standard_conforming%';\ncomment on table public.ai_provider_api_keys is 'it\\'s; " + REVOKE + " --';")], ok: false, why: /unreadable to this census/ },
  { name: 'the setting name is built by concatenation, so the census is red', sources: [dom106(), dom128("select set_config('standard_conforming_' || 'strings', 'off', false);\ncomment on table public.ai_provider_api_keys is 'it\\'s; " + REVOKE + " --';")], ok: false, why: /unreadable to this census/ },
  { name: 'a plain literal that ends in a backslash is ambiguous, so the census is red', sources: [dom106(), dom128("comment on table public.ai_provider_api_keys is 'C:\\';\n" + REVOKE)], ok: false, why: /unreadable to this census/ },
  { name: 'the quote setting is changed by set_config() in a SELECT, so the census is red', sources: [dom106(), dom128("select set_config('standard_conforming_strings', 'off', false);\ncomment on table public.ai_provider_api_keys is 'it\\'s; " + REVOKE + " --';")], ok: false, why: /unreadable to this census/ },
  { name: 'the quote setting is changed inside a DO block and a later literal can be read two ways, so the census is red', sources: [dom106(), dom128("do $$ begin perform set_config('standard_conforming_strings', 'off', false); end $$;\ncomment on table public.ai_provider_api_keys is 'it\\'s; " + REVOKE + " --';")], ok: false, why: /unreadable to this census/ },
  { name: 'the revoke sits in a DO block whose dollar-quote tag has a non-ASCII letter', sources: [dom106(), dom128("do $é$ begin if false then perform 1; " + REVOKE + " end if; end $é$;")], ok: false, why: /no domestic migration revokes/ },
  { name: 'a migration that sets standard_conforming_strings cannot be read, so the census is red', sources: [dom106(), dom128("set standard_conforming_strings = off;\ncomment on table public.ai_provider_api_keys is 'it\\'s; " + REVOKE + " --';\nset standard_conforming_strings = on;")], ok: false, why: /unreadable to this census/ },
  { name: 'it is a GRANT, not a REVOKE', sources: [dom106(), dom128('grant select on table public.ai_provider_api_keys to authenticated;')], ok: false, why: /no domestic migration revokes/ },
  { name: 'it is REVOKE GRANT OPTION FOR, which leaves the privilege itself in place', sources: [dom106(), dom128('revoke grant option for select on table public.ai_provider_api_keys from authenticated;')], ok: false, why: /no domestic migration revokes/ },

  // ways the exposure comes back after it
  { name: 'a later migration grants table-level SELECT back', sources: [dom106(), dom128(REVOKE), later('grant select on table public.ai_provider_api_keys to authenticated;')], ok: false, why: /dom140.*grants it back/ },
  { name: 'a later migration grants ALL back', sources: [dom106(), dom128(REVOKE), later('grant all on table public.ai_provider_api_keys to authenticated, service_role;')], ok: false, why: /dom140.*grants it back/ },
  { name: 'a later migration grants it to PUBLIC', sources: [dom106(), dom128(REVOKE), later('grant select on table public.ai_provider_api_keys to public;')], ok: false, why: /dom140.*grants it back/ },
  { name: 'a later migration grants SELECT on every table in schema public', sources: [dom106(), dom128(REVOKE), later('grant select on all tables in schema public to authenticated;')], ok: false, why: /dom140.*grants it back/ },
  { name: 'a later grant between two tables whose names hold a non-ASCII character before $a$ is still a grant', sources: [dom106(), dom128(REVOKE), later('create table public.trz_probe\u00b7$a$ (id int); grant select on table public.ai_provider_api_keys to authenticated; create table public.trz_probe2\u00b7$a$ (id int);')], ok: false, why: /dom140.*grants it back/ },
  { name: 'a later grant hidden between two tables whose names contain $a$ is still a grant', sources: [dom106(), dom128(REVOKE), later('create table public.trz_probe$a$ (id int); grant select on table public.ai_provider_api_keys to authenticated; create table public.trz_probe2$a$ (id int);')], ok: false, why: /dom140.*grants it back/ },
  { name: 'a later migration grants SELECT on every table in several schemas, public among them', sources: [dom106(), dom128(REVOKE), later('grant select on all tables in schema extensions, public to authenticated;')], ok: false, why: /dom140.*grants it back/ },
  { name: 'a later migration grants it WITH GRANT OPTION', sources: [dom106(), dom128(REVOKE), later('grant select on table public.ai_provider_api_keys to authenticated with grant option;')], ok: false, why: /dom140.*grants it back/ },
  { name: 'a later migration grants it and names the grantor (GRANTED BY)', sources: [dom106(), dom128(REVOKE), later('grant select on table public.ai_provider_api_keys to authenticated granted by postgres;')], ok: false, why: /dom140.*grants it back/ },

  // what must NOT trip it, or it would fail on the real thing
  { name: 'a later COLUMN-level grant is not a table-level one', sources: [dom106(), dom128(REVOKE), later(COLUMNS)], ok: true, why: /revoked, and not granted back/ },
  { name: 'a later grant to another role is irrelevant', sources: [dom106(), dom128(REVOKE), later('grant select on table public.ai_provider_api_keys to service_role;')], ok: true, why: /revoked, and not granted back/ },
  { name: 'a later grant on another table is irrelevant', sources: [dom106(), dom128(REVOKE), later('grant select on table public.ai_token_usage to authenticated;')], ok: true, why: /revoked, and not granted back/ },
  { name: 'a grant BEFORE the revoke is what the revoke is for', sources: [dom106('grant select on table public.ai_provider_api_keys to authenticated;'), dom128(REVOKE)], ok: true, why: /revoked, and not granted back/ },
  { name: 'REVOKE ALL PRIVILEGES clears SELECT too', sources: [dom106(), dom128('REVOKE ALL PRIVILEGES ON TABLE public.ai_provider_api_keys FROM authenticated CASCADE;')], ok: true, why: /revoked, and not granted back/ },
  { name: 'a quoted, schema-qualified name in capitals still counts', sources: [dom106(), dom128('REVOKE SELECT ON TABLE "public"."ai_provider_api_keys" FROM "authenticated";')], ok: true, why: /revoked, and not granted back/ },
  { name: 'a real revoke after an E-string comment that contains an escaped quote still counts', sources: [dom106(), dom128("comment on table public.ai_provider_api_keys is E'don\\'t touch';\n" + REVOKE)], ok: true, why: /revoked, and not granted back/ },
  { name: 'changing the quote setting is harmless where no literal holds a backslash before a quote', sources: [dom106(), dom128("do $$ begin perform set_config('standard_conforming_strings', 'off', false); end $$;\n" + REVOKE)], ok: true, why: /revoked, and not granted back/ },
  { name: 'reading standard_conforming_strings with SHOW is not changing it', sources: [dom106(), dom128("show standard_conforming_strings;\n" + REVOKE)], ok: true, why: /revoked, and not granted back/ },
  { name: 'a revoke that names the grantor (GRANTED BY) still counts', sources: [dom106(), dom128('revoke select on table public.ai_provider_api_keys from authenticated granted by postgres cascade;')], ok: true, why: /revoked, and not granted back/ },
  { name: 'a later grant on every table in another schema is irrelevant', sources: [dom106(), dom128(REVOKE), later('grant select on all tables in schema extensions to authenticated;')], ok: true, why: /revoked, and not granted back/ },
  { name: 'it may sit in any domestic migration, not only the one named dom128', sources: [dom106(`${REVOKE}\n${COLUMNS}`), { name: '20260823200020_dom128_ai_provider_keys_column_only.sql', sql: COLUMNS }], ok: true, why: /revoked, and not granted back/ },
  { name: 'file order decides, not the order the files are handed over', sources: [dom128(REVOKE), later('grant select on table public.ai_provider_api_keys to authenticated;'), dom106()], ok: false, why: /dom140.*grants it back/ },
];

describe('TRZ-199 · dom128 · authenticated holds no table-level SELECT on public.ai_provider_api_keys', () => {
  it.each(CASES)('the census can tell: $name', ({ sources, ok, why }) => {
    const got = verdict(census(sources));
    expect(got.ok, got.why).toBe(ok);
    expect(got.why).toMatch(why);
  });

  it('the real migrations: a table-level revoke is on record in a domestic migration and nothing grants it back', () => {
    const sources = domesticMigrations();
    expect(sources.length, 'the scan found the domestic migrations rather than silently matching nothing').toBeGreaterThan(90);
    expect(sources.some((s) => /_dom128_ai_provider_keys_column_only\.sql$/.test(s.name)), 'dom128 is among them').toBe(true);

    const effects = census(sources);
    const got = verdict(effects);
    expect(got.ok,
      `${got.why}. dom106 grants authenticated SELECT on seven named columns of public.ai_provider_api_keys so a member never reads encrypted_api_key, `
      + 'and a column grant cannot narrow a table-level grant: dom128 revokes it (TRZ-199). The clean room cannot show this, because it holds no table-level grant to revoke; '
      + 'step 4b of scripts/apply-reverse-rehearsal.sh can, on a host with pgsodium, and this census can everywhere. '
      + `Statements found, in apply order: ${JSON.stringify(effects.map((e) => `${e.file}: ${e.statement}`))}`).toBe(true);
  });
});
