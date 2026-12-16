/**
 * TRZ-201 · every UPDATE and DELETE the demo API's handlers issue counts the rows it changed.
 *
 * A restrictive write gate (dom122 to dom126) refuses an UPDATE or a DELETE by hiding the row: the statement changes no
 * row and raises nothing, so a handler that does not look at the result reports work as done that was not (the behavioural
 * half of this is commandWriteRefusal.integration.test.ts; isolation-convention.md section 2.2 rule 7 is the rule).
 *
 * This is a static census, in the style of statusGuardCensus.test.ts: it reads server.ts and every file under routes/, finds
 * each `update <table> set` and `delete from <table>`, and requires its result to go straight into requireOneRow
 * (./changedRows.ts) or changedOne (the local helper of the photo route), or the statement to be listed below with the reason
 * it already counts. A lane added next week that issues a bare UPDATE fails here by file and line, whether or not a
 * behavioural test happens to exercise it.
 *
 * Limits, stated. A statement is read when `update`, or `delete from`, and its table (or an interpolation standing for the
 * table) are written out in the source; a whole statement assembled in a variable cannot be read. A write inside a database
 * function or a domain service is not in these files. The finance and rate-card services (invoiceService, creditNoteService,
 * provisionService, spendAuthService, rateCardService) assert the permission set the gate checks before every UPDATE or
 * DELETE they issue, and packages/domain/tests/writeGates.integration.test.ts compares the sets. The definer functions raise
 * on a refusal, and each reporting projector raises 42501 on an INSERT before it returns (the full refresh's orphan DELETEs
 * run first, are hidden and silent, and roll back with it). The outbox processor behind POST /svc/outbox/run is outside
 * these files too, and it was the last case: its send pass now asks the database which dispatches the session can lock before
 * it calls an adapter, and reads the result of both its outcome UPDATEs (isolation-convention.md section 2.2 rule 7, TRZ-202;
 * packages/domain/tests/outboxSendPass.test.ts pins the statements, outboxSendGate.integration.test.ts and
 * outboxRunRefusal.integration.test.ts here pin the behaviour).
 *
 * Pure source scan: no DB, no server, always runs.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const DEMO = 'packages/demo-api';
const FILES = [`${DEMO}/server.ts`, ...readdirSync(join(ROOT, DEMO, 'routes')).filter((f) => f.endsWith('.ts')).sort().map((f) => `${DEMO}/routes/${f}`)];

/**
 * Statements that count their rows in some other way, with the reason. Keyed by file and table; the number is how many such
 * statements the file holds, so an entry cannot cover a statement added later. Each must still read `returning` and check the
 * row it got back (see the stale-entry test).
 */
const ALREADY_COUNTED: Array<{ file: string; table: string; sites: number; why: string }> = [
  { file: `${DEMO}/routes/plt.ts`, table: 'domestic_rate_weight_brackets', sites: 1, why: '`update ... returning *` and `if (!r.rows[0])` throws P0002 ("That bracket is not on this account.")' },
  { file: `${DEMO}/routes/plt.ts`, table: 'partner_vendors', sites: 1, why: '`update ... returning *` and `if (!r.rows[0])` throws P0002 ("That vendor is not on this account.")' },
];

/** Block comments and whole-line `//` comments blanked, same length and newlines, so an index still names the same line. */
function withoutComments(src: string): string {
  const blank = (m: string): string => m.replace(/[^\n]/g, ' ');
  return src.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/^[ \t]*\/\/.*$/gm, blank);
}

type Site = { table: string; verb: 'update' | 'delete'; line: number; counted: boolean; statement: string; after: string };

// `update [only] [schema.]table [[as] alias] set` and `delete from [only] [schema.]table`: identifiers quoted or not, the schema
// and the table possibly an interpolation (`${t}`), wherever in the statement they sit (a CTE included). The one capturing
// group of each pattern is the table.
const IDENT = String.raw`"?[a-z_][a-z0-9_]*"?`;
const NAME = String.raw`(?:${IDENT}|\$\{[^}]*\})`;
const TABLE = String.raw`(?:${NAME}\.)?(${NAME})`;
const UPDATE_RE = new RegExp(String.raw`\bupdate\s+(?:only\s+)?${TABLE}(?:\s+(?:as\s+)?${IDENT})?\s+set\b`, 'gi');
const DELETE_RE = new RegExp(String.raw`\bdelete\s+from\s+(?:only\s+)?${TABLE}`, 'gi');

