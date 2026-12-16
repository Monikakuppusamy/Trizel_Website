/**
 * AT-DECC-020 · every write of `house_records.status`, from either the field command path
 * (server.ts) or the desktop path (routes/ops.ts), must pass through guardLrTransition
 * (packages/domain/src/lrStateMachine.ts) — the single source of legality for the 12-state
 * LR lifecycle (docs/01 §6.1).
 *
 * This is a static census, not a behavioural test: it scans the source for every
 * `... house_records set status = ...` and asserts a guard call (guardLrTransition itself,
 * or server.ts's guardStatus wrapper, which is defined below to call nothing else) sits
 * between the write and the nearest enclosing `case '...'` or `async function` boundary.
 * A future command handler that writes status without going through the guard fails this
 * file, not just a behavioural test that happens to exercise that one command.
 *
 * TRZ-178 extends the census to packages/domain/src, which it did not read. Two finance services
 * there (invoiceService.issue, creditNoteService.issue) wrote the column with a bare UPDATE and no
 * guard, and this file could not see either. The domain layer is held to a stricter rule than the
 * demo API: ONE module, lrStatusWriter.ts, may write the column at all, and inside it the write
 * must sit behind guardLrTransition and act on its verdict. See the second describe below.
 *
 * Pure source scan: no DB, no server, always runs.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILES = ['packages/demo-api/server.ts', 'packages/demo-api/routes/ops.ts'];
const STATUS_WRITE = /house_records\s+set\s+status\s*=/g;
const GUARD_CALL = /guardLrTransition\(|guardStatus\(/;

/** TRZ-178 · the domain package, and the one module in it that may write the column. */
const DOMAIN_SRC = 'packages/domain/src';
const DOMAIN_STATUS_WRITER = 'lrStatusWriter.ts';

function nearestBoundaryBefore(src: string, idx: number): number {
  const caseIdx = src.lastIndexOf("case '", idx);
  const fnIdx = src.lastIndexOf('async function', idx);
  return Math.max(caseIdx, fnIdx, 0);
}

/* ─────────────────────────────────── TRZ-178 · a wider eye for the write ─────────────────────────────────── */

/**
 * The source with block comments and whole-line `//` comments blanked out, same length and same
 * newlines, so an index still names the same line. Prose that quotes the SQL it replaced (as
 * lrStatusWriter.ts's own header does) is not a write. Trailing `//` comments after code are left
 * alone on purpose: telling them from a `//` inside a string needs a real tokenizer, and leaving one
 * in costs a false alarm that fails loudly, where blanking too much would hide a write silently.
 */
function withoutComments(src: string): string {
  const blank = (m: string): string => m.replace(/[^\n]/g, ' ');
  return src.replace(/\/\*[\s\S]*?\*\//g, blank).replace(/^[ \t]*\/\/.*$/gm, blank);
}

/** The SET list that starts at `from`, up to a top-level where / returning / from, a backtick, or a semicolon. */
function setListAt(src: string, from: number): string {
  let depth = 0;
  for (let i = from; i < src.length; i += 1) {
    const c = src[i]!;
    if (c === '`' || c === ';') return src.slice(from, i);
    if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    else if (depth === 0 && /[A-Za-z]/.test(c) && !/\w/.test(src[i - 1] ?? ' ') && /^(?:where|returning|from)\b/i.test(src.slice(i, i + 10))) {
      return src.slice(from, i);
    }
  }
  return src.slice(from);
}

/** Whether a SET list assigns `status`: `status = ...` or `(..., status, ...) = ...`, at the top level of the list. */
function assignsStatus(list: string): boolean {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i += 1) {
    const c = list[i];
    if (c === '(') depth += 1;
    else if (c === ')') depth -= 1;
    else if (c === ',' && depth === 0) {
      parts.push(list.slice(start, i));
      start = i + 1;
    }
  }
  parts.push(list.slice(start));
  return parts.some((p) => /^\s*status\s*=/i.test(p) || /^\s*\([^)]*\bstatus\b[^)]*\)\s*=/i.test(p));
}

/**
 * The index of the `house_records` token of every `update ... house_records set ...` statement whose
 * SET list assigns `status`, wherever in the list the assignment sits. STATUS_WRITE only sees
 * `set status =` as the FIRST column, so `set last_modified = now(), status = 'x'` was invisible to
 * this census; both patterns point at the same token, so the two can be compared.
 *
 * Limits, stated: SQL assembled from variables (`set ${col} = ...`) cannot be read from source, and a
 * write inside a database function is not TypeScript at all. The real defence for either is a
 * database that refuses the move, which this repository does not have yet (requirement 1A-LR-004).
 */
function statusWriteSites(source: string): number[] {
  const src = withoutComments(source);
  const sites: number[] = [];
  for (const m of src.matchAll(/\bupdate\s+(?:public\.)?house_records\s+set\b/gi)) {
    const tableAt = m.index! + m[0].toLowerCase().indexOf('house_records');
    if (assignsStatus(setListAt(src, m.index! + m[0].length))) sites.push(tableAt);
  }
  return sites;
}

const lineOf = (src: string, idx: number): number => src.slice(0, idx).split('\n').length;

function tsFilesUnder(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? tsFilesUnder(join(dir, e.name)) : e.name.endsWith('.ts') ? [join(dir, e.name)] : []);
}

