/**
 * TRZ-297 · every demo-API read of a domain_events PAYLOAD goes through eventsForResponse (routes/ops.ts).
 *
 * Events stored before the processor stopped copying addresses carried recipients[].recipient (dom189 removed it from the stored rows), and
 * domain_events is readable by every seat of the tenant, so the API still drops the address from every event payload it returns, in ONE helper. A route added next week that selects the
 * payload and returns it raw would hand a driver those addresses, and no behavioural test would notice until someone wrote one for that route.
 *
 * This is a static census in the style of commandWriteCountCensus.test.ts: it reads server.ts and every file under routes/, finds each string
 * literal that reads `domain_events` and whose SELECT list holds `payload` (or `*`, or `alias.*`), and requires the statement that holds it to
 * be wrapped in eventsForResponse(...). The function `payloadReadersNotWrapped` is run on planted sources first, so the detector is shown able
 * to fail. Limits, stated: only a statement written out in the source is read (a query assembled in a variable, or a database function that
 * returns payload, is not); and it checks that the helper is applied, not what the helper removes (opsDesktop and pltNegativePaths measure that).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const FILES = ['packages/demo-api/server.ts',
  ...readdirSync(join(ROOT, 'packages/demo-api/routes')).filter((f) => f.endsWith('.ts')).map((f) => `packages/demo-api/routes/${f}`)];

type Literal = { text: string; start: number; end: number };

/** Every string literal ('...', "...", `...`) outside comments, with its offsets. A ${...} inside a template is skipped by brace depth. */
function stringLiterals(src: string): Literal[] {
  const out: Literal[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!, n = src[i + 1];
    if (c === '/' && n === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
    if (c === '/' && n === '*') { const e = src.indexOf('*/', i + 2); i = e < 0 ? src.length : e + 2; continue; }
    if (c === "'" || c === '"' || c === '`') {
      const start = i; i++;
      while (i < src.length && src[i] !== c) {
        if (src[i] === '\\') { i += 2; continue; }
        if (c === '`' && src[i] === '$' && src[i + 1] === '{') {
          let depth = 1; i += 2;
          while (i < src.length && depth > 0) { if (src[i] === '{') depth++; else if (src[i] === '}') depth--; i++; }
          continue;
        }
        i++;
      }
      out.push({ text: src.slice(start + 1, i), start, end: i + 1 });
      i++; continue;
    }
    i++;
  }
  return out;
}

/** The select list of the outermost SELECT: from the first `select` to the first `from` at parenthesis depth 0 (a sub-select's own from does not end it). */
function topSelectList(sql: string): string | null {
  const m = /\bselect\b/i.exec(sql);
  if (!m) return null;
  let depth = 0;
  for (let i = m.index + m[0].length; i < sql.length; i++) {
    if (sql[i] === '(') depth++;
    else if (sql[i] === ')') depth--;
    else if (depth === 0 && /\bfrom\b/iy.test(sql.slice(i, i + 5)) && !/\w/.test(sql[i - 1] ?? ' ')) return sql.slice(m.index + m[0].length, i);
  }
  return null;
}

/** The statements in `src` that read a domain_events payload, and whether each is passed through eventsForResponse. */
function payloadReaders(src: string): Array<{ line: number; wrapped: boolean }> {
  const out: Array<{ line: number; wrapped: boolean }> = [];
  for (const lit of stringLiterals(src)) {
    if (!/\bdomain_events\b/i.test(lit.text)) continue;
    const list = topSelectList(lit.text);
    if (list === null) continue;
    // the select list of the OUTER statement: a payload named only in a WHERE clause, or a count(*), is not returned
    if (!/\bpayload\b|(^|[\s,])(\w+\.)?\*/i.test(list.replace(/\w+\s*\(\s*\*\s*\)/g, ''))) continue;
    if (!/\bfrom\s+public\.domain_events\b|\bjoin\s+public\.domain_events\b|\bfrom\s+domain_events\b/i.test(lit.text)) continue;
    // the code before the literal, back to the previous statement boundary
    const before = src.slice(0, lit.start);
    const boundary = Math.max(before.lastIndexOf(';'), before.lastIndexOf('{'), before.lastIndexOf('}'));
    const stmt = before.slice(boundary + 1);
    out.push({ line: src.slice(0, lit.start).split('\n').length, wrapped: /\beventsForResponse\s*\(/.test(stmt) });
  }
  return out;
}

function payloadReadersNotWrapped(src: string): number[] {
  return payloadReaders(src).filter((r) => !r.wrapped).map((r) => r.line);
}

describe('TRZ-297 · event payloads leave the demo API only through eventsForResponse', () => {
  it('the detector fails on a planted route that returns a raw payload, and passes one that is wrapped', () => {
    const raw = "const rows = (await q(`select e.id, e.payload from public.domain_events e where e.entity_id = $1`, [id])).rows;\njson(res, 200, rows);";
    expect(payloadReadersNotWrapped(raw)).toEqual([1]);
    expect(payloadReadersNotWrapped("const rows = (await q(`select * from public.domain_events where id > $1`, [c])).rows;")).toEqual([1]);
    expect(payloadReadersNotWrapped("const rows = (await q(`select e.* from public.domain_events e`)).rows;")).toEqual([1]);
    expect(payloadReadersNotWrapped("const rows = eventsForResponse((await q(`select e.id, e.payload from public.domain_events e`)).rows);")).toEqual([]);
    // a query that names payload only to filter, or reads other columns, is not a payload read
    expect(payloadReadersNotWrapped("await q(`select id, entity_type, event_type from public.domain_events where payload ? 'x'`)")).toEqual([]);
    expect(payloadReadersNotWrapped("await q(`select count(*)::int as n from public.domain_events e where e.payload ? 'x'`)")).toEqual([]);
    // a comment that mentions the query is not code
    expect(payloadReadersNotWrapped("// select payload from public.domain_events\nconst x = 1;")).toEqual([]);
  });

  it('every payload read in server.ts and routes/*.ts is wrapped, and the census really found the readers it exists for', () => {
    const found: Array<{ file: string; line: number; wrapped: boolean }> = [];
    for (const f of FILES) for (const r of payloadReaders(readFileSync(join(ROOT, f), 'utf8'))) found.push({ file: f, ...r });
    const unwrapped = found.filter((r) => !r.wrapped).map((r) => `${r.file}:${r.line}`);
    expect(unwrapped, 'a route that reads a domain_events payload must pass the rows through eventsForResponse (routes/ops.ts)').toEqual([]);
    // not vacuous: the two timelines (GET /ops/lrs/:id and GET /ops/masters/:id) are what it was written for
    expect(found.filter((r) => r.file.endsWith('routes/ops.ts')).length, 'the census must see the two ops timelines').toBeGreaterThanOrEqual(2);
  });
});
