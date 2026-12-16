/**
 * TRZ-096 · the injection-surface census: every place a query is built from strings, and a check that no request input is spliced in.
 *
 * Two kinds of string-built query exist in the three areas this task names, and they are different code:
 *
 *   1. SQL text, in packages/domain/src and packages/demo-api (server.ts, routes/, changedRows.ts). Every value reaches the
 *      database as a bound parameter ($1, $2 ...). What may legitimately be spliced into the text is an IDENTIFIER or a
 *      fixed FRAGMENT (a table name chosen from a closed union, a column from a two-entry map, a clamped integer), never a
 *      value. The census finds every string or template literal that reads as SQL, lists every `${...}` and every `+ operand`
 *      inside it, and requires each to be named in SPLICES below with where it comes from. It also finds every call that
 *      hands the database a query that is NOT a literal at the call (`q(built.sql, ...)`) and requires it to be named in
 *      NON_LITERAL_CALLS.
 *
 *   2. PostgREST filter strings, in apps/web/app/home/[account]. There is no SQL text there at all (the only SQL is one
 *      static .sql file nothing imports, and no database driver is imported); the data layer is the Supabase query builder
 *      with literal table names. The builder's `.or('a.eq.1,b.eq.2')` takes a filter LANGUAGE in a string, and a value
 *      spliced into it can add conditions ("," and "(" are its operators). So the same census applies: every template that
 *      reads as a filter string, and every `.or(x)` whose argument is not a literal, is listed, and each splice is
 *      classified. A value that request input can reach goes through the shared helper in apps/web/lib/postgrest-filter.ts
 *      (`filterValue`, `filterContains`, `filterUuid`), which quotes and escapes it or checks it is a uuid; a splice that is
 *      exactly one call to one of those, imported from that module, is ESCAPED. A splice of free text or of an unvalidated
 *      string from a request that does not go through the helper is OPEN: OPEN_REQUEST_SPLICES is empty, and must stay empty,
 *      so the census FAILS the day one is added.
 *
 * What counts as "built from strings": a template literal with a `${...}` splice, AND a `+` chain with a non-literal operand
 * (`'select 1 from t where ' + "x='" + body.x + "'"`, `'name.ilike.%' + search + '%'`), AND `.concat(...)` / `.replace(...)` /
 * `.replaceAll(...)` on a literal, AND an array of fragments joined (`['select a from t where ', x].join('')`, or a `parts` array
 * that is pushed to and joined), AND an append onto a variable that reads as SQL or as a filter (`sql += " and a='" + x + "'"`,
 * `sql = sql + x`, `f += x`). A chain is judged as a whole: the literal that
 * holds the SQL keyword and the literal that sits beside the splice need not be the same one. In the web app the builder arguments
 * `.or .and .not .filter .select .order .rpc .from` are read in every position, and the value position of `.eq .ilike .in ...` as
 * well (a composed value there is listed under BOUND). In the domain packages a query handed to `q`, `run`, `tq`, `query`,
 * `execute`, `.query`, `.execute` or `.unsafe` that is not a literal is listed too.
 *
 * Limits, stated. The census reads source text, not data flow: "where it comes from" is a human reading recorded beside each
 * entry, not something the test proves, and the stale-entry tests are what stop an entry outliving the code it described. A
 * query assembled entirely out of fragments held in variables (no literal reads as SQL) is seen only at its call, by the
 * non-literal rule, and only for the callee names above (`q run tq query execute`, `.query .execute .unsafe .raw .any .many .one .none
 * .oneOrNone .manyOrNone .multi .result .schema .$queryRaw(Unsafe) .$executeRaw(Unsafe)`): a database handle called through some other
 * name is not seen. What is listed by NAME (`.or(orFilter)`, `q(sql)`, `.select(COLS)`) is keyed by the name plus a digest of every
 * statement in the file that assigns to it, so a new composition into a listed name changes the key and is unlisted; an entry that
 * counts splices by expression text (`sites: n`) cannot tell two sites of the same text apart, so removing one such splice and adding
 * another of the same text in the same file is not seen. A variable that is appended to is judged by name within the file, not by
 * scope. The imports under domestic/packages are censused too: a package that can run SQL must be pinned (SQL_DRIVERS_IMPORTED). A `+`
 * operand is read by delimiters, not by a parser, so an exotic expression can be split wrongly (the failure is a wrong key,
 * which shows up as an unlisted or stale entry, not a silent pass). A value passed to the builder as its own argument (`.ilike('col', pattern)`, `.eq`, `.in`) is
 * parameterised by the client and is out of scope. SQL inside the database (functions, views) is not in these files.
 *
 * Pure source scan: no DB, no server, no network, always runs. Set CENSUS_PRINT=1 to print the site table.
 */
import { describe, it, expect } from 'vitest';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const DOMESTIC = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const REPO = join(DOMESTIC, '..');
const WEB = join(REPO, 'apps', 'web', 'app', 'home', '[account]');

/* ───────────────────────────── the files each half reads ───────────────────────────── */

const isSource = (f: string): boolean => /\.(ts|tsx)$/.test(f) && !/\.(?:test|spec)\.(ts|tsx)$/.test(f) && !/\.d\.ts$/.test(f);

function walk(dir: string, keepTests = false): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir).sort()) {
    if (name === 'node_modules' || name === 'dist' || (name === '__tests__' && !keepTests)) continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) out.push(...walk(p, keepTests));
    else out.push(p);
  }
  return out;
}

/** Repo-relative, forward slashes, so an entry reads the same on every machine. */
const rel = (p: string): string => relative(REPO, p).split(sep).join('/');

const DOMESTIC_FILES = [
  ...walk(join(DOMESTIC, 'packages', 'domain', 'src')),
  ...walk(join(DOMESTIC, 'packages', 'demo-api')),
].filter(isSource).map(rel);
const WEB_FILES = walk(WEB).filter(isSource).map(rel);
const WEB_SQL_FILES = walk(WEB).filter((f) => f.endsWith('.sql')).map(rel);
/** Every code file under domestic/packages, tests included: the driver census reads imports, wherever they sit. */
const DOMESTIC_ALL_FILES = walk(join(DOMESTIC, 'packages'), true).filter((f) => /\.(?:ts|tsx|mts|cts|js|mjs|cjs)$/.test(f) && !/\.d\.ts$/.test(f)).map(rel);

/* ───────────────────────────── reading the source ───────────────────────────── */

type Lit = { kind: 'tpl' | 'str'; start: number; end: number; text: string; exprs: string[] };

/**
 * Every string and template literal in the source, comments skipped, regex literals skipped, `${...}` expressions captured
 * (a template nested inside an expression is read too and returned as its own literal). A string literal ends at a newline
 * as well as at its quote, so one stray apostrophe in JSX text costs one line, not the rest of the file.
 */
function literalsOf(src: string, comments?: Array<[number, number]>): Lit[] {
  const out: Lit[] = [];
  const n = src.length;
  function template(start: number): number {
    let j = start + 1;
    const exprs: string[] = [];
    while (j < n && src[j] !== '`') {
      if (src[j] === '\\') { j += 2; continue; }
      if (src[j] === '$' && src[j + 1] === '{') {
        let depth = 1;
        let k = j + 2;
        const from = k;
        let eprev = '';
        while (k < n && depth > 0) {
          const c = src[k]!;
          if (c === '`') { k = template(k); eprev = '`'; continue; }
          if (c === "'" || c === '"') { k = stringEnd(k); eprev = c; continue; }
          if (c === '/' && src[k + 1] !== '/' && src[k + 1] !== '*' && (eprev === '' || '(,=:[!&|?{;'.includes(eprev))) { k = regexEnd(k); eprev = ')'; continue; }
          if (c === '{') depth += 1;
          else if (c === '}') depth -= 1;
          if (!/\s/.test(c)) eprev = c;
          k += 1;
        }
        exprs.push(src.slice(from, k - 1).replace(/\s+/g, ' ').trim());
        j = k;
        continue;
      }
      j += 1;
    }
    out.push({ kind: 'tpl', start, end: j + 1, text: src.slice(start, j + 1), exprs });
    return j + 1;
  }
  /** The end of the regex literal that opens at `start` (a `/` where a value is expected). */
  function regexEnd(start: number): number {
    let j = start + 1;
    let cls = false;
    while (j < n && src[j] !== '\n' && (cls || src[j] !== '/')) {
      if (src[j] === '\\') j += 1;
      else if (src[j] === '[') cls = true;
      else if (src[j] === ']') cls = false;
      j += 1;
    }
    return j + 1;
  }
  function stringEnd(start: number): number {
    const q = src[start]!;
    let j = start + 1;
    while (j < n && src[j] !== q && src[j] !== '\n') { if (src[j] === '\\') j += 1; j += 1; }
    return j + 1;
  }
  let prev = '';   // the last significant character, to tell a regex literal from a division
  let i = 0;
  while (i < n) {
    const c = src[i]!;
    const nx = src[i + 1];
    if (c === '/' && nx === '/') { const from = i; while (i < n && src[i] !== '\n') i += 1; comments?.push([from, i]); continue; }
    if (c === '/' && nx === '*') { const from = i; const e = src.indexOf('*/', i + 2); i = e < 0 ? n : e + 2; comments?.push([from, i]); continue; }
    if (c === '`') { i = template(i); prev = '`'; continue; }
    if (c === "'" || c === '"') {
      const e = stringEnd(i);
      out.push({ kind: 'str', start: i, end: e, text: src.slice(i, e), exprs: [] });
      i = e; prev = c; continue;
    }
    if (c === '/' && (prev === '' || '(,=:[!&|?{};'.includes(prev) || /(?:return|typeof|case)\s*$/.test(src.slice(Math.max(0, i - 8), i)))) {
      i = regexEnd(i); prev = ')'; continue;
    }
    if (!/\s/.test(c)) prev = c;
    i += 1;
  }
  return out.sort((a, b) => a.start - b.start);
}

const lineOf = (src: string, at: number): number => src.slice(0, at).split('\n').length;

/** The source with every comment blanked to spaces (same length, so offsets and line numbers still line up). */
function codeOf(src: string): string {
  const spans: Array<[number, number]> = [];
  literalsOf(src, spans);
  let out = '';
  let at = 0;
  for (const [a, b] of spans) { out += src.slice(at, a) + src.slice(a, b).replace(/[^\n]/g, ' '); at = b; }
  return out + src.slice(at);
}

/* ───────────────────────────── string composition: `+` chains ───────────────────────────── */

/**
 * A chain is a run of operands joined by `+` at one nesting level: `'select 1 from t where ' + "x='" + body.x + "'"` is one chain
 * of three literals and one non-literal operand (`body.x`). A template literal is one operand whose `${...}` splices are its own
 * `exprs`. This is what makes concatenation visible: a literal that reads as SQL or as a filter is no longer judged alone, and a
 * splice that sits in a different literal of the same chain than the SQL keyword is still attached to it.
 */
type Chain = { start: number; lits: Lit[]; operands: string[]; appendTo?: string };