/** Every UPDATE or DELETE statement in the source, and whether its result goes straight into a row-count helper. */
function writeSites(source: string): Site[] {
  const src = withoutComments(source);
  const found: Array<{ at: number; verb: 'update' | 'delete'; table: string }> = [];
  for (const m of src.matchAll(UPDATE_RE)) found.push({ at: m.index!, verb: 'update', table: m[1]! });
  for (const m of src.matchAll(DELETE_RE)) found.push({ at: m.index!, verb: 'delete', table: m[1]! });
  found.sort((a, b) => a.at - b.at);
  const sites: Site[] = [];
  for (const f of found) {
    const at = f.at;
    const open = src.lastIndexOf('`', at);          // the template literal that holds the statement
    const close = src.indexOf('`', at);
    const lead = open < 0 ? '' : src.slice(Math.max(0, open - 60), open);
    sites.push({
      table: f.table.replace(/"/g, '').toLowerCase(),
      verb: f.verb,
      line: src.slice(0, at).split('\n').length,
      counted: /\b(?:requireOneRow|changedOne)\(\s*await\s+q\(\s*$/.test(lead),
      statement: close < 0 ? src.slice(at) : src.slice(at, close),
      after: close < 0 ? '' : src.slice(close, close + 400),
    });
  }
  return sites;
}

const allSites = FILES.map((f) => ({ file: f, sites: writeSites(readFileSync(join(ROOT, f), 'utf8')) }));

describe('TRZ-201 · the demo API counts the rows its UPDATE and DELETE statements change', () => {
  it('the scan reads the lane files and finds the handlers\' writes (a scan that found nothing would prove nothing)', () => {
    expect(FILES.length, 'server.ts and the lane files under routes/').toBeGreaterThan(10);
    const total = allSites.reduce((n, f) => n + f.sites.length, 0);
    expect(total).toBeGreaterThanOrEqual(16);
    const where = (f: string) => allSites.find((x) => x.file === f)!.sites;
    expect(where(`${DEMO}/server.ts`).filter((s) => s.table === 'house_records').length, 'the field command handlers').toBe(6);
    expect(where(`${DEMO}/routes/ops.ts`).length, 'the ops command handlers').toBe(6);
  });

  it('every UPDATE and DELETE passes its result to requireOneRow (or the photo route\'s changedOne), or is listed with the reason it already counts', () => {
    const bare: string[] = [];
    for (const { file, sites } of allSites) {
      for (const s of sites) {
        const listed = ALREADY_COUNTED.some((e) => e.file === file && e.table === s.table);
        if (!s.counted && !listed) bare.push(`${file}:${s.line} ${s.verb} ${s.table}`);
      }
    }
    expect(bare, 'wrap the statement in requireOneRow(await q(...), table, what) so a write the gate hides refuses the command').toEqual([]);
  });

  it('every listed exception is still needed and still counts: its statements are bare of the helper, return the row, and the row is checked', () => {
    for (const e of ALREADY_COUNTED) {
      const mine = allSites.find((x) => x.file === e.file)!.sites.filter((s) => s.table === e.table);
      expect(mine.length, `${e.file}: ${e.sites} statement(s) on ${e.table}, or the entry is stale`).toBe(e.sites);
      for (const s of mine) {
        expect(s.counted, `${e.file}:${s.line} now uses the helper: delete the entry for ${e.table}`).toBe(false);
        expect(s.statement, `${e.file}:${s.line} must still return the row it changed`).toMatch(/\breturning\b/i);
        expect(s.after, `${e.file}:${s.line} must still refuse when no row came back`).toMatch(/if\s*\(\s*!\s*\w+\.rows\[0\]\s*\)\s*\{[^}]*\bthrow\b/);
      }
    }
  });
});

describe('TRZ-201 · the census can tell a counted write from a bare one', () => {
  const sites = (code: string) => writeSites(code);

  it.each([
    ['a bare UPDATE', 'await q(`update public.house_records set status=$2 where id=$1`, [id, to]);'],
    ['a bare UPDATE on the next line', 'await q(\n  `update house_records set last_modified = now() where id = $1`, [id]);'],
    ['a bare DELETE', 'await q(`delete from public.photo_upload_staging where operation_id=$1`, [op]);'],
    ['an UPDATE kept in a variable and never checked', 'const r = await q(`update public.bookings set status=\'x\' where id=$1`, [id]);'],
    ['an UPDATE after something that merely mentions the helper', 'requireOneRow(1); await q(`update public.bookings set status=\'x\' where id=$1`, [id]);'],
    ['a table alias', 'await q(`update public.house_records hr set status=$2 where hr.id=$1`, [id, to]);'],
    ['an alias with AS', 'await q(`update public.bookings as b set status=\'x\' where b.id=$1`, [id]);'],
    ['UPDATE ONLY', 'await q(`update only public.bookings set status=\'x\' where id=$1`, [id]);'],
    ['quoted identifiers', 'await q(`update "public"."bookings" set status=\'x\' where id=$1`, [id]);'],
    ['an UPDATE inside a CTE', 'await q(`with x as (select 1) update public.bookings b set status=\'x\' where b.id=$1`, [id]);'],
    ['DELETE FROM ONLY', 'await q(`delete from only public.photo_upload_staging where operation_id=$1`, [op]);'],
    ['a DELETE with an alias', 'await q(`delete from public.photo_upload_staging s where s.operation_id=$1`, [op]);'],
    ['a DELETE with quoted identifiers', 'await q(`delete from "public"."photo_upload_staging" where operation_id=$1`, [op]);'],
    ['a quoted alias', 'await q(`update public.outbox as "o" set processed_at = now() where "o".event_id = $1`, [id]);'],
    ['a quoted alias without AS', 'await q(`update public.outbox "o" set processed_at = now() where "o".event_id = $1`, [id]);'],
    ['an interpolated table name', 'await q(`update public.${table} set status = $2 where id = $1`, [id, to]);'],
    ['an interpolated schema and table', 'await q(`delete from ${schema}.${table} where id = $1`, [id]);'],
  ])('finds one uncounted write: %s', (_name, code) => {
    const found = sites(code);
    expect(found).toHaveLength(1);
    expect(found[0]!.counted).toBe(false);
  });

  it.each([
    ['an UPDATE ONLY', 'update only public.bookings set status = 1', 'bookings'],
    ['a quoted schema and table', 'update "public"."bookings" set status = 1', 'bookings'],
    ['an alias', 'update public.house_records hr set status = 1', 'house_records'],
    ['a DELETE FROM ONLY (the table, not the word ONLY)', 'delete from only public.photo_upload_staging where true', 'photo_upload_staging'],
    ['a quoted alias', 'update public.outbox as "o" set processed_at = now()', 'outbox'],
    ['an interpolated table', 'update public.${table} set a = 1', '${table}'],
  ])('names the table, not the keyword or the alias: %s', (_name, code, table) => {
    expect(sites(code).map((s) => s.table)).toEqual([table]);
  });

  it.each([
    ['requireOneRow', 'requireOneRow(await q(`update public.house_records set status=$2 where id=$1`, [id, to]), \'house_records\', \'status update\');'],
    ['requireOneRow, statement on the next line', 'requireOneRow(await q(\n   `update public.house_records set status=$2 where id=$1`,\n   [id, to]), \'house_records\', \'x\');'],
    ['requireOneRow, with an alias in the statement', 'requireOneRow(await q(`update public.bookings b set status=\'x\' where b.id=$1`, [id]), \'bookings\', \'x\');'],
    ['changedOne (the photo route\'s local helper)', 'changedOne(await q(`delete from public.photo_upload_staging where operation_id=$1`, [op]), \'delete\');'],
  ])('finds one counted write: %s', (_name, code) => {
    const found = sites(code);
    expect(found).toHaveLength(1);
    expect(found[0]!.counted).toBe(true);
  });

  it.each([
    ['prose in a block comment that quotes the SQL', '/* it used to run `update public.house_records set status = \'x\'` here */'],
    ['a whole-line comment that quotes the SQL', '  // update public.house_records set status = \'x\' where id = $1'],
    ['a message that merely starts with the word', "json(res, 426, { message: 'Update the app to continue.' });"],
    ['a hash being updated', "createHash('sha256').update(s).digest('hex');"],
    ['an upsert, which is an INSERT', 'await q(`insert into public.t (a) values ($1) on conflict (a) do update set b = excluded.b`, [a]);'],
  ])('finds nothing in: %s', (_name, code) => {
    expect(sites(code)).toHaveLength(0);
  });
});