describe('AT-DECC-020 · house_records.status writes are all guarded by guardLrTransition', () => {
  it('every raw `house_records set status=` in the demo-api layer sits behind guardLrTransition (or guardStatus, its wrapper)', () => {
    const unguarded: string[] = [];
    let sawAnyWrite = false;
    for (const f of FILES) {
      const src = readFileSync(join(ROOT, f), 'utf8');
      for (const m of src.matchAll(STATUS_WRITE)) {
        sawAnyWrite = true;
        const boundary = nearestBoundaryBefore(src, m.index!);
        const segment = src.slice(boundary, m.index! + m[0].length);
        if (!GUARD_CALL.test(segment)) {
          const line = src.slice(0, m.index).split('\n').length;
          unguarded.push(`${f}:${line}`);
        }
      }
    }
    // A regex that matched nothing would make this test vacuously green — that is exactly
    // the failure mode this census exists to prevent, so it must prove it actually looked.
    expect(sawAnyWrite).toBe(true);
    expect(unguarded).toEqual([]);
  });

  it('server.ts\'s guardStatus wrapper itself calls guardLrTransition (the wrapper is not a bypass)', () => {
    const src = readFileSync(join(ROOT, 'packages/demo-api/server.ts'), 'utf8');
    const start = src.indexOf('const guardStatus = ');
    expect(start).toBeGreaterThan(-1);
    const body = src.slice(start, start + 500);
    expect(body).toContain('guardLrTransition(');
  });
});

describe('TRZ-178 · the census can see a status write wherever it sits in the statement', () => {
  const count = (sql: string): number => statusWriteSites(sql).length;

  it.each([
    ['status first', "update public.house_records set status = 'x' where id = $1"],
    ['status after another column', "update public.house_records set last_modified = now(), status = 'x' where id = $1"],
    ['status inside a column tuple', "update house_records set (last_modified, status) = (now(), 'x') where id = $1"],
    ['the ops.ts shape, with an interpolated tail', 'update public.house_records set status=$2::public.lr_status, last_modified=now()${extra} where id=$1'],
    ['no where clause, ended by the template literal', "update public.house_records set status = 'x'`"],
  ])('counts one write: %s', (_name, sql) => {
    expect(count(sql)).toBe(1);
  });

  it.each([
    ['another column', 'update public.house_records set chargeable_weight = $2, last_modified = now() where id = $1'],
    ['a column that only starts with status', "update public.house_records set status_note = 'x' where id = $1"],
    ['a sub-select that merely reads a status', 'update public.house_records set remarks = (select status from public.bookings where id = $2) where id = $1'],
    ['another table', "update public.customer_invoices set status = 'issued' where id = $1"],
    ['prose in a block comment that quotes the SQL', "/* it used to run `update public.house_records set status = 'x'` here */"],
    ['a whole-line comment that quotes the SQL', "  // update public.house_records set status = 'x' where id = $1"],
  ])('counts nothing: %s', (_name, sql) => {
    expect(count(sql)).toBe(0);
  });
});

describe('TRZ-178 · no demo-API write hides from the AT-DECC-020 check by putting status later in its SET list', () => {
  it('every statement the wider detector finds in server.ts and routes/ops.ts is one the original pattern also found', () => {
    const hidden: string[] = [];
    let seen = 0;
    for (const f of FILES) {
      const src = readFileSync(join(ROOT, f), 'utf8');
      const original = new Set([...src.matchAll(STATUS_WRITE)].map((m) => m.index!));
      for (const at of statusWriteSites(src)) {
        seen += 1;
        if (!original.has(at)) hidden.push(`${f}:${lineOf(src, at)}`);
      }
    }
    expect(seen, 'the detector must find the demo API writes, or this proves nothing').toBeGreaterThan(0);
    expect(hidden, 'write status as the first column, or extend the AT-DECC-020 check to read the new shape').toEqual([]);
  });
});

describe('TRZ-178 · packages/domain/src writes house_records.status in one place, behind the guard', () => {
  const domainDir = join(ROOT, DOMAIN_SRC);

  it('only lrStatusWriter.ts contains such a write, and it does contain one', () => {
    const files = tsFilesUnder(domainDir);
    expect(files.length, 'domain/src must contain source files, or this census proves nothing').toBeGreaterThan(10);
    const writers: string[] = [];
    for (const f of files) {
      if (statusWriteSites(readFileSync(f, 'utf8')).length > 0) writers.push(relative(domainDir, f));
    }
    expect(
      writers,
      'route the move through transitionLrStatus() in lrStatusWriter.ts instead of writing house_records.status yourself',
    ).toEqual([DOMAIN_STATUS_WRITER]);
  });

  it('inside the writer, every write sits behind guardLrTransition and a refusal throws before it', () => {
    const raw = readFileSync(join(domainDir, DOMAIN_STATUS_WRITER), 'utf8');
    const src = withoutComments(raw);
    const sites = statusWriteSites(raw);
    expect(sites.length).toBeGreaterThan(0);
    for (const at of sites) {
      const where = `${DOMAIN_STATUS_WRITER}:${lineOf(src, at)}`;
      const decl = [...src.slice(0, at).matchAll(/\b(?:async\s+)?function\s+\w+/g)].pop();
      expect(decl, `${where}: the write must be inside a function`).toBeDefined();
      const before = src.slice(decl!.index!, at);
      const guardAt = before.indexOf('guardLrTransition(');
      expect(guardAt, `${where}: no guardLrTransition( call before the write in its function`).toBeGreaterThan(-1);
      expect(
        before.slice(guardAt),
        `${where}: the guard is called but its verdict is not acted on before the write`,
      ).toMatch(/if\s*\(\s*!\s*\w+\.ok\s*\)\s*throw\b/);
    }
  });

  it('both finance services reach the status through the writer, not around it', () => {
    for (const f of ['invoiceService.ts', 'creditNoteService.ts']) {
      const src = readFileSync(join(domainDir, f), 'utf8');
      expect(src, `${f} must import the writer`).toMatch(/from '\.\/lrStatusWriter'/);
      expect(src, `${f} must call it`).toMatch(/\btransitionLrStatus\(/);
    }
  });
});