/** How a chain operand reads in a site key: a `+ operand`, or the method call / array element it came from. */
const opExpr = (o: string): string => (/^[.[]/.test(o) ? o : `+ ${o}`);
const escapeRe = (s: string): string => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const isWs = (c: string | undefined): boolean => c === ' ' || c === '\t' || c === '\n' || c === '\r';
const KEYWORD_BEFORE = /(?:^|[^\w$.])(?:return|throw|case|yield|else|of|in|void|delete)\s*$/;
const squash = (s: string): string => s.replace(/\s+/g, ' ').trim();

function chainsOf(code: string, lits: Lit[]): Chain[] {
  const n = code.length;
  const byStart = new Map<number, Lit>();
  const byEnd = new Map<number, Lit>();
  for (const l of lits) { if (!byStart.has(l.start)) byStart.set(l.start, l); byEnd.set(l.end, l); }

  /** The `+ operand` that follows `pos`, or null. A literal operand is returned as a literal, anything else as text. */
  function after(pos: number): { end: number; lit?: Lit; text?: string } | null {
    let p = pos;
    while (p < n && isWs(code[p])) p += 1;
    if (code[p] !== '+' || code[p + 1] === '+' || code[p + 1] === '=') return null;
    let q = p + 1;
    while (q < n && isWs(code[q])) q += 1;
    return operandFrom(q);
  }

  /** The operand that starts at `q` (a literal, or the text up to the next operator at the same level), or null. */
  function operandFrom(q: number): { end: number; lit?: Lit; text?: string } | null {
    const lit = byStart.get(q);
    if (lit && !/[.[(]/.test(code[lit.end] ?? '')) return { end: lit.end, lit };
    let i = q;
    let depth = 0;
    while (i < n) {
      const l = byStart.get(i);
      if (l) { i = l.end; continue; }
      const c = code[i]!;
      if ('([{'.includes(c)) depth += 1;
      else if (')]}'.includes(c)) { if (depth === 0) break; depth -= 1; }
      else if (depth === 0) {
        if (',;:=&|<>+'.includes(c)) break;
        if (c === '?') { if (code[i + 1] === '.' && !/\d/.test(code[i + 2] ?? '')) { i += 2; continue; } break; }
        if (c === '\n') { let k = i; while (k < n && isWs(code[k])) k += 1; if (code[k] !== '.' && !(code[k] === '?' && code[k + 1] === '.')) break; }
      }
      i += 1;
    }
    const text = squash(code.slice(q, i));
    return text === '' ? null : { end: i, text };
  }

  /** The `operand +` that ends at `pos` (the start of what is already in the chain), or null. */
  function before(pos: number): { start: number; lit?: Lit; text?: string } | null {
    let p = pos;
    while (p > 0 && isWs(code[p - 1])) p -= 1;
    if (code[p - 1] !== '+' || code[p - 2] === '+') return null;
    let q = p - 1;
    while (q > 0 && isWs(code[q - 1])) q -= 1;
    const lit = byEnd.get(q);
    if (lit) return { start: lit.start, lit };
    let i = q;
    let depth = 0;
    while (i > 0) {
      const l = byEnd.get(i);
      if (l) { i = l.start; continue; }
      const c = code[i - 1]!;
      if (')]}'.includes(c)) depth += 1;
      else if ('([{'.includes(c)) { if (depth === 0) break; depth -= 1; }
      else if (depth === 0) {
        if (',;:=&|<>+'.includes(c)) break;
        if (c === '?') { if (code[i] === '.') { i -= 1; continue; } break; }
        if (c === '\n') { let k = i; while (k < n && isWs(code[k])) k += 1; if (code[k] !== '.' && !(code[k] === '?' && code[k + 1] === '.')) break; }
        if (isWs(c) && KEYWORD_BEFORE.test(code.slice(Math.max(0, i - 14), i))) break;
      }
      i -= 1;
    }
    while (i < q && isWs(code[i])) i += 1;
    const text = squash(code.slice(i, q));
    return text === '' ? null : { start: i, text };
  }

  const cover = new Uint8Array(n);                     // 1 where a literal sits: a `+=` or `.concat(` inside a string is text, not code
  for (const l of lits) cover.fill(1, l.start, Math.min(n, l.end));

  const found = new Map<number, Chain>();
  for (const l of lits) {
    const items: Array<{ lit?: Lit; text?: string }> = [{ lit: l }];
    let left = l.start;
    for (let o = before(left); o; o = before(left)) { items.unshift(o.lit ? { lit: o.lit } : { text: o.text }); left = o.start; }
    let right = l.end;
    for (let o = after(right); o; o = after(right)) { items.push(o.lit ? { lit: o.lit } : { text: o.text }); right = o.end; }
    if (found.has(left)) continue;
    // `sql += 'x' + y` and `sql = sql + 'x' + y`: the chain is an append onto a variable, whose name is what says whether it is SQL
    let appendTo: string | undefined;
    const pre = code.slice(Math.max(0, left - 80), left);
    const plus = /([\w$][\w$.]*(?:\[[^\]]*\])?)\s*\+=\s*$/.exec(pre);
    const eq = /([\w$][\w$.]*)\s*=\s*$/.exec(pre);
    if (plus) appendTo = plus[1];
    else if (eq && items[0]!.text === eq[1] && items.length > 1) { appendTo = eq[1]; items.shift(); }
    found.set(left, { start: left, lits: items.flatMap((x) => (x.lit ? [x.lit] : [])), operands: items.flatMap((x) => (x.text !== undefined ? [x.text] : [])), ...(appendTo !== undefined ? { appendTo } : {}) });
  }
  // an append whose right-hand side holds no literal at all: `sql += extra;`, `sql = sql + extra;`
  for (const m of code.matchAll(/([\w$][\w$.]*(?:\[[^\]]*\])?)\s*(?:\+=|=\s*\1\s*\+(?![+=]))\s*/g)) {
    if (cover[m.index!]) continue;
    const q = m.index! + m[0].length;
    if ([...found.keys()].some((k) => k >= m.index! && k <= q)) continue;
    const first = operandFrom(q);
    if (!first) continue;
    const items: Array<{ lit?: Lit; text?: string }> = [first];
    for (let o = after(first.end); o; o = after(o.end)) items.push(o);
    found.set(q, { start: q, lits: items.flatMap((x) => (x.lit ? [x.lit] : [])), operands: items.flatMap((x) => (x.text !== undefined ? [x.text] : [])), appendTo: m[1]! });
  }

  const litChain = new Map<Lit, Chain>();
  for (const ch of found.values()) for (const l of ch.lits) if (!litChain.has(l)) litChain.set(l, ch);
  /** Fold the literal `l` (and the chain it started) into `target`, so a piece of one string is judged with the rest of it. */
  const absorb = (target: Chain, l: Lit): void => {
    const c = litChain.get(l);
    if (c && c !== target) {
      found.delete(c.start);
      for (const x of c.lits) { litChain.set(x, target); if (!target.lits.includes(x)) target.lits.push(x); }
      target.operands.push(...c.operands);
    } else if (!target.lits.includes(l)) { target.lits.push(l); litChain.set(l, target); }
  };
  const wholeLit = (a: { start: number; end: number }): Lit | undefined => {
    const seg = code.slice(a.start, a.end);
    const l = byStart.get(a.start + seg.search(/\S/));
    return l && l.end === a.start + seg.trimEnd().length ? l : undefined;
  };

  // `'select ... where a = '.concat(x)`, `'... $X'.replace('$X', x)`, `.concat(x).concat(y)`, and `x.concat(' where a = ', y)`
  const callChain = new Map<number, Chain>();           // the offset just after a call's `)` -> the chain it extended
  for (const m of code.matchAll(/\??\.(concat|replaceAll|replace)\(/g)) {
    const at = m.index!;
    if (cover[at]) continue;
    let p = at;
    while (p > 0 && isWs(code[p - 1])) p -= 1;
    const open = at + m[0].length - 1;
    const { args, close } = callOf(code, lits, open);
    const argLits: Lit[] = [];
    const ops: string[] = [];
    for (const a of args) {
      const w = wholeLit(a);
      const text = squash(code.slice(a.start, a.end));
      if (w) argLits.push(w);
      else if (!/^\/(?:[^/\\\n]|\\.)+\/[a-z]*$/.test(text)) ops.push(`.${m[1]}(${text})`);
    }
    const recv = byEnd.get(p);
    let target = recv ? litChain.get(recv) : callChain.get(p);
    if (!target && m[1] === 'concat' && argLits.length > 0 && !/\bBuffer$/.test(code.slice(Math.max(0, p - 10), p))) {
      target = litChain.get(argLits[0]!);
      const who = /([\w$][\w$.]*(?:\([^()]*\))?(?:\[[^\]]*\])?)$/.exec(code.slice(Math.max(0, p - 80), p))?.[1];
      if (target && who) target.operands.push(`${who}.concat(...)`);
    }
    if (!target) continue;
    target.operands.push(...ops);
    for (const l of argLits) absorb(target, l);
    callChain.set(close + 1, target);
  }

  // `['select a ', 'from t where ', x].join('')`, and `parts.push(...)` into an array that is joined: the array is one string
  for (const m of code.matchAll(/\??\.join\(/g)) {
    const at = m.index!;
    if (cover[at]) continue;
    let p = at;
    while (p > 0 && isWs(code[p - 1])) p -= 1;
    const opens: number[] = [];
    if (code[p - 1] === ']') {
      let depth = 0;
      for (let k = p - 1; k >= 0; k -= 1) {
        const l = byEnd.get(k + 1);
        if (l) { k = l.start; continue; }
        if (code[k] === ']') depth += 1;
        else if (code[k] === '[') { depth -= 1; if (depth === 0) { opens.push(k); break; } }
      }
    } else {
      const name = /([\w$][\w$.]*)$/.exec(code.slice(Math.max(0, p - 60), p))?.[1];
      if (!name) continue;
      const decl = new RegExp(String.raw`(?<![\w$.])${escapeRe(name)}\s*(?::[^=;\n]{1,80})?=\s*\[|(?<![\w$.])${escapeRe(name)}\s*\.(?:push|unshift)\(`, 'g');
      for (const d of code.matchAll(decl)) if (!cover[d.index!]) opens.push(d.index! + d[0].length - 1);
    }
    if (opens.length === 0) continue;
    const anchor = Math.min(...opens);
    if (found.has(anchor)) continue;
    const arrLits: Lit[] = [];
    const ops: string[] = [];
    for (const open of opens) {
      const { args } = callOf(code, lits, open);
      for (const a of args) {
        const text = squash(code.slice(a.start, a.end));
        for (const l of topLiterals(lits.filter((x) => x.start >= a.start && x.end <= a.end + 1))) arrLits.push(l);
        const masked = squash(code.slice(a.start, a.end).replace(/\s+/g, ' ')).replace(/`(?:[^`\\]|\\.)*`|'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g, 'L');
        if (wholeLit(a) || text.startsWith('...') || /^[^?]*\?\s*L\s*:\s*L$/.test(masked)) continue;
        ops.push(`[${text}]`);
      }
    }
    if (arrLits.length === 0) continue;
    const target: Chain = { start: anchor, lits: [], operands: ops };
    found.set(anchor, target);
    for (const l of arrLits) absorb(target, l);
  }
  return [...found.values()];
}

/** Literals that are not inside another literal's `${...}` (a nested template is read on its own, and again inside its parent). */
function topLiterals(lits: Lit[]): Lit[] {
  const out: Lit[] = [];
  let cover = -1;
  for (const l of lits) { if (l.start < cover) continue; out.push(l); cover = l.end; }
  return out;
}

/**
 * The variables that are appended to (`v += x`, `v = v + x`) and read as `re`: the variable's initial value (`v = 'select ...'`) or
 * any piece appended to it reads as SQL (or as a filter). Judged by name within the file, so two variables of one name are one; the
 * failure of that is a spurious listing, never a silent pass.
 */
function appendReadsOf(code: string, chains: Chain[], re: RegExp): Set<string> {
  const byStart = new Map<number, Chain>();
  for (const ch of chains) byStart.set(ch.start, ch);
  const texts = new Map<string, string[]>();
  for (const ch of chains) if (ch.appendTo !== undefined) texts.set(ch.appendTo, [...(texts.get(ch.appendTo) ?? []), ...ch.lits.map((l) => l.text)]);
  const out = new Set<string>();
  for (const [name, pieces] of texts) {
    const init = new RegExp(String.raw`(?<![\w$.])${escapeRe(name)}\s*(?::[^=;\n]{1,80})?=(?![=>])\s*`, 'g');
    for (const m of code.matchAll(init)) {
      const at = byStart.get(m.index! + m[0].length);
      if (at && at.appendTo === undefined) pieces.push(...at.lits.map((l) => l.text));
    }
    if (re.test(pieces.join(' '))) out.add(name);
  }
  return out;
}

/** The arguments of the call whose `(` (or the array whose `[`) is at `open`: `[start, end)` offsets of each top-level argument, in `code`, and the offset of the closing bracket. */
function callOf(code: string, lits: Lit[], open: number): { args: Array<{ start: number; end: number }>; close: number } {
  const byStart = new Map<number, Lit>();
  for (const l of lits) if (!byStart.has(l.start)) byStart.set(l.start, l);
  const args: Array<{ start: number; end: number }> = [];
  let depth = 0;
  let from = open + 1;
  for (let i = open + 1; i < code.length; i += 1) {
    const l = byStart.get(i);
    if (l) { i = l.end - 1; continue; }
    const c = code[i]!;
    if ('([{'.includes(c)) depth += 1;
    else if (')]}'.includes(c)) {
      if (depth === 0) { if (code.slice(from, i).trim() !== '') args.push({ start: from, end: i }); return { args, close: i }; }
      depth -= 1;
    } else if (c === ',' && depth === 0) { args.push({ start: from, end: i }); from = i + 1; }
  }
  return { args, close: code.length };
}
const argsOf = (code: string, lits: Lit[], open: number): Array<{ start: number; end: number }> => callOf(code, lits, open).args;

/* ───────────────────────────── content keys for sites that name a variable ───────────────────────────── */

/** The text of the statement that starts at `at`: up to the `;` at the same nesting level, or the bracket that closes it. */
function statementFrom(code: string, lits: Lit[], at: number): string {
  const byStart = new Map<number, Lit>();
  for (const l of lits) if (!byStart.has(l.start)) byStart.set(l.start, l);
  let depth = 0;
  let i = at;
  for (; i < Math.min(code.length, at + 800); i += 1) {
    const l = byStart.get(i);
    if (l) { i = l.end - 1; continue; }
    const c = code[i]!;
    if ('([{'.includes(c)) depth += 1;
    else if (')]}'.includes(c)) { if (depth === 0) break; depth -= 1; }
    else if (c === ';' && depth === 0) break;
  }
  return squash(code.slice(at, i));
}

/** Every statement in the file that assigns to `name`, appends to it, or destructures it. */
function definitionsOf(code: string, lits: Lit[], name: string): string[] {
  const id = escapeRe(name);
  const re = new RegExp([
    String.raw`(?<![\w$.])${id}\s*(?::[^=;\n]{1,80})?(?:\+|\|\||&&|\?\?)?=(?![=>])`,
    String.raw`(?<![\w$.])${id}\s*(?:\.(?:push|unshift|splice|concat)\(|\[[^\]]*\]\s*=(?!=))`,
    String.raw`\{[^{}]*(?<![\w$.])${id}(?![\w$])[^{}]*\}\s*(?:=(?![=>])|of\b|in\b)`,
  ].join('|'), 'g');
  const out: string[] = [];
  for (const m of code.matchAll(re)) out.push(statementFrom(code, lits, m.index!));
  return out;
}

/**
 * A content key for a site whose argument is a variable or an expression: a short digest of the argument text and of every statement
 * in the file that assigns to the variable at its head. A listed `.or(orFilter)` says only the NAME, so a new composition into a
 * variable of that name would pass under the old entry; with this key it changes the digest, the new site is unlisted and the old
 * entry is stale, and a person has to read the change and pin it again. A parameter has no assignment in the file: its key is the
 * argument text alone, and where it comes from is the human reading recorded beside the entry.
 */
function fpOf(code: string, lits: Lit[], argText: string): string {
  const head = /^[A-Za-z_$][\w$]*/.exec(argText)?.[0];
  const defs = head ? definitionsOf(code, lits, head) : [];
  return createHash('sha1').update([argText, ...defs].join('\n')).digest('hex').slice(0, 8);
}

/* ───────────────────────────── half 1 · SQL text ───────────────────────────── */

// A literal "reads as SQL" if it holds a statement shape: select..from, insert into, update..set, delete from, a CTE, DDL, or one
// of the session statements the tenant wrapper issues. Prose that happens to hold the words is a harmless false positive when it
// has no splice, and a loud one (it has to be listed) when it does.
const SQL_RE = /\bselect\b[\s\S]*\bfrom\b|\bselect\s+[\w.]+\(|\binsert\s+into\b|\bupdate\s+\S+\s+(?:as\s+\w+\s+)?set\b|\bdelete\s+from\b|\bset\s+local\b|\bset_config\s*\(|\bwith\s+\w+\s+as\s*\(|\b(?:create|alter|drop)\s+(?:table|function|view|policy|schema|index|trigger)\b|\block\s+table\b/i;

type SqlSite = { file: string; line: number; start: number; kind: 'tpl' | 'str'; splices: string[]; text: string };

/**
 * One site per chain of literals that reads as SQL. Its splices are every `${...}` in the chain's literals and every non-literal
 * operand joined to them with `+` (written `+ operand`), wherever in the chain it sits: `'select 1 from t where ' + "x='" + x + "'"`
 * has the splice `+ x` although the literal holding `x`'s neighbours is not SQL-shaped on its own.
 */
function sqlSitesOf(file: string, src: string): SqlSite[] {
  const lits = literalsOf(src);
  const code = codeOf(src);
  const sites: SqlSite[] = [];
  const chains = chainsOf(code, lits);
  const appended = appendReadsOf(code, chains, SQL_RE);
  for (const ch of chains) {
    if (ch.appendTo !== undefined) {
      // an append onto a variable that reads as SQL is a composition site even when its own piece does not look like SQL
      const splices = [...ch.lits.flatMap((l) => l.exprs), ...ch.operands.map((o) => `+= ${o}`)];
      if (!appended.has(ch.appendTo) || splices.length === 0) continue;
      const first = ch.lits[0];
      sites.push({ file, line: lineOf(src, ch.start), start: ch.start, kind: first?.kind ?? 'str', splices, text: first?.text ?? `${ch.appendTo} +=` });
      continue;
    }
    const text = ch.lits.map((l) => l.text).join(' ');
    if (!SQL_RE.test(text)) continue;
    const first = ch.lits[0]!;
    sites.push({ file, line: lineOf(src, first.start), start: first.start, kind: first.kind, splices: [...ch.lits.flatMap((l) => l.exprs), ...ch.operands.map(opExpr)], text: first.text });
  }
  return sites.sort((a, b) => a.start - b.start);
}

/**
 * A query that is not a literal at the call: `q(sql, params)`, `q(built.sql, ...)`, a bare `query(...)` (the tenant wrapper's own
 * parameter name) or `.query(...)`. `run`, `q`, `tq`, `query`, `execute` and the `.query/.execute/.unsafe` methods are how the
 * database is called in these packages (`exec` is left out on purpose: here it is `RegExp.exec`). The first argument must start with a quote or a backtick, or be listed. A first
 * argument that starts with a literal but is then joined to something non-literal with `+` is listed too, and so is a template
 * with a splice that does not read as SQL (one that does is already a SQL_SPLICES site).
 */
type CallSite = { file: string; line: number; arg: string; fp: string };

const DB_CALL = /(?:(?<![\w$.])(?:run|q|tq|query|execute)|\??\.(?:query|execute|unsafe|(?<!String\.)raw|any|many|one|none|oneOrNone|manyOrNone|multi|result|schema|\$queryRaw(?:Unsafe)?|\$executeRaw(?:Unsafe)?))\(/g;

function nonLiteralCallsOf(file: string, src: string): CallSite[] {
  const lits = literalsOf(src);
  const code = codeOf(src);
  const chains = chainsOf(code, lits);
  const chainOf = new Map<Lit, Chain>();
  for (const ch of chains) for (const l of ch.lits) if (!chainOf.has(l)) chainOf.set(l, ch);
  const litAt = new Map<number, Lit>();
  for (const l of lits) if (!litAt.has(l.start)) litAt.set(l.start, l);
  const sites: CallSite[] = [];
  for (const m of code.matchAll(DB_CALL)) {
    const open = m.index! + m[0].length - 1;
    const args = argsOf(code, lits, open);
    if (args.length === 0) continue;
    const first = args[0]!;
    const lit = litAt.get(first.start + code.slice(first.start, first.end).search(/\S/));
    if (lit) {
      const ch = chainOf.get(lit);
      const at = lineOf(src, lit.start);
      const whole = squash(code.slice(first.start, first.end));
      const op = ch?.operands[0];
      if (ch && op !== undefined) {
        // joined to something non-literal: with `+`, with `.concat(` / `.replace(`, or as an element of a joined array
        const how = op.startsWith('.') ? `${/^\.\w+/.exec(op)![0]}(...)` : op.startsWith('[') ? '[...]' : '+ ...';
        sites.push({ file, line: at, arg: `${lit.kind === 'tpl' ? '`' : "'"}... ${how}`, fp: fpOf(code, lits, whole) });
      } else if (lit.kind === 'tpl' && lit.exprs.length > 0 && !SQL_RE.test(ch ? ch.lits.map((x) => x.text).join(' ') : lit.text)) sites.push({ file, line: at, arg: '`...${...}`', fp: fpOf(code, lits, whole) });
      continue;
    }
    const arg = squash(code.slice(first.start, first.end));
    if (arg.startsWith('...')) continue;
    // the head of a function declaration or a type, not a call: `run(sql: string, ...)`, `q(sql, params) {`
    const closeAt = args[args.length - 1]!.end;
    if (/^\w+\s*\??\s*:/.test(arg) || /^\s*(?::[^=;]*)?\{/.test(code.slice(closeAt + 1, closeAt + 80))) continue;
    sites.push({ file, line: lineOf(src, m.index!), arg: arg.slice(0, 80).replace(/\s\?\s.*$/, '').replace(/[,)].*$/, '').trim(), fp: fpOf(code, lits, arg) });
  }
  return sites;
}

/**
 * The packages that can run SQL or a query-builder request: a database driver, a query builder, an ORM, a client library for a
 * hosted database. Written as a shape, not a list of the ones in use, so a driver nobody has imported yet is recognised the day
 * it is. `@kit/supabase` is the platform's Supabase client (the web half's builder); `pg-format` and `sql-template-strings` are
 * text composers for SQL.
 */
const SQL_PACKAGE = /^(?:pg|pg-native|pg-pool|pg-promise|pg-query-stream|pg-format|postgres|slonik|sql-template-strings|knex|kysely|drizzle-orm|prisma|@prisma\/[\w-]+|@neondatabase\/[\w-]+|@vercel\/postgres|@electric-sql\/pglite|@supabase\/[\w-]+|@kit\/supabase|@databases\/[\w-]+|@planetscale\/database|@libsql\/client|@mikro-orm\/[\w-]+|mysql2?|mariadb|mssql|tedious|oracledb|better-sqlite3|sqlite3?|typeorm|sequelize|objection|bookshelf)$/;

/** The package a module specifier names: `pg`, `@kit/supabase`, `drizzle-orm` (from `drizzle-orm/node-postgres`); null for a relative path or `node:`. */
function packageOf(spec: string): string | null {
  if (spec.startsWith('.') || spec.startsWith('/') || spec.startsWith('node:')) return null;
  const parts = spec.split('/');
  return spec.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0]!;
}

/**
 * Every module a file imports, by literal specifier: `import x from 'm'`, `import 'm'`, `export * from 'm'`, `import('m')`,
 * `require('m')`. `dynamic` counts the imports and requires whose specifier is not a literal (the module cannot be named, so the
 * census cannot say it is not a driver).
 */
function importsOf(src: string): { packages: string[]; dynamic: number } {
  const code = codeOf(src);
  const packages: string[] = [];
  for (const l of literalsOf(src)) {
    if (l.kind !== 'str' && l.exprs.length > 0) continue;
    if (!/(?:\bfrom|\bimport|\bimport\s*\(|\brequire\s*\()\s*$/.test(code.slice(Math.max(0, l.start - 30), l.start))) continue;
    const pkg = packageOf(l.text.slice(1, -1));
    if (pkg !== null) packages.push(pkg);
  }
  const lits = literalsOf(src);
  const cover = new Uint8Array(code.length);
  for (const l of lits) cover.fill(1, l.start, Math.min(code.length, l.end));
  let dynamic = 0;
  for (const m of code.matchAll(/(?<![\w$.])(?:import|require)\s*\(\s*(?!['"\s)])/g)) {
    if (cover[m.index!]) continue;
    const { args, close } = callOf(code, lits, code.indexOf('(', m.index!));
    // the declaration of a method named `require(ps, what) {` or `require(ps: string[]): void;` is not a call
    if (/^\w+\??\s*:/.test(squash(code.slice(args[0]!.start, args[0]!.end))) || /^\s*[{:]/.test(code.slice(close + 1, close + 8))) continue;
    dynamic += 1;
  }
  return { packages, dynamic };
}

/* ───────────────────────────── half 2 · PostgREST filter strings ───────────────────────────── */

// `column.operator.value`: a template that reads as a PostgREST filter, wherever it sits (a `.or(` argument, an array element
// joined into one, a variable handed to `.or`).
// The last alternative is the operator on its own (`col + '.eq.' + v`): the column and the value are operands, so no literal holds both.
const FILTER_RE = /\b[a-z_][a-z0-9_.]*\.(?:eq|neq|gt|gte|lt|lte|like|ilike|is|in|not|cs|cd|fts)\.|\b(?:and|or)\(|(?<![\w$])\.(?:eq|neq|gt|gte|lt|lte|like|ilike|is|in|not|cs|cd|fts)\./i;

type FilterSite = { file: string; line: number; splices: string[] };

function filterSitesOf(file: string, src: string): FilterSite[] {
  const sites: FilterSite[] = [];
  for (const l of literalsOf(src)) {
    if (l.kind !== 'tpl' || l.exprs.length === 0 || !FILTER_RE.test(l.text)) continue;
    sites.push({ file, line: lineOf(src, l.start), splices: l.exprs });
  }
  return sites;
}

/** `.or(x)` whose argument is a variable, a call or an array, not a literal: the string is built elsewhere. */
function nonLiteralOrOf(file: string, src: string): CallSite[] {
  const code = codeOf(src);
  const lits = literalsOf(src);
  const sites: CallSite[] = [];
  for (const m of code.matchAll(/\.or\(\s*(?![\s`'"])([^\n]{0,80})/g)) {
    const arg = m[1]!.trim();
    if (/^z\./.test(arg)) continue;                    // zod's `.or(z.literal(''))`, a schema, not a query
    const full = argsOf(code, lits, m.index! + 3)[0];
    sites.push({ file, line: lineOf(src, m.index!), arg: /^\[/.test(arg) ? '[' : arg.replace(/[,)].*$/, '').trim(), fp: fpOf(code, lits, full ? squash(code.slice(full.start, full.end)) : arg) });
  }
  return sites;
}

/** The builder's table and function names: `.from(x)` and `.rpc(x)` with x not a literal. */
function nonLiteralTargetsOf(file: string, src: string): CallSite[] {
  const code = codeOf(src);
  const lits = literalsOf(src);
  const sites: CallSite[] = [];
  for (const m of code.matchAll(/\.(from|rpc)\(\s*(?![\s`'"])([^\n]{0,60})/g)) {
    if (/(?:Array|Buffer|Object|Uint8Array)$/.test(code.slice(Math.max(0, m.index! - 12), m.index!))) continue;
    const full = argsOf(code, lits, m.index! + m[0].indexOf('('))[0];
    sites.push({ file, line: lineOf(src, m.index!), arg: `${m[1]}(${m[2]!.replace(/[,)].*$/, '').trim()}`, fp: fpOf(code, lits, full ? squash(code.slice(full.start, full.end)) : m[2]!.trim()) });
  }
  return sites;
}

/**
 * Builder methods whose arguments are strings the query builder puts into the request URL, and which positions are what:
 *   raw    the argument is (or may be) a piece of the filter LANGUAGE or a name: `.or('a.eq.1,b.eq.2')`, `.select('id, accounts(*)')`,
 *          `.order('col')`, `.not('id', 'in', '(1,2)')`, `.filter(col, op, value)`, a table or function name. A value spliced in here
 *          can add conditions, columns or orderings, so a composed string in a raw position is a site that must be classified.
 *   bound  the argument is one VALUE of a column filter (`.eq('a', v)`, `.ilike('a', pattern)`, `.in('a', list)`). The client sends
 *          it as the operand of that one filter, where "," and "(" are data, so a composed value there adds no condition. It is
 *          still listed (BOUND_VALUE_SPLICES) so a composed string cannot be added to any of these methods unseen.
 * A `.rpc(name, args)` second argument and a `.select(cols, options)` second argument are bound data and not read.
 */
const BUILDER_ARGS: Record<string, { raw: number[]; bound: number[] }> = {
  or: { raw: [0], bound: [] }, and: { raw: [0], bound: [] }, not: { raw: [0, 1, 2], bound: [] }, filter: { raw: [0, 1, 2], bound: [] },
  select: { raw: [0], bound: [] }, order: { raw: [0], bound: [] }, rpc: { raw: [0], bound: [] }, from: { raw: [0], bound: [] },
  eq: { raw: [0], bound: [1] }, neq: { raw: [0], bound: [1] }, gt: { raw: [0], bound: [1] }, gte: { raw: [0], bound: [1] },
  lt: { raw: [0], bound: [1] }, lte: { raw: [0], bound: [1] }, is: { raw: [0], bound: [1] }, like: { raw: [0], bound: [1] },
  ilike: { raw: [0], bound: [1] }, in: { raw: [0], bound: [1] }, contains: { raw: [0], bound: [1] }, containedBy: { raw: [0], bound: [1] },
  overlaps: { raw: [0], bound: [1] }, textSearch: { raw: [0], bound: [1] },
};
const BUILDER_HEAD = new RegExp(String.raw`\??\.(${Object.keys(BUILDER_ARGS).join('|')})\(`, 'g');
const NOT_A_BUILDER = /(?:Array|Buffer|Object|Uint8Array|Promise|Set|Map)$/;

type Composed = { id: string; expr: string; line: number; cls: 'raw' | 'bound'; method: string };

/**
 * Composed strings in builder arguments that filterSitesOf does not see: a `+` chain (`'name.ilike.%' + search + '%'`), a template that
 * does not look like a filter (`.select(`${cols}`)`, `.order(`${col}.asc`)`, `.filter('id', 'in', `(${ids})`)`), a composed value in
 * `.eq/.ilike/...`. Each splice or non-literal operand is one item, tagged raw or bound by the argument position it sits in. A `+`
 * chain whose literals read as a filter is raw wherever it sits (it may be handed to `.or` through a variable). An argument that is a
 * callback (`=>`) is an array method, not the builder, and is not read.
 */
function composedArgsOf(file: string, src: string): Composed[] {
  const lits = literalsOf(src);
  const code = codeOf(src);
  const chains = chainsOf(code, lits);
  const chainOf = new Map<Lit, Chain>();
  for (const ch of chains) for (const l of ch.lits) if (!chainOf.has(l)) chainOf.set(l, ch);
  const filterShaped = (l: Lit): boolean => l.kind === 'tpl' && l.exprs.length > 0 && FILTER_RE.test(l.text);
  const out: Composed[] = [];
  const seen = new Set<string>();
  const add = (c: Composed): void => { if (!seen.has(c.id)) { seen.add(c.id); out.push(c); } };
  const appended = appendReadsOf(code, chains, FILTER_RE);
  for (const ch of chains) {
    if (ch.appendTo !== undefined) {
      // `f += ',name.ilike.%' + s`, `f += s`: an append onto a variable that reads as a filter is a composition site
      if (!appended.has(ch.appendTo)) continue;
      ch.operands.forEach((o, k) => add({ id: `c${ch.start}:${k}`, expr: `+= ${o}`, line: lineOf(src, ch.start), cls: 'raw', method: 'append' }));
      for (const l of ch.lits) if (!filterShaped(l)) l.exprs.forEach((e, k) => add({ id: `t${l.start}:${k}`, expr: e, line: lineOf(src, l.start), cls: 'raw', method: 'append' }));
      continue;
    }
    if (ch.operands.length === 0 || !FILTER_RE.test(ch.lits.map((l) => l.text).join(' '))) continue;
    ch.operands.forEach((o, k) => add({ id: `c${ch.start}:${k}`, expr: opExpr(o), line: lineOf(src, ch.start), cls: 'raw', method: 'concat' }));
  }
  const tops = topLiterals(lits);
  for (const m of code.matchAll(BUILDER_HEAD)) {
    const method = m[1]!;
    if (NOT_A_BUILDER.test(code.slice(Math.max(0, m.index! - 12), m.index!))) continue;
    const spec = BUILDER_ARGS[method]!;
    const args = argsOf(code, lits, m.index! + m[0].length - 1);
    if ((method === 'filter' || method === 'not') && args.length !== 3) continue;   // Array.prototype.filter, not the builder
    args.forEach((a, idx) => {
      const cls = spec.raw.includes(idx) ? 'raw' : spec.bound.includes(idx) ? 'bound' : null;
      if (cls === null || /=>|\bfunction\b/.test(code.slice(a.start, a.end))) return;
      for (const l of tops.filter((x) => x.start >= a.start && x.end <= a.end + 1)) {
        if (!filterShaped(l)) l.exprs.forEach((e, k) => add({ id: `t${l.start}:${k}`, expr: e, line: lineOf(src, l.start), cls, method }));
        const ch = chainOf.get(l);
        if (ch) ch.operands.forEach((o, k) => add({ id: `c${ch.start}:${k}`, expr: opExpr(o), line: lineOf(src, l.start), cls, method }));
      }
    });
  }
  return out;
}

/**
 * A raw position that is a variable or a call, not a literal: `.select(cols)`, `.order(col)`, `.not('id', 'in', list)`,
 * `.filter('id', 'in', list)`, `.and(group)`. (`.or`, `.from` and `.rpc` have their own detectors above.) The string is built
 * elsewhere, so it is listed with a note on where.
 */
function nonLiteralRawOf(file: string, src: string): CallSite[] {
  const lits = literalsOf(src);
  const code = codeOf(src);
  const sites: CallSite[] = [];
  for (const m of code.matchAll(BUILDER_HEAD)) {
    const method = m[1]!;
    if (['or', 'from', 'rpc', 'eq', 'neq', 'gt', 'gte', 'lt', 'lte', 'is', 'like', 'ilike', 'in', 'contains', 'containedBy', 'overlaps', 'textSearch'].includes(method)) continue;
    if (NOT_A_BUILDER.test(code.slice(Math.max(0, m.index! - 12), m.index!))) continue;
    const args = argsOf(code, lits, m.index! + m[0].length - 1);
    if ((method === 'filter' || method === 'not') && args.length !== 3) continue;
    args.forEach((a, idx) => {
      if (!BUILDER_ARGS[method]!.raw.includes(idx)) return;
      const text = squash(code.slice(a.start, a.end));
      if (/^[`'"]/.test(text) || /=>|\bfunction\b/.test(text) || /^z\./.test(text) || /^\{/.test(text) || /^(?:null|true|false|undefined|-?\d)/.test(text)) return;
      sites.push({ file, line: lineOf(src, a.start), arg: `${method}#${idx}(${/^\[/.test(text) ? '[' : text.slice(0, 60).replace(/[,)].*$/, '').trim()}`, fp: fpOf(code, lits, text) });
    });
  }
  return sites;
}

const D = 'domestic/packages';

/**
 * What may be spliced into SQL text, by file and expression. `sites` is how many splices of exactly this expression the file
 * holds, so an entry cannot cover one added later. `from` says where the spliced text comes from. Every entry is an identifier,
 * a fixed fragment, a placeholder or a number, never a value: the values travel in the parameter array.
 */
type Splice = { file: string; expr: string | RegExp; sites: number; from: string };
const SQL_SPLICES: Splice[] = [
  { file: `${D}/domain/src/chargeLineService.ts`, expr: 'table', sites: 1, from: "nextLineNo's parameter, typed 'lr_charge_lines' | 'lr_cost_lines'; both callers pass a literal" },
  { file: `${D}/domain/src/masterShipmentService.ts`, expr: 'table', sites: 1, from: "assertExists's parameter, typed 'carriers' | 'locations'; all three callers pass a literal" },
  { file: `${D}/domain/src/invoiceService.ts`, expr: 'col', sites: 2, from: "TRIGGER_COLUMN[trigger], a two-entry map of literals; trigger is parsed against ['delivered', 'pod_received'] in finConfig.ts" },
  { file: `${D}/domain/src/documentService.ts`, expr: 'IST_TS', sites: 1, from: 'a module constant holding a to_char format' },
  { file: `${D}/domain/src/documentService.ts`, expr: /^(?:isoDay|ist)\('[a-z_.(), ]+', '[a-z_]+'\)$/, sites: 12, from: "the isoDay / ist helpers, called with literal column and alias names" },
  { file: `${D}/demo-api/routes/ops.ts`, expr: 'extraSetSql', sites: 1, from: "moveLr's parameter; the default is '' and the one caller that passes it passes the literal ', closed_at=now()'" },
  { file: `${D}/demo-api/routes/ops.ts`, expr: 'spec.whenField', sites: 2, from: "typed 'atd' | 'ata'; both specs set it with `as const`" },
  { file: `${D}/demo-api/routes/rpt.ts`, expr: 'CATALOGUE_COLUMNS', sites: 2, from: 'a module constant holding the catalogue column list' },
  { file: `${D}/demo-api/routes/fin.ts`, expr: 'SCAN_CAP + 1', sites: 1, from: 'SCAN_CAP is a const 2000 in the same function: the `limit` of the invoice-candidate scan, a number' },
];

/**
 * packages/domain/src/reportQuery.ts assembles a statement out of fragments held in variables, so most of its pieces do not read
 * as SQL on their own. Every interpolation inside buildReportQuery is therefore listed, whether or not its literal reads as SQL.
 * A request value (from, to, customer, mode, status, route, vendor, ageing, po) is only ever passed through `p(...)`, which pushes
 * it on the parameter array and returns its `$n` placeholder. groupBy picks a key of GROUP_DIMENSIONS, and only after it is found
 * in the report's own group_by_keys. limit is clamped with Math.min / Math.max / Math.trunc. view_name has to match VIEW_NAME
 * (line 224) and the finished statement goes through assertProjectionOnly. default_order is read from the catalogue row.
 */
const ASSEMBLERS = [{ file: `${D}/domain/src/reportQuery.ts`, fn: 'buildReportQuery' }];
const ASSEMBLER_SPLICES: Splice[] = [
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'params.length', sites: 1, from: 'the length of the parameter array: an integer, the n in `$n`' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'p(input.from)', sites: 1, from: 'the `$n` placeholder p() returned; the request value went to the parameter array' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'p(input.to)', sites: 1, from: 'the `$n` placeholder p() returned; the request value went to the parameter array' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'p(input.mode)', sites: 1, from: 'the `$n` placeholder p() returned; the request value went to the parameter array' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'p(input.status)', sites: 1, from: 'the `$n` placeholder p() returned; the request value went to the parameter array' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'p(input.ageing)', sites: 1, from: 'the `$n` placeholder p() returned; the request value went to the parameter array' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'p(input.po)', sites: 1, from: 'the `$n` placeholder p() returned; the request value went to the parameter array' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'v', sites: 9, from: 'the `$n` placeholder p() returned; the request value went to the parameter array' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: "where.join('\\n and ')", sites: 1, from: 'joins WHERE fragments that are themselves literals with placeholders' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'GROUP_MEASURES', sites: 2, from: 'a module constant' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'def.view_name', sites: 3, from: "the catalogue row's view_name; must match VIEW_NAME, then the statement goes through assertProjectionOnly" },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'whereSql', sites: 3, from: 'the WHERE fragments above, or the empty string' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'limit', sites: 3, from: 'Math.min(Math.max(1, Math.trunc(x)), MAX_LIMIT): a number, NaN at worst, which is a syntax error and not an injection' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'dims.join(\', \')', sites: 2, from: "GROUP_DIMENSIONS[groupBy], a map of literal column lists, reached only for a key in the report's group_by_keys" },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'dims[0]', sites: 1, from: 'the first entry of the same literal list' },
  { file: `${D}/domain/src/reportQuery.ts`, expr: 'def.default_order', sites: 1, from: "the catalogue row's default_order: read from rpt_report_catalogue, not from the request" },
];

/** Calls that hand the database something that is not a literal at the call. */
type NonLiteral = { file: string; arg: string; sites: number; why: string };
const FORWARD = 'a forwarding adapter, `(sql, params) => q(sql, params)`: it carries whatever statement its callee passes, and every callee is itself a census site';
const NON_LITERAL_CALLS: NonLiteral[] = [
  { file: `${D}/demo-api/routes/cfg.ts`, arg: 'sql#db1dfd45', sites: 3, why: FORWARD },
  { file: `${D}/demo-api/routes/com.ts`, arg: 'sql#db1dfd45', sites: 2, why: FORWARD },
  { file: `${D}/demo-api/routes/doc.ts`, arg: 'sql#db1dfd45', sites: 1, why: FORWARD },
  { file: `${D}/demo-api/routes/fin.ts`, arg: 'sql#db1dfd45', sites: 2, why: FORWARD },
  { file: `${D}/demo-api/routes/fin2.ts`, arg: 'sql#db1dfd45', sites: 3, why: FORWARD },
  { file: `${D}/demo-api/routes/ops.ts`, arg: 'sql#db1dfd45', sites: 1, why: FORWARD },
  { file: `${D}/domain/src/outboxProcessor.ts`, arg: 'sql#db1dfd45', sites: 2, why: "recordOutcome's parameter (both callers pass an UPDATE literal with no splice), and the driver end of the tenant session wrapper `(sql, params) => client.query(sql, params)`" },
  { file: `${D}/demo-api/server.ts`, arg: 'sql#db1dfd45', sites: 1, why: 'the driver end of asUser: `(sql, p) => c.query(sql, p)`; carries whatever the lanes pass' },
  { file: `${D}/demo-api/routes/rpt.ts`, arg: 'CATALOGUE_SQL#5e42daa0', sites: 1, why: 'a module constant, one literal with the CATALOGUE_COLUMNS splice listed above' },
  { file: `${D}/demo-api/routes/rpt.ts`, arg: 'ONE_REPORT_SQL#0f6f8d83', sites: 1, why: 'a module constant; the report key is the bound parameter $1' },
  { file: `${D}/demo-api/routes/rpt.ts`, arg: 'full#4460cffb', sites: 1, why: 'the head of `full ? <literal> : <literal>`, neither literal has a splice' },
  { file: `${D}/demo-api/routes/rpt.ts`, arg: 'built.sql#78f8747a', sites: 1, why: 'buildReportQuery\'s output; every interpolation inside it is listed in ASSEMBLER_SPLICES' },
];

/**
 * The SQL-executing packages imported anywhere under domestic/packages (tests included), and the non-test files that import each.
 * `pg` is the one driver: demo-api/server.ts opens the pool, outboxProcessor.ts opens its own client, authz.ts and routes/ops.ts and
 * routes/portal.ts name its type; ui-harness/server.mjs (a test-fixture server, outside the scanned files) opens a client and runs
 * its own literal statements plus the `(sql, params)` the spend-authorisation service hands it. `@kit/supabase` is the platform's Supabase
 * client, imported by packages/actions/spend-authorisations.actions.ts, which is outside the files this census scans: that file
 * hands the database whatever `(sql, params)` the service gives it, as one `rpc('exec_parameterised', ...)` call, so it is a
 * forwarding adapter and every statement it carries is built (and listed) in domain/src. Adding any other package that can run
 * SQL (knex, kysely, drizzle, prisma, postgres, an ORM) fails the driver test below until it is read and pinned here.
 */
const SQL_DRIVERS_IMPORTED: Array<{ pkg: string; sources: string[] }> = [
  { pkg: '@kit/supabase', sources: [`${D}/actions/spend-authorisations.actions.ts`] },
  { pkg: 'pg', sources: [`${D}/demo-api/routes/ops.ts`, `${D}/demo-api/routes/portal.ts`, `${D}/demo-api/server.ts`, `${D}/domain/src/authz.ts`, `${D}/domain/src/outboxProcessor.ts`, `${D}/ui-harness/server.mjs`, `${D}/ui-harness/tests/receivables-switch.spec.ts`] },
];
/** The SQL-executing packages domestic/package.json declares. */
const SQL_DRIVERS_DECLARED = ['pg'];

/* ───────────────────────────── half 2 · what the three web checks accept ───────────────────────────── */

type Tuple = [file: string, expr: string, sites: number, why: string];

/**
 * SERVER: spliced text that no request chooses. A column of a row the code just read, the signed-in user, the clock, a lookup
 * result. Read from the source, not proven by the test.
 */
const SERVER_SPLICES: Tuple[] = [
  ["charge-templates/_lib/server/template-inheritance.service.ts", "destinationCountry", 1, "resolved by a lookup in the countries table"],
  ["charge-templates/_lib/server/template-inheritance.service.ts", "originCountry", 1, "resolved by a lookup in the countries table"],
  ["invoices/_lib/server/line-item-actions.ts", "invoice.account_id", 1, "a column of the invoice row just read"],
  ["invoices/_lib/server/line-item-actions.ts", "user.id", 1, "the signed-in user, from enhanceAction"],
  ["my-rate-cards/_lib/server/my-rate-cards-actions.ts", "personalAccount.id", 3, "a row read from the database: the caller's personal account"],
  ["purchase-orders/_lib/server/po-assignable-vendors.ts", "today", 1, "the server clock"],
  ["purchase-orders/_lib/server/po-assignment-queries.ts", "today", 1, "the server clock"],
  ["purchase-orders/_lib/server/po-lsp-directory.ts", "today", 1, "the server clock"],
  ["rate-cards/_components/rate-card-version-history.tsx", "rootId", 2, "a column of the rate-card row just read"],
  ["rate-cards/_lib/server/rate-card-actions.ts", "personalAccount ? `,customer_account_id.eq.${personalAccount.id}` : ''", 1, "a row read from the database: the caller's personal account"],
  ["rate-cards/_lib/server/rate-card-actions.ts", "personalAccount.id", 2, "a row read from the database: the caller's personal account"],
  ["rate-cards/_lib/server/rate-card-actions.ts", "vendorRelationship!.id", 1, "a row read from the database (getVendorRelationship)"],
  ["rate-cards/_lib/server/rate-card-comparison-all-lanes.ts", "new Date().toISOString().split('T')[0]", 1, "the server clock"],
  ["rate-cards/_lib/server/rate-card-comparison-all-lanes.ts", "personalAccount ? `,customer_account_id.eq.${personalAccount.id}` : ''", 1, "a row read from the database: the caller's personal account"],
  ["rate-cards/_lib/server/rate-card-comparison-all-lanes.ts", "personalAccount.id", 1, "a row read from the database: the caller's personal account"],
  ["rate-cards/_lib/server/rate-card-comparison.ts", "new Date().toISOString().split('T')[0]", 1, "the server clock"],
  ["rate-cards/_lib/server/rate-card-comparison.ts", "personalAccount ? `,customer_account_id.eq.${personalAccount.id}` : ''", 1, "a row read from the database: the caller's personal account"],
  ["rate-cards/_lib/server/rate-card-comparison.ts", "personalAccount.id", 1, "a row read from the database: the caller's personal account"],
  ["rate-cards/_lib/server/rate-card-vendor-actions.ts", "personalAccount.id", 1, "a row read from the database: the caller's personal account"],
  ["rate-cards/_lib/server/rate-card-vendor-actions.ts", "today", 1, "the server clock"],
  ["rate-cards/_lib/server/rate-card-vendor-actions.ts", "userAccountIds.join(',')", 1, "ids read from the database"],
  ["rate-cards/_lib/server/rate-comparison-filters.ts", "filterToday", 1, "the server clock"],
  ["rate-cards/_lib/server/rate-comparison-filters.ts", "new Date().toISOString().split('T')[0]", 1, "the server clock"],
  ["rate-cards/_lib/server/rate-comparison-filters.ts", "personalAccount ? `,customer_account_id.eq.${personalAccount.id}` : ''", 1, "a row read from the database: the caller's personal account"],
  ["rate-cards/_lib/server/rate-comparison-filters.ts", "personalAccount.id", 1, "a row read from the database: the caller's personal account"],
  ["rate-cards/_lib/server/rate-comparison-filters.ts", "selectableToday", 1, "the server clock"],
  ["shipments/[shipmentId]/_lib/server/shipment-comment-actions.ts", "linkedPoIds.join(',')", 1, "ids read from the database"],
  ["shipments/_lib/server/shipment-scope.ts", "relationshipIds.join(',')", 1, "ids read from the database"],
];

/** ZOD: an id the action boundary has already checked with z.string().uuid(), so it carries no comma and no parenthesis. */
const ZOD_SPLICES: Tuple[] = [
  ["charge-templates/_lib/server/charge-template-actions.ts", "id", 2, "z.string().uuid() on DeleteChargeTemplateSchema"],
  ["invoices/_lib/server/line-item-actions.ts", "data.accountId", 1, "z.string().uuid() on GetActivitiesSchema"],
  ["shipments/[shipmentId]/_lib/server/shipment-comment-actions.ts", "shipmentId", 2, "z.string().uuid() on FetchShipmentCommentsSchema"],
];

/**
 * UNTRACED: an argument of a function in a module that is not `use server`. It is probably fed a database-resolved id by a page,
 * but the callers were NOT traced here, so this is neither claimed safe nor claimed open. UNVERIFIED.
 */
const UNTRACED_SPLICES: Tuple[] = [
  ["charge-templates/_lib/server/rate-card-impact.service.ts", "templateId", 2, "an argument of a function in a module that is not use-server; its callers were not traced"],
  ["rate-cards/_lib/server/exchange-rate-service.ts", "date", 4, "an argument of a function in a module that is not use-server; its callers were not traced"],
  ["shipments/_lib/server/shipment-email-allowlist.ts", "accountId", 2, "an argument of a function in a module that is not use-server; its callers were not traced"],
  ["shipments/_lib/server/shipment-scope.ts", "accountId", 6, "an argument of a function in a module that is not use-server; its callers were not traced"],
];

/**
 * OPEN: request input spliced into a PostgREST filter string with no escaping and no validation in between. There are none, and
 * the list must stay empty: a new one is fixed by passing the value as a builder argument (.eq / .in / .ilike, with an id checked
 * first) or through the helper in apps/web/lib/postgrest-filter.ts, not by listing it here.
 */
const OPEN_REQUEST_SPLICES: Tuple[] = [
];

/**
 * BOUND: a composed string in a VALUE position of `.eq/.neq/.gt/.gte/.lt/.lte/.is/.like/.ilike/.in/...`: `.ilike('col', `%${x}%`)`. The
 * client sends it as the operand of that one column filter, so "," and "(" are data and no condition can be added. What request text
 * can still do is act as a LIKE wildcard ("%" and "_") inside the pattern: a wider match on the one column, not a new predicate.
 * That reading of the client is from its documented behaviour; the package is not installed here, so it is UNVERIFIED against the
 * pinned version's source. Listed so a composed string cannot appear in one of these methods unseen.
 */
const BOUND_VALUE_SPLICES: Tuple[] = [
  ["purchase-orders/_lib/server/po-queries.ts", "filters.store", 1, "the value of .ilike('store_name', ...): free text from the PO list filter, one operand of one filter"],
  ["purchase-orders/_lib/server/po-queries.ts", "filters.country", 1, "the value of .ilike('country', ...): free text from the PO list filter, one operand of one filter"],
  ["purchase-orders/_lib/server/po-queries.ts", "filters.search", 1, "the value of .ilike('po_number', ...): free text from the PO list search box, one operand of one filter"],
  ["purchase-orders/_lib/server/po-queries.ts", "filters.dateTo", 1, "the value of .lte('created_at', ...): a date string with a time suffix, one operand of one filter"],
  ["purchase-orders/_lib/server/po-queries.ts", "query", 1, "the value of .ilike('po_number', ...): free text from the shipment-link search box, one operand of one filter"],
  ["rate-cards/_lib/rate-card-id-generator.ts", "prefix", 2, "the value of .like('rate_card_id', `${prefix}-%`): one operand of one filter, so it adds no condition. The prefix is `${type}-${accountCode}-${dateStr}` (line 89) and `VRC-${vendorCode}-${customerCode}-${dateStr}` (line 125). `accountCode` is a parameter of getNextSequence and its callers' slugs were NOT traced; createAccountCode (line 53) keeps the first hyphen part, upper-cases and cuts to 10 characters but does not strip '%' or '_', so what a slug can put in the pattern is UNVERIFIED (at worst a LIKE wildcard in this one filter)"],
  ["rate-cards/_lib/server/rate-card-partner-actions.ts", "filters.search", 1, "the value of .ilike('rate_card_name', ...): free text from the rate-card search box, one operand of one filter"],
  ["rate-cards/_lib/server/rate-card-vendor-actions.ts", "filters.search", 2, "the value of .ilike('rate_card_name', ...): free text from the rate-card search box, one operand of one filter"],
  ["shipments/_lib/server/shipment-queries.ts", "destinationFilter.trim()", 1, "the value of .ilike('destination_location', ...): free text from the shipment list filter, one operand of one filter"],
];

/**
 * A raw builder position (`.select`, `.order`, `.not`, `.filter`, `.and`) whose argument is a variable or call, not a literal.
 * `arg` is `method#position(text)`. Each says where the string comes from; none is built from request input.
 */
const NON_LITERAL_RAW: Array<{ file: string; arg: string; sites: number; why: string }> = [
  { file: 'rate-cards/_lib/server/rate-card-actions.ts', arg: 'select#0(selectString as any#571b3e20', sites: 1, why: 'a ternary of two template literals with no splice (read at line 539), picked by a boolean' },
  { file: 'rate-cards/_lib/server/rate-card-vendor-actions.ts', arg: 'select#0(RATE_CARD_SELECT#2a39979a', sites: 2, why: 'a const local to getRateCardsWithVendorInfo (declared at line 665, inside the function that runs from line 629 to 1070; NOT a module constant): one template literal with no splice, read at lines 826 and 1010' },
  { file: 'shipments/_lib/server/hierarchy-queries.ts', arg: 'select#0(HBL_SELECT_FIELDS#a75308de', sites: 2, why: 'a module constant: one string literal' },
  { file: 'shipments/_lib/server/export-actions.ts', arg: 'select#0([#e8cf6f58', sites: 1, why: "an array of column-name literals joined with ', ' (the select of buildQuery, read at lines 276-306): no splice" },
  { file: 'shipments/_lib/server/shipment-queries.ts', arg: 'order#0(sortBy#7b6d085e', sites: 1, why: "sortBy is typed 'eta' | 'etd' | 'at_risk' and this call sits inside `if (sortBy === 'eta' || sortBy === 'etd')`" },
];

/** `.or(x)` with a variable or call for an argument: the string is assembled elsewhere, from templates this census lists. */
const NON_LITERAL_OR: Array<{ file: string; arg: string; sites: number; why: string }> = [
  { file: 'charge-templates/_lib/server/template-inheritance.service.ts', arg: "originFilters.join('#8989ab9e", sites: 1, why: 'joins the origin templates listed for this file' },
  { file: 'charge-templates/_lib/server/template-inheritance.service.ts', arg: "destFilters.join('#b7cde5b6", sites: 1, why: 'joins the destination templates listed for this file' },
  { file: 'purchase-orders/_lib/server/po-assignment-queries.ts', arg: '[#0ef9d0eb', sites: 1, why: 'an array of the two templates for this file (both splices go through the escaping helper), joined with a comma' },
  { file: 'shipments/[shipmentId]/_lib/server/shipment-comment-actions.ts', arg: 'orFilter#f396463f', sites: 1, why: 'the two templates listed for this file' },
  { file: 'shipments/_lib/server/shipment-queries.ts', arg: 'scope#ca7cfb34', sites: 3, why: 'shipmentScopeOr(), whose templates are listed under shipment-scope.ts' },
  { file: 'shipments/_lib/server/shipment-queries.ts', arg: 'shipmentScopeOr(accountId#e7b5eecb', sites: 1, why: 'shipmentScopeOr(), whose templates are listed under shipment-scope.ts' },
];

/** `.from(x)` and `.rpc(x)` whose argument is a variable. */
const NON_LITERAL_TARGETS: Array<{ file: string; arg: string; sites: number; why: string }> = [
  { file: 'charge-templates/_lib/server/charge-template-actions.ts', arg: 'from(table#268f1906', sites: 5, why: "`table` is destructured from lists of `{ table: '...' as const, ... }` literals (locationJunctions, locationJunctionUpdates)" },
];

/* ───────────────────────────── reading the three areas ───────────────────────────── */

const read = (f: string): string => readFileSync(join(REPO, f), 'utf8');
const relWeb = (f: string): string => f.slice('apps/web/app/home/[account]/'.length);

/** Line ranges of the assembler functions, so their literals are held to the stricter table. */
function assemblerRange(file: string, src: string): [number, number] | null {
  const a = ASSEMBLERS.find((x) => x.file === file);
  if (!a) return null;
  const start = src.search(new RegExp(String.raw`^(?:export )?function ${a.fn}\b`, 'm'));
  if (start < 0) return null;
  const end = src.indexOf('\n}\n', start);
  return [start, end < 0 ? src.length : end];
}

type Found = { key: string; where: string };

const domesticSources = new Map(DOMESTIC_FILES.map((f) => [f, read(f)] as const));
const sqlSites = [...domesticSources].flatMap(([f, src]) => sqlSitesOf(f, src));
const assemblerFound: Found[] = [];
const sqlFound: Found[] = [];
for (const [f, src] of domesticSources) {
  const range = assemblerRange(f, src);
  if (range) {
    for (const l of literalsOf(src)) {
      if (l.start < range[0] || l.start > range[1]) continue;
      for (const e of l.exprs) assemblerFound.push({ key: `${f}|${e}`, where: `${f}:${lineOf(src, l.start)}` });
    }
  }
}
for (const s of sqlSites) {
  const src = domesticSources.get(s.file)!;
  const range = assemblerRange(s.file, src);
  const inAssembler = range !== null && s.start >= range[0] && s.start <= range[1];
  if (inAssembler) continue;
  for (const e of s.splices) sqlFound.push({ key: `${s.file}|${e}`, where: `${s.file}:${s.line}` });
}
const callFound: Found[] = [...domesticSources].flatMap(([f, src]) => nonLiteralCallsOf(f, src)).map((c) => ({ key: `${c.file}|${c.arg}#${c.fp}`, where: `${c.file}:${c.line}` }));

const webSources = new Map(WEB_FILES.map((f) => [f, read(f)] as const));
const filterSites = [...webSources].flatMap(([f, src]) => filterSitesOf(relWeb(f), src));
const composed = [...webSources].flatMap(([f, src]) => composedArgsOf(relWeb(f), src).map((c) => ({ ...c, file: relWeb(f) })));
const toFound = (c: { file: string; expr: string; line: number }): Found => ({ key: `${c.file}|${c.expr}`, where: `${c.file}:${c.line}` });
// a template that reads as a filter is read by filterSitesOf; the rest of what sits in a raw builder position joins it here
const filterFound: Found[] = [
  ...filterSites.flatMap((s) => s.splices.map((e) => ({ key: `${s.file}|${e}`, where: `${s.file}:${s.line}` }))),
  ...composed.filter((c) => c.cls === 'raw').map(toFound),
];
const boundFound: Found[] = composed.filter((c) => c.cls === 'bound').map(toFound);
const rawBareFound: Found[] = [...webSources].flatMap(([f, src]) => nonLiteralRawOf(relWeb(f), src)).map((c) => ({ key: `${c.file}|${c.arg}#${c.fp}`, where: `${c.file}:${c.line}` }));
const orFound: Found[] = [...webSources].flatMap(([f, src]) => nonLiteralOrOf(relWeb(f), src)).map((c) => ({ key: `${c.file}|${c.arg}#${c.fp}`, where: `${c.file}:${c.line}` }));
const targetFound: Found[] = [...webSources].flatMap(([f, src]) => nonLiteralTargetsOf(relWeb(f), src)).map((c) => ({ key: `${c.file}|${c.arg}#${c.fp}`, where: `${c.file}:${c.line}` }));

/**
 * Compare what the scan found with what is listed. `unlisted` are findings with no entry (or more than the entry's count): the
 * census fails on these. `stale` are entries that no longer match what the code holds (or hold more than the code does): the
 * census fails on these too, so a list cannot outlive the code it described.
 */
type Entry = { file: string; expr: string | RegExp; sites: number };
function reconcile(found: Found[], entries: Entry[]): { unlisted: string[]; stale: string[] } {
  const used = new Array<number>(entries.length).fill(0);
  const unlisted: string[] = [];
  for (const f of found) {
    const bar = f.key.indexOf('|');
    const file = f.key.slice(0, bar);
    const expr = f.key.slice(bar + 1);
    const at = entries.findIndex((e, i) => e.file === file && (typeof e.expr === 'string' ? e.expr === expr : e.expr.test(expr)) && used[i]! < e.sites);
    if (at < 0) unlisted.push(`${f.where}  ${expr}`);
    else used[at] = used[at]! + 1;
  }
  const stale = entries.flatMap((e, i) => (used[i] === e.sites ? [] : [`${e.file}  ${String(e.expr)}  listed ${e.sites}, found ${used[i]}`]));
  return { unlisted, stale };
}

const asEntries = (t: Tuple[]) => t.map(([file, expr, sites]) => ({ file, expr, sites }));
const classes: Array<[string, Tuple[]]> = [['server', SERVER_SPLICES], ['zod', ZOD_SPLICES], ['untraced', UNTRACED_SPLICES], ['open', OPEN_REQUEST_SPLICES]];

/**
 * ESCAPED: a splice that is exactly one call to the shared helper, `${filterValue(x)}`, `${filterContains(x)}` or `${filterUuid(x)}`,
 * in a file that imports that name from the helper module. The helper quotes and escapes the value (or refuses a non-uuid), so it
 * is one operand and cannot add a condition; its own tests are apps/web/lib/__tests__/postgrest-filter.test.ts. Anything around the
 * call (`${filterContains(x) + y}`, `${x || filterUuid(y)}`) is not a single call and is not ESCAPED.
 */
const HELPER_MODULE = '~/lib/postgrest-filter';
const HELPER_FNS = ['filterValue', 'filterContains', 'filterUuid'] as const;
const HELPER_CALL = new RegExp(String.raw`^(${HELPER_FNS.join('|')})\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)$`);
function importsHelper(src: string, fn: string): boolean {
  const re = new RegExp(String.raw`^import\s*\{([^}]*)\}\s*from\s*['"]${escapeRe(HELPER_MODULE)}['"];?\s*$`, 'm');
  const m = re.exec(src);
  return m !== null && m[1]!.split(',').map((x) => x.trim()).includes(fn);
}
const isEscaped = (f: Found, src: string | undefined): boolean => {
  const m = HELPER_CALL.exec(f.key.slice(f.key.indexOf('|') + 1));
  return m !== null && src !== undefined && importsHelper(src, m[1]!);
};
/**
 * A quoting helper only protects a value that is the whole operand: `col.op.${filterValue(x)}` followed by ",", ")" or the end of
 * the string. PostgREST reads a value as quoted only when it starts with `"` and its closing quote is followed by "," or ")", so
 * `%${filterValue(x)}%` or `"${filterContains(x)}"` would be read unquoted again. `filterUuid` returns a bare uuid, safe anywhere.
 */
function misplacedHelperCalls(src: string): number[] {
  const bad: number[] = [];
  const re = /\$\{\s*(?:filterValue|filterContains)\(/g;
  for (let m = re.exec(src); m; m = re.exec(src)) {
    let depth = 0;
    let j = m.index + m[0].length - 1;
    for (; j < src.length; j++) {
      if (src[j] === '(') depth++;
      else if (src[j] === ')' && --depth === 0) break;
    }
    let k = j + 1;
    while (src[k] === ' ') k++;
    const before = /(?:^|[^\w$])[a-z_][a-z0-9_.]*\.(?:not\.)?[a-z]+\.$/.test(src.slice(Math.max(0, m.index - 80), m.index));
    const after = src[k] === '}' && [',', ')', '`'].includes(src[k + 1] ?? '');
    if (!before || !after) bad.push(m.index);
  }
  return bad;
}
const webSrcByRel = new Map([...webSources].map(([f, src]) => [relWeb(f), src] as const));
const escapedFound = filterFound.filter((f) => isEscaped(f, webSrcByRel.get(f.key.slice(0, f.key.indexOf('|')))));
const classifiedFound = filterFound.filter((f) => !escapedFound.includes(f));
const webEntries: Entry[] = classes.flatMap(([, t]) => asEntries(t));

if (process.env.CENSUS_PRINT) {
  const out: string[] = [];
  for (const s of sqlSites) out.push(`SQL    ${s.file.replace('domestic/packages/', '')}:${s.line} ${s.kind} ${s.splices.length ? '[' + s.splices.join(' ; ') + ']' : '(constant text)'}`);
  const tally = new Map<string, number>();
  for (const f of assemblerFound) tally.set(f.key.slice(f.key.indexOf('|') + 1), (tally.get(f.key.slice(f.key.indexOf('|') + 1)) ?? 0) + 1);
  for (const [k, n] of tally) out.push(`ASSEMBLER ${n} x ${k}`);
  for (const [k, t] of classes) out.push(`WEB    ${k}: ${t.length} entries, ${t.reduce((n, e) => n + e[2], 0)} splices`);
  out.push(`WEB    escaped: ${escapedFound.length} splices through the helper`);
  out.push(`TOTAL  sql literals=${sqlSites.length} spliced=${sqlSites.filter((s) => s.splices.length).length} files=${new Set(sqlSites.map((s) => s.file)).size}; web filter templates=${filterSites.length} splices=${filterFound.length} files=${new Set(filterSites.map((s) => s.file)).size}`);
  out.push(`COMPOSED builder args: raw=${composed.filter((c) => c.cls === 'raw').length} bound=${composed.filter((c) => c.cls === 'bound').length} bare-variable raw positions=${rawBareFound.length}`);
  for (const [k, list] of [['CALL', callFound], ['OR', orFound], ['TARGET', targetFound], ['RAW', rawBareFound]] as Array<[string, Found[]]>) for (const f of list) out.push(`${k}   ${f.key}  (${f.where})`);
  console.log(out.join('\n'));
}

/* ───────────────────────────── the checks ───────────────────────────── */

const REQUEST_NAMES = /\b(?:req|request|body|searchParams|url|payload|formData|input)\b/;

describe('TRZ-096 · SQL text in packages/domain/src and packages/demo-api: nothing spliced into it is request input', () => {
  it('the scan reads the packages and finds the construction sites (a scan that found nothing would prove nothing)', () => {
    expect(DOMESTIC_FILES.length, 'domain/src and demo-api sources').toBeGreaterThan(40);
    expect(sqlSites.length, 'string or template literals that read as SQL').toBeGreaterThanOrEqual(340);
    expect(new Set(sqlSites.map((s) => s.file)).size, 'files that hold one').toBeGreaterThanOrEqual(25);
    expect(sqlSites.filter((s) => s.splices.length > 0).length, 'sites with a splice').toBeGreaterThanOrEqual(10);
    const at = (f: string) => sqlSites.filter((s) => s.file === `${D}/${f}`);
    expect(at('demo-api/routes/ops.ts').length, 'the ops lane').toBeGreaterThanOrEqual(30);
    expect(at('domain/src/rateCardService.ts').length, 'the rate-card service').toBeGreaterThanOrEqual(30);
    expect(assemblerFound.length, 'the report assembler\'s interpolations').toBeGreaterThanOrEqual(15);
  });

  it('every splice into SQL text is listed, with where its text comes from', () => {
    const { unlisted } = reconcile(sqlFound, SQL_SPLICES);
    expect(unlisted, 'an expression spliced into SQL text. Pass the value as a bound parameter ($1, $2 ...) instead; if it is an identifier or a fixed fragment, list it in SQL_SPLICES with where it comes from').toEqual([]);
  });

  it('every interpolation in the report assembler is listed', () => {
    const { unlisted } = reconcile(assemblerFound, ASSEMBLER_SPLICES);
    expect(unlisted, 'a new interpolation in buildReportQuery').toEqual([]);
  });

  it('every call that gives the database a query that is not a literal is listed', () => {
    const { unlisted } = reconcile(callFound, NON_LITERAL_CALLS.map((c) => ({ file: c.file, expr: c.arg, sites: c.sites })));
    expect(unlisted, 'a query assembled in a variable and passed to q() / run() / .query()').toEqual([]);
  });

  it('no entry outlives the code it described', () => {
    expect(reconcile(sqlFound, SQL_SPLICES).stale).toEqual([]);
    expect(reconcile(assemblerFound, ASSEMBLER_SPLICES).stale).toEqual([]);
    expect(reconcile(callFound, NON_LITERAL_CALLS.map((c) => ({ file: c.file, expr: c.arg, sites: c.sites }))).stale).toEqual([]);
  });

  it('no SQL driver, query builder or ORM is imported under domestic/packages beyond the pinned ones, and no import is hidden in a variable', () => {
    expect(DOMESTIC_ALL_FILES.length, 'every code file under domestic/packages').toBeGreaterThan(150);
    const importers = new Map<string, string[]>();
    const hidden: string[] = [];
    for (const f of DOMESTIC_ALL_FILES) {
      const r = importsOf(read(f));
      for (const pkg of r.packages) if (SQL_PACKAGE.test(pkg)) importers.set(pkg, [...(importers.get(pkg) ?? []), f]);
      if (r.dynamic > 0) hidden.push(f);
    }
    expect(importers.get('pg')?.length ?? 0, 'the scan finds the driver that is there (a scan that found nothing would prove nothing)').toBeGreaterThan(5);
    expect([...importers.keys()].sort(), 'a package that can run SQL is imported: read how it is called, then pin it in SQL_DRIVERS_IMPORTED').toEqual(SQL_DRIVERS_IMPORTED.map((d) => d.pkg).sort());
    for (const d of SQL_DRIVERS_IMPORTED) {
      expect([...new Set(importers.get(d.pkg)!)].filter((f) => !/\.test\.[mc]?[tj]sx?$/.test(f)).sort(), `non-test importers of ${d.pkg}`).toEqual(d.sources);
    }
    expect(hidden, 'import(x) or require(x) with a specifier that is not a literal').toEqual([]);
    const pkg = JSON.parse(readFileSync(join(DOMESTIC, 'package.json'), 'utf8')) as { dependencies?: object; devDependencies?: object };
    expect(Object.keys({ ...pkg.dependencies, ...pkg.devDependencies }).filter((n) => SQL_PACKAGE.test(n)).sort(), 'declared in domestic/package.json').toEqual(SQL_DRIVERS_DECLARED);
  });

  it('no listed splice is shaped like request input', () => {
    // `p(input.x)` is the report assembler's placeholder helper: the request value goes to the parameter array, `$n` is spliced.
    const named = [...SQL_SPLICES, ...ASSEMBLER_SPLICES].filter((e) => typeof e.expr === 'string' && !/^p\(/.test(e.expr));
    expect(named.filter((e) => REQUEST_NAMES.test(String(e.expr))).map((e) => `${e.file} ${String(e.expr)}`)).toEqual([]);
  });
});

describe('TRZ-096 · apps/web/app/home/[account]: no SQL text, and every filter string is classified', () => {
  it('the scan reads the app and finds the filter-string sites (a scan that found nothing would prove nothing)', () => {
    expect(WEB_FILES.length, 'ts and tsx sources under [account]').toBeGreaterThan(400);
    expect(filterSites.length, 'templates that read as a PostgREST filter and splice something').toBeGreaterThanOrEqual(75);
    expect(new Set(filterSites.map((s) => s.file)).size, 'files that hold one').toBeGreaterThanOrEqual(25);
    expect(escapedFound.length, 'splices that go through the escaping helper (the scan must see them, or it proves nothing)').toBeGreaterThanOrEqual(60);
  });

  it('no SQL text and no database driver: the data layer is the Supabase builder', () => {
    const SQL_IN_WEB = [
      /\bfrom\s+['"](?:pg|postgres|pg-promise|@neondatabase\/[\w-]+|knex|kysely|drizzle-orm[\w/-]*|@prisma\/client|mysql2?|better-sqlite3)['"]/,
      /(?<![\w$.\-])sql\s*`/,                 // a tagged sql`...` template
      /\$(?:queryRaw|executeRaw)(?:Unsafe)?\b/,
      /\.unsafe\(/,
      /\.query\(\s*[`'"]\s*(?:select|insert|update|delete|with)\b/i,
    ];
    const hits: string[] = [];
    for (const [f, src] of webSources) {
      const code = src.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, ' ')).replace(/^[ \t]*\/\/.*$/gm, (m) => ' '.repeat(m.length));
      for (const re of SQL_IN_WEB) if (re.test(code)) hits.push(`${f} ${String(re)}`);
    }
    expect(hits).toEqual([]);
    // the one .sql file is text on disk: nothing in the app reads or imports it, so nothing builds it
    expect(WEB_SQL_FILES.map(relWeb)).toEqual(['invoices/_lib/server/invoice-fixes.sql']);
    expect([...webSources].filter(([, src]) => src.includes('invoice-fixes')).map(([f]) => f)).toEqual([]);
  });

  it('every table and function name passed to the builder is a literal or listed', () => {
    const { unlisted, stale } = reconcile(targetFound, NON_LITERAL_TARGETS.map((c) => ({ file: c.file, expr: c.arg, sites: c.sites })));
    expect(unlisted, 'a table or RPC name held in a variable').toEqual([]);
    expect(stale).toEqual([]);
  });

  it('every composed string in a builder argument is listed (concatenation, a select, an order, a .filter value, a bound value)', () => {
    const bound = reconcile(boundFound, asEntries(BOUND_VALUE_SPLICES));
    expect(bound.unlisted, 'a composed string in the value position of .eq/.ilike/.in/...: list it in BOUND_VALUE_SPLICES, or pass the value as its own argument').toEqual([]);
    expect(bound.stale).toEqual([]);
    const bare = reconcile(rawBareFound, NON_LITERAL_RAW.map((c) => ({ file: c.file, expr: c.arg, sites: c.sites })));
    expect(bare.unlisted, 'a .select/.order/.not/.filter/.and argument held in a variable').toEqual([]);
    expect(bare.stale).toEqual([]);
  });

  it('every .or(x) whose argument is built elsewhere is listed', () => {
    const { unlisted, stale } = reconcile(orFound, NON_LITERAL_OR.map((c) => ({ file: c.file, expr: c.arg, sites: c.sites })));
    expect(unlisted, 'an .or() argument assembled in a variable').toEqual([]);
    expect(stale).toEqual([]);
  });

  it('every value spliced into a filter string is classified: escaped, server, zod or untraced (and none is OPEN)', () => {
    const { unlisted } = reconcile(classifiedFound, webEntries);
    expect(unlisted, 'a value spliced into a PostgREST filter string. Pass it as a builder argument (.eq / .in / .ilike) or validate it first; if it really is server-side, list it in SERVER_SPLICES').toEqual([]);
  });

  it('no entry outlives the code it described (an OPEN entry is deleted when its splice is fixed)', () => {
    expect(reconcile(classifiedFound, webEntries).stale).toEqual([]);
  });

  it('no request input is spliced into a filter string unescaped: the OPEN list is empty', () => {
    expect(OPEN_REQUEST_SPLICES).toEqual([]);
  });

  it('every quoting helper call is the whole operand of its condition', () => {
    const bad = [...webSources].flatMap(([f, src]) => misplacedHelperCalls(src).map((at) => `${relWeb(f)}:${lineOf(src, at)}`));
    expect(bad, 'a filterValue/filterContains call with text around it inside the operand: the quotes no longer protect it').toEqual([]);
    expect([...webSources].reduce((n, [, src]) => n + (src.match(/\$\{\s*(?:filterValue|filterContains)\(/g) ?? []).length, 0)).toBeGreaterThan(20);
  });

  it('the helper module exists and exports every function the ESCAPED rule accepts', () => {
    const helper = read('apps/web/lib/postgrest-filter.ts');
    for (const fn of HELPER_FNS) expect(new RegExp(String.raw`^export function ${fn}\(`, 'm').test(helper), fn).toBe(true);
  });

  it('every entry says why, and a server or zod entry is not shaped like request input', () => {
    for (const [name, t] of [...classes, ['bound', BOUND_VALUE_SPLICES] as [string, Tuple[]]]) for (const e of t) expect(e[3].length, `${name}: ${e[0]} ${e[1]}`).toBeGreaterThan(10);
    const shaped = [...SERVER_SPLICES, ...ZOD_SPLICES].filter((e) => /\b(?:search|searchTerm|term|query|filters?\.\w+|raw|normalizedCode)\b/.test(e[1]));
    expect(shaped.map((e) => `${e[0]} ${e[1]}`), 'free text cannot be called server-side').toEqual([]);
  });
});

describe('TRZ-096 · the census can tell a safe construction from an unsafe one', () => {
  const sqlOf = (code: string) => sqlSitesOf('x.ts', code);

  it.each([
    ['a template that splices a value into a WHERE', 'await q(`select * from public.t where id = \'${id}\'`);'],
    ['a template that splices a request field', 'await q(`delete from public.t where name = \'${body.name}\'`);'],
    ['an UPDATE that splices a column name', 'await q(`update public.t set ${col} = $2 where id = $1`, [id, v]);'],
    ['a plain string joined to a variable with +', "await q('select * from public.t where a = ' + a, []);"],
    ['an operand joined after a SQL string', "const s = 'select a from public.t where b = ' + b + ' limit 1';"],
    ['a splice nested inside another splice', 'await q(`select * from public.t where a in (${ids.map((i) => `\'${i}\'`).join(\',\')})`);'],
    ['a splice after a regex literal that holds a quote', 'const r = /"/g; await q(`select * from public.t where a = ${x}`);'],
  ])('flags a splice: %s', (_name, code) => {
    const found = sqlOf(code);
    expect(found.length).toBeGreaterThanOrEqual(1);
    expect(found.some((s) => s.splices.length > 0)).toBe(true);
  });

  it.each([
    ['a constant statement with bound parameters', 'await q(`select * from public.t where id = $1 and a = $2`, [id, a]);'],
    ['a comment that quotes the unsafe form', '// await q(`select * from public.t where id = ${id}`);'],
    ['a block comment that quotes the unsafe form', '/* run(`delete from public.t where id = ${id}`) */'],
    ['a message that merely uses the word', 'throw new Error(`Cannot ${verb} that row`);'],
  ])('finds no splice in: %s', (_name, code) => {
    expect(sqlOf(code).filter((s) => s.splices.length > 0)).toHaveLength(0);
  });

  it('reads a constant statement as a site (so a silent scan is distinguishable from an empty one)', () => {
    const found = sqlOf('await q(`select * from public.t where id = $1`, [id]);');
    expect(found).toHaveLength(1);
    expect(found[0]!.splices).toEqual([]);
  });

  it.each([
    ['q(sql, params)', 'await q(sql, params);', 'sql'],
    ['run(built.sql, built.params)', 'const r = await run(built.sql, built.params);', 'built.sql'],
    ['.query(text)', 'await client.query(text);', 'text'],
    ['q on its own line', 'await q(\n  stmt,\n  [id]);', 'stmt'],
    ['a literal joined to a variable', "await q('select ' + cols + ' from public.t');", "'... + ..."],
    ['a template joined to a variable', 'await run(`select ` + cols);', "`... + ..."],
  ])('flags a query that is not a literal at the call: %s', (_name, code, arg) => {
    expect(nonLiteralCallsOf('x.ts', code).map((c) => c.arg)).toEqual([arg]);
  });

  it.each([
    ['a literal', 'await q(`select 1`);'],
    ['a literal after a line break', 'await q(\n  `select 1`);'],
    ['a spread of arguments', 'await q(...args);'],
    ['a function head', 'async function run(sql: string, params: unknown[]) {'],
    ['a doc comment', '/** use `q(...)` to count */'],
  ])('does not flag a call that passes a literal, or something that is not a call: %s', (_name, code) => {
    expect(nonLiteralCallsOf('x.ts', code)).toHaveLength(0);
  });

  it.each([
    ['a value in an ilike', 'q = q.or(`name.ilike.%${search}%,code.ilike.%${search}%`);', 'search'],
    ['an id in an eq', 'q.or(`account_id.eq.${accountId},vendor_account_id.eq.${accountId}`)', 'accountId'],
    ['an and() group', 'q.or(`and(account_id.eq.${id},kind.is.null)`)', 'id'],
  ])('flags a value spliced into a filter string: %s', (_name, code, expr) => {
    const found = filterSitesOf('x.ts', code);
    expect(found).toHaveLength(1);
    expect(found[0]!.splices).toContain(expr);
  });

  it('flags an .or() built in a variable, and ignores zod\'s .or()', () => {
    expect(nonLiteralOrOf('x.ts', 'q.or(orFilter)').map((c) => c.arg)).toEqual(['orFilter']);
    expect(nonLiteralOrOf('x.ts', "z.string().url().optional().or(z.literal(''))")).toHaveLength(0);
    expect(nonLiteralOrOf('x.ts', 'q.or(`a.eq.1,b.eq.2`)')).toHaveLength(0);
  });

  it('flags a table name held in a variable, and ignores Array.from', () => {
    expect(nonLiteralTargetsOf('x.ts', 'await client.from(table).delete()').map((c) => c.arg)).toEqual(['from(table']);
    expect(nonLiteralTargetsOf('x.ts', "await client.from('accounts').select('id')")).toHaveLength(0);
    expect(nonLiteralTargetsOf('x.ts', 'const a = Array.from(set); const b = Buffer.from(x);')).toHaveLength(0);
  });

  it.each([
    ['a multi-literal chain with a request field in the middle', "const s = 'select 1 from t where ' + \"x='\" + body.x + \"'\";", '+ body.x'],
    ['a chain split across lines', "const s = 'select a from t ' +\n  'where id = ' + id;", '+ id'],
    ['a SQL keyword only visible across the chain', "const s = 'select ' + cols + ' from public.t';", '+ cols'],
    ['a template joined to an operand', 'const s = `select a from t where ` + w;', '+ w'],
    ['an operand that is a call', "const s = 'select a from t where a = ' + fmt(a, b) + ' limit 1';", '+ fmt(a, b)'],
    ['an operand on the left of the literal', "const s = pre + 'select a from public.t';", '+ pre'],
  ])('flags a concatenated SQL string: %s', (_name, code, splice) => {
    const found = sqlOf(code).flatMap((s) => s.splices);
    expect(found.length).toBeGreaterThanOrEqual(1);
    expect(found).toContain(splice);
  });

  it.each([
    ['literals joined only to literals', "const s = 'select a ' + 'from public.t ' + \"where id = $1\";"],
    ['a number in a sum next to unrelated text', "const n = a + 1; const s = 'select a from public.t where id = $1';"],
    ['two statements on separate lines', "const a = 'select a from public.t where id = $1';\nconst b = x + y;"],
  ])('does not invent a splice: %s', (_name, code) => {
    expect(sqlOf(code).flatMap((s) => s.splices)).toEqual([]);
  });

  it.each([
    ['a bare query(variable)', 'await query(s);', 's'],
    ['a bare query(built.sql)', 'await query(built.sql, built.params);', 'built.sql'],
    ['a .execute(variable)', 'await db.execute(stmt);', 'stmt'],
    ['a ternary that starts with a variable', 'await q(\n full\n ? `select 1`\n : `select 2`,\n [id]);', 'full'],
    ['a template with a splice that does not read as SQL', 'await q(`${verb} public.t`, []);', '`...${...}`'],
    ['a multi-line concatenation', "await query('select a from t ' +\n  'where id = ' + id);", "'... + ..."],
  ])('flags a query call: %s', (_name, code, arg) => {
    expect(nonLiteralCallsOf('x.ts', code).map((c) => c.arg)).toEqual([arg]);
  });

  it('does not flag RegExp.exec or a typed parameter named query', () => {
    expect(nonLiteralCallsOf('x.ts', 'const m = /^a/.exec(path);')).toHaveLength(0);
    expect(nonLiteralCallsOf('x.ts', 'async function f(query: Rows, id: string) { return 1; }')).toHaveLength(0);
    expect(nonLiteralCallsOf('x.ts', 'function query(sql: string): void {}')).toHaveLength(0);
  });

  const composedOf = (code: string) => composedArgsOf('x.ts', code).map((c) => `${c.cls} ${c.method} ${c.expr}`);

  it.each([
    ['a concatenation into .or', "q.or('name.ilike.%' + search + '%')", ['raw concat + search']],
    ['a concatenation into .or over several literals', "q.or('a.eq.' + a + ',b.eq.' + b)", ['raw concat + a', 'raw concat + b']],
    ['a concatenation passed through a variable', "const f = 'name.ilike.%' + search + '%'; q.or(f);", ['raw concat + search']],
    ['a .filter value with a template', "q.filter('id', 'in', `(${x})`)", ['raw filter x']],
    ['a .not value with a template', "q.not('id', 'in', `(${x})`)", ['raw not x']],
    ['a .select template', 'q.select(`${cols}`)', ['raw select cols']],
    ['a .select concatenation', "q.select('id, ' + cols)", ['raw select + cols']],
    ['an .order template', 'q.order(`${col}.asc`)', ['raw order col']],
    ['an .and group built by concatenation', "q.and('a.eq.' + a)", ['raw concat + a']],
    ['an .rpc name built from a template', 'client.rpc(`fn_${name}`, { a: 1 })', ['raw rpc name']],
    ['a .from template', 'client.from(`t_${suffix}`)', ['raw from suffix']],
    ['a composed .eq value', "q.eq('a', 'x' + y)", ['bound eq + y']],
    ['a composed .ilike value', 'q.ilike(\'a\', `%${s}%`)', ['bound ilike s']],
    ['a composed .eq column name', 'q.eq(`${col}`, 1)', ['raw eq col']],
  ])('flags a composed string in a builder argument: %s', (_name, code, expected) => {
    expect(composedOf(code)).toEqual(expected);
  });

  it.each([
    ['literal arguments', "q.or('a.eq.1,b.eq.2').select('id').order('created_at').eq('x', 1).filter('a', 'eq', 1)"],
    ['a filter callback on an array', 'items.filter((i) => `${i.a}-${i.b}` === key)'],
    ['an array filter by identifier', 'items.filter(Boolean)'],
    ['an rpc argument object', 'client.rpc(\'fn\', { a: `${x}` })'],
    ['Array.from with a template mapper', 'Array.from({ length: 3 }, (_, i) => `x${i}`)'],
    ['a sum of numbers', 'q.eq(\'n\', a + 1)'],
    ['a comment that quotes the unsafe form', "// q.or('a.ilike.%' + s + '%')"],
  ])('does not flag: %s', (_name, code) => {
    expect(composedOf(code)).toEqual([]);
  });

  it('flags a variable in a raw position, and ignores literals, null and a callback', () => {
    const bare = (code: string) => nonLiteralRawOf('x.ts', code).map((c) => c.arg);
    expect(bare('q.select(cols)')).toEqual(['select#0(cols']);
    expect(bare('q.order(sortBy, { ascending: true })')).toEqual(['order#0(sortBy']);
    expect(bare("q.not('id', 'in', list)")).toEqual(['not#2(list']);
    expect(bare("q.filter('id', 'in', list)")).toEqual(['filter#2(list']);
    expect(bare("q.select('id')")).toEqual([]);
    expect(bare("q.not('id', 'is', null)")).toEqual([]);
    expect(bare('items.filter(Boolean)')).toEqual([]);
    expect(bare('q.select(selectString as any, { count: \'exact\' })')).toEqual(['select#0(selectString as any']);
  });

  it.each([
    ['.concat into a query call', "await q('select * from public.t where a = '.concat(body.a), []);", ['.concat(body.a)']],
    ['.concat chained twice', "const s = 'select a from public.t where a = '.concat(x).concat(y);", ['.concat(x)', '.concat(y)']],
    ['.replace into a query call', "await q('select * from public.t where a = $X'.replace('$X', body.a));", ['.replace(body.a)']],
    ['.replaceAll on a template', 'const s = `select a from public.t where a = $X`.replaceAll(\'$X\', b);', ['.replaceAll(b)']],
    ['.concat on a variable with SQL literal arguments', "const s = base.concat('select a from public.t where a = ', x);", ['+ base.concat(...)', '.concat(x)']],
    ['an array of fragments joined', "const s = ['select a from public.t where a = ', x].join('');", ['[x]']],
    ['a parts array that is pushed to and joined', "const parts = ['select a from public.t'];\nparts.push(cond ? 'where a = $1' : '');\nparts.push(extra);\nconst s = parts.join(' ');", ['[extra]']],
    ['+= onto a variable that starts as SQL', "let sql = 'select a from public.t where 1=1';\nsql += \" and a='\" + body.a + \"'\";\nawait q(sql);", ['+= body.a']],
    ['+= of a bare variable onto SQL', "let sql = 'select a from public.t where 1=1';\nsql += extra;", ['+= extra']],
    ['+= onto a variable whose first piece is SQL', "let sql = '';\nsql += 'select a from public.t where a = ' + b;", ['+= b']],
    ['sql = sql + x', "let sql = 'select a from public.t where ';\nsql = sql + x;", ['+= x']],
    ['sql = sql + literal + x', "let sql = 'select a from public.t where ';\nsql = sql + 'a = ' + x;", ['+= x']],
  ])('flags a composed SQL string: %s', (_name, code, expected) => {
    expect(sqlOf(code).flatMap((s) => s.splices).filter((x) => x.startsWith('+') || x.startsWith('.') || x.startsWith('['))).toEqual(expected);
  });

  it.each([
    ['a constant statement cleaned with a regex', "const s = 'select a from public.t'.replace(/\\s+/g, ' ');"],
    ['.replace with literal arguments', "const s = 'select a from public.t where a = $X'.replace('$X', '$1');"],
    ['an array of literals and a literal ternary, joined', "const s = ['select a from public.t', cond ? 'where a = $1' : ''].join(' ');"],
    ['a spread of fragments, joined', "const s = ['select a from public.t', ...rest].join(' ');"],
    ['a counter that is appended to', 'let n = 0; n += 1; total += taxable; cur += ch;'],
    ['a plain string that is appended to', "let s = 'abc'; s += x; s = s + y;"],
    ['a += inside a string', "const s = 'select a from public.t where b += c';"],
    ['Buffer.concat', "const b = Buffer.concat(['select a from public.t', x]);"],
  ])('does not invent a composition: %s', (_name, code) => {
    expect(sqlOf(code).flatMap((s) => s.splices)).toEqual([]);
  });

  it.each([
    ['.concat into q', "await q('select * from public.t where a = '.concat(body.a), []);", "'... .concat(...)"],
    ['.concat into run, a template', 'await run(`select * from public.t where a = `.concat(b));', "`... .concat(...)"],
    ['.replace into query', "await query('where a = $X'.replace('$X', body.a));", "'... .replace(...)"],
    ['an array joined', "await q(['select * from public.t where a = ', x].join(''));", "['select * from public.t where a = '"],
    ['an array element joined, as the head of a literal', "await q('x'.concat(y));", "'... .concat(...)"],
  ])('flags a query call that composes a string: %s', (_name, code, arg) => {
    expect(nonLiteralCallsOf('x.ts', code).map((c) => c.arg)).toEqual([arg]);
  });

  it.each([
    ['knex.raw(var)', 'await knex.raw(sql);', 'sql'],
    ['db.any(var)', 'await db.any(sql, [id]);', 'sql'],
    ['db.many(var)', 'await db.many(built.sql);', 'built.sql'],
    ['db.one(var)', 'await db.one(stmt);', 'stmt'],
    ['db.none(var)', 'await db.none(stmt);', 'stmt'],
    ['db.oneOrNone(var)', 'await db.oneOrNone(stmt);', 'stmt'],
    ['prisma.$queryRawUnsafe(var)', 'await prisma.$queryRawUnsafe(sql);', 'sql'],
    ['prisma.$executeRawUnsafe(var)', 'await prisma.$executeRawUnsafe(sql);', 'sql'],
    ['sql.unsafe(var)', 'await sql.unsafe(text);', 'text'],
    ['.schema(var)', 'const c = client.schema(name);', 'name'],
    ['knex.raw with a template that splices', 'await knex.raw(`select ${x}`);', '`...${...}`'],
  ])('names a driver call head as a database call: %s', (_name, code, arg) => {
    expect(nonLiteralCallsOf('x.ts', code).map((c) => c.arg)).toEqual([arg]);
  });

  it('does not take zod, String.raw, or a literal argument for a database call', () => {
    expect(nonLiteralCallsOf('x.ts', 'const a = z.any(); const b = z.string().one();')).toHaveLength(0);
    expect(nonLiteralCallsOf('x.ts', 'const a = String.raw(strings, x);')).toHaveLength(0);
    expect(nonLiteralCallsOf('x.ts', "await knex.raw('select 1'); await db.one('select 1'); client.schema('public');")).toHaveLength(0);
  });

  it.each([
    ['.concat into .or', "q.or('name.ilike.%'.concat(s, '%'))", ['raw concat .concat(s)']],
    ['.replace into .or', "q.or('name.ilike.%X%'.replace('X', s))", ['raw concat .replace(s)']],
    ['.concat into .and', "q.and('a.eq.'.concat(a))", ['raw concat .concat(a)']],
    ['.concat into .select', "q.select('id, '.concat(cols))", ['raw select .concat(cols)']],
    ['.concat into .order', "q.order('created_at'.concat(dir))", ['raw order .concat(dir)']],
    ['.concat into .rpc', "client.rpc('fn_'.concat(name), { a: 1 })", ['raw rpc .concat(name)']],
    ['.concat into .from', "client.from('t_'.concat(suffix))", ['raw from .concat(suffix)']],
    ['.concat into .not', "q.not('id', 'in', '('.concat(ids, ')'))", ['raw not .concat(ids)']],
    ['.concat into .filter', "q.filter('id', 'in', '('.concat(ids, ')'))", ['raw filter .concat(ids)']],
    ['a filter whose only literal is the operator', "const f = col + '.eq.' + v;", ['raw concat + col', 'raw concat + v']],
    ['an array of filter fragments joined', "q.or(['a.eq.1', x].join(','))", ['raw concat [x]']],
    ['+= onto a filter variable', "let f = 'a.eq.1';\nf += ',name.ilike.%' + s;\nq.or(f);", ['raw append += s']],
    ['+= of a bare variable onto a filter', "let f = 'a.eq.1';\nf += extra;\nq.or(f);", ['raw append += extra']],
    ['f = f + x on a filter', "let f = 'a.eq.1,';\nf = f + x;\nq.or(f);", ['raw append += x']],
  ])('flags a composed string in a builder argument: %s', (_name, code, expected) => {
    expect(composedOf(code)).toEqual(expected);
  });

  it('does not take a literal .concat or an unrelated += for a composed filter', () => {
    expect(composedOf("q.or('a.eq.1'.concat(',b.eq.2'))")).toEqual([]);
    expect(composedOf('let n = 0; n += 1; items.concat(more);')).toEqual([]);
    expect(composedOf("let s = 'abc'; s += x;")).toEqual([]);
  });

  it('keys a name-only site by what is assigned to the name, so a new composition under a listed name is a new key', () => {
    const fp = (code: string) => nonLiteralOrOf('x.ts', code).map((c) => `${c.arg}#${c.fp}`);
    const listed = fp("const orFilter = 'a.eq.1,b.eq.2';\nq.or(orFilter);");
    expect(listed).toHaveLength(1);
    expect(fp("const orFilter = 'a.eq.1,b.eq.2';\nq.or(orFilter);")).toEqual(listed);
    expect(fp("const orFilter = col + '.eq.' + v;\nq.or(orFilter);"), 'a composition under the same name').not.toEqual(listed);
    expect(fp("const orFilter = 'a.eq.1,b.eq.2';\norFilter += ',c.eq.' + v;\nq.or(orFilter);"), 'an append under the same name').not.toEqual(listed);
    expect(fp("let orFilter = 'a.eq.1,b.eq.2';\norFilter = `${orFilter},c.eq.${v}`;\nq.or(orFilter);"), 'a reassignment under the same name').not.toEqual(listed);
    expect(fp("const orFilter = 'a.eq.1,b.eq.2';\nparts.push(v);\nq.or(orFilter);"), 'an unrelated statement').toEqual(listed);
    expect(fp("const orFilter = 'a.eq.1,b.eq.2';\nq.or(orFilter);").map((x) => x.split('#')[0])).toEqual(['orFilter']);
  });

  it.each([
    ['a default import', "import pg from 'pg';", ['pg'], 0],
    ['a type import', "import type { Pool } from 'pg';", ['pg'], 0],
    ['a side-effect import', "import 'postgres';", ['postgres'], 0],
    ['a re-export', "export * from 'knex';", ['knex'], 0],
    ['a dynamic import', "const { Client } = await import('pg');", ['pg'], 0],
    ['a require', "const knex = require('knex');", ['knex'], 0],
    ['a subpath of a scoped package', "import { x } from '@kit/supabase/server-client';", ['@kit/supabase'], 0],
    ['a subpath of an ORM', "import { drizzle } from 'drizzle-orm/node-postgres';", ['drizzle-orm'], 0],
    ['a relative path and node: are not packages', "import a from './pg'; import fs from 'node:fs';", [], 0],
    ['an import hidden in a variable', 'const m = await import(name);', [], 1],
    ['a require hidden in a template', 'const m = require(`pg-${x}`);', [], 1],
    ['an import in a comment', "// import pg from 'pg';\n/* require('knex') */", [], 0],
    ['an import quoted in a string', "const s = \"import pg from 'pg'\";", [], 0],
    ['a method named require', 'interface C { require(ps: readonly string[], what: string): void; }\nconst c = { require(ps, what) { return 1; } };', [], 0],
  ])('reads the imports of a file: %s', (_name, code, packages, dynamic) => {
    expect(importsOf(code)).toEqual({ packages, dynamic });
  });

  it('recognises a driver by shape, and nothing else', () => {
    for (const pkg of ['pg', 'postgres', 'knex', 'kysely', 'drizzle-orm', 'prisma', '@prisma/client', '@neondatabase/serverless', 'mysql2', 'better-sqlite3', 'typeorm', 'sequelize', '@kit/supabase', '@supabase/supabase-js', 'slonik', 'pg-promise']) expect(SQL_PACKAGE.test(pkg), pkg).toBe(true);
    for (const pkg of ['zod', 'react', 'vitest', '@types/pg', '@hookform/resolvers', 'pgtools-not-a-driver', 'node-fetch']) expect(SQL_PACKAGE.test(pkg), pkg).toBe(false);
  });

  it('takes a splice as ESCAPED only when it is one helper call and the file imports that helper', () => {
    const imp = "import { filterContains, filterUuid } from '~/lib/postgrest-filter';\n";
    const at = (expr: string, src = imp): boolean => isEscaped({ key: `a.ts|${expr}`, where: 'a.ts:1' }, src);
    expect(at('filterContains(search)')).toBe(true);
    expect(at('filterUuid(data.originalRateCardId)')).toBe(true);
    expect(at('filterContains(filters.search.trim())')).toBe(true);
    expect(at('search')).toBe(false);
    expect(at('filterContains(search) + x')).toBe(false);
    expect(at('filterContains(a)},${b')).toBe(false);
    expect(at('x || filterUuid(y)')).toBe(false);
    expect(at('filterValue(code)'), 'imported names only').toBe(false);
    expect(at('filterContains(search)', "import { filterContains } from './my-own-helper';\n"), 'from the shared module only').toBe(false);
    expect(at('filterContains(search)', ''), 'no import').toBe(false);
    const place = (code: string) => misplacedHelperCalls(code).length;
    expect(place('q.or(`a.ilike.${filterContains(s)},b.eq.${filterValue(c)}`)')).toBe(0);
    expect(place('q.or(`a.eq.${filterValue(c)}`)')).toBe(0);
    expect(place("q.or(`a.ilike.${filterContains(s)},` + `b.ilike.${filterContains(s)}`)")).toBe(0);
    expect(place('q.or(`a.ilike.%${filterValue(s)}%`)')).toBe(1);
    expect(place('q.or(`a.ilike."${filterContains(s)}"`)')).toBe(1);
    expect(place('q.or(`a.eq.x${filterValue(s)}`)')).toBe(1);
    expect(place('q.or(`${filterValue(s)}.eq.1`)')).toBe(1);
  });

  it('classifies by exact text: a splice the lists do not name is unlisted, one they name is not', () => {
    const entries = [{ file: 'a.ts', expr: 'col', sites: 1 }];
    expect(reconcile([{ key: 'a.ts|col', where: 'a.ts:1' }], entries)).toEqual({ unlisted: [], stale: [] });
    expect(reconcile([{ key: 'a.ts|col', where: 'a.ts:1' }, { key: 'a.ts|col', where: 'a.ts:9' }], entries).unlisted).toHaveLength(1);
    expect(reconcile([{ key: 'a.ts|other', where: 'a.ts:2' }], entries).unlisted).toHaveLength(1);
    expect(reconcile([], entries).stale).toHaveLength(1);
  });
});
