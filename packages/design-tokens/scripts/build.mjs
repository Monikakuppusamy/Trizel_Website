#!/usr/bin/env node
/**
 * Builds tokens.css and tokens.ts from tokens.json, the single source of truth for the Trizel design system.
 * tokens.css is for anything that can read a CSS variable (the web app, the desks). tokens.ts holds the same values as
 * literals for places that cannot: emails, PDFs and generated documents, and image generation.
 *
 * Usage: node scripts/build.mjs           write tokens.css and tokens.ts
 *        node scripts/build.mjs --check   fail if either is stale or tokens.json is invalid
 *        node scripts/build.mjs --self-test
 *
 * It uses Node built-ins only, so CI needs no install step. The validation here is the part a
 * reviewer should trust: a duplicate variable, an alias that points nowhere, a malformed colour or
 * a dark value on a token that has no light value fails the build.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..');
const JSON_PATH = join(ROOT, 'tokens.json');
const CSS_PATH = join(ROOT, 'tokens.css');
const TS_PATH = join(ROOT, 'tokens.ts');

const HEX = /^#(?:[0-9A-Fa-f]{3}|[0-9A-Fa-f]{6})$/;

/** @returns {string[]} problems found in a parsed tokens.json, empty when it is valid */
export function validate(doc) {
  const problems = [];
  if (!doc || !Array.isArray(doc.groups)) return ['tokens.json has no "groups" array'];
  const seen = new Map();
  const all = [];
  for (const g of doc.groups) {
    if (!g.name || !Array.isArray(g.tokens)) problems.push(`group without a name or tokens: ${JSON.stringify(g.name)}`);
    for (const t of g.tokens ?? []) all.push(t);
  }
  for (const t of all) {
    if (typeof t.var !== 'string' || !/^--[a-z0-9-]+$/.test(t.var)) {
      problems.push(`bad variable name: ${JSON.stringify(t.var)}`);
      continue;
    }
    if (seen.has(t.var)) problems.push(`duplicate variable: ${t.var}`);
    seen.set(t.var, t);
    if (!t.use || String(t.use).length < 8) problems.push(`${t.var} has no description of its use`);
    if (t.alias !== undefined) {
      if (t.light !== undefined || t.dark !== undefined) problems.push(`${t.var} is an alias and must not also have a value`);
      continue;
    }
    if (typeof t.light !== 'string' || !t.light) problems.push(`${t.var} has no light value`);
    for (const k of ['light', 'dark']) {
      const v = t[k];
      if (v === undefined) continue;
      // A value that starts with # must be a well-formed hex colour. Other values (fonts, sizes, shadows) are free text.
      if (v.startsWith('#') && !HEX.test(v)) problems.push(`${t.var} ${k} is not a valid hex colour: ${v}`);
      if (/[;{}]/.test(v)) problems.push(`${t.var} ${k} contains a character that would break the CSS: ${v}`);
    }
  }
  for (const t of all) {
    if (t.alias !== undefined && !seen.has(t.alias)) problems.push(`${t.var} aliases ${t.alias}, which does not exist`);
  }
  return problems;
}

/** @returns {string} the contents of tokens.css for a valid tokens.json */
export function render(doc) {
  const out = [];
  out.push('/*');
  out.push(' * GENERATED from tokens.json by scripts/build.mjs. Do not edit by hand: edit tokens.json and run');
  out.push(' *   node packages/design-tokens/scripts/build.mjs');
  out.push(' * Spec: docs/design-system/DESIGN_SYSTEM.md. Owner: Sai (CODEOWNERS).');
  out.push(' * This is the one file in the repository where a colour literal or a font name may be written.');
  out.push(' */');
  out.push('');
  out.push(':root {');
  for (const g of doc.groups) {
    out.push(`  /* ${g.name} */`);
    if (g.note) out.push(`  /* ${g.note} */`);
    for (const t of g.tokens) {
      out.push(`  ${t.var}: ${t.alias !== undefined ? `var(${t.alias})` : t.light};`);
    }
    out.push('');
  }
  if (out[out.length - 1] === '') out.pop();
  out.push('}');
  out.push('');
  out.push('/* Dark mode: brand navy, never black. Only tokens with a dark value are redefined. */');
  out.push(":root[data-theme='dark'],");
  out.push('.dark {');
  for (const g of doc.groups) {
    const dark = g.tokens.filter((t) => t.dark !== undefined);
    if (!dark.length) continue;
    out.push(`  /* ${g.name} */`);
    for (const t of dark) out.push(`  ${t.var}: ${t.dark};`);
  }
  out.push('}');
  out.push('');
  return out.join('\n');
}

/** The light value of a token with any var(--x) references replaced by their literal values. */
function literal(doc, token, mode = 'light') {
  const byVar = new Map(doc.groups.flatMap((g) => g.tokens).map((t) => [t.var, t]));
  const resolve = (v, seen = new Set()) => {
    const t = byVar.get(v);
    if (!t || seen.has(v)) throw new Error(`cannot resolve ${v}`);
    seen.add(v);
    const raw = t.alias !== undefined ? `var(${t.alias})` : (mode === 'dark' && t.dark !== undefined ? t.dark : t.light);
    return raw.replace(/var\((--[a-z0-9-]+)\)/g, (_, ref) => resolve(ref, new Set(seen)));
  };
  return resolve(token.var);
}

/** @returns {string} the contents of tokens.ts: the same tokens as literals, for places that cannot read a CSS variable */
export function renderTs(doc) {
  const all = doc.groups.flatMap((g) => g.tokens);
  const key = (t) => t.var.slice(2);
  const out = [];
  out.push('/*');
  out.push(' * GENERATED from tokens.json by scripts/build.mjs. Do not edit by hand.');
  out.push(' * The same tokens as tokens.css, as literal values, for places that cannot read a CSS variable:');
  out.push(' * emails, PDFs and generated documents, and image generation. Everywhere else use the CSS variables.');
  out.push(' */');
  out.push('');
  out.push('export const light = {');
  for (const t of all) out.push(`  '${key(t)}': ${JSON.stringify(literal(doc, t, 'light'))},`);
  out.push('} as const;');
  out.push('');
  out.push('/** Only the tokens that have a dark value. Dark mode is defined here but not shipped in Release 1.1 (CR-99). */');
  out.push('export const dark = {');
  for (const t of all.filter((x) => x.dark !== undefined)) out.push(`  '${key(t)}': ${JSON.stringify(literal(doc, t, 'dark'))},`);
  out.push('} as const;');
  out.push('');
  out.push('export type TokenName = keyof typeof light;');
  out.push('');
  return out.join('\n');
}

function selfTest() {
  const good = { groups: [{ name: 'G', tokens: [{ var: '--a', light: '#FFFFFF', dark: '#000000', use: 'a colour used for tests' }, { var: '--b', alias: '--a', use: 'an alias used for tests' }] }] };
  const cases = [
    ['a valid file has no problems', good, 0],
    ['a duplicate variable fails', { groups: [{ name: 'G', tokens: [good.groups[0].tokens[0], good.groups[0].tokens[0]] }] }, 1],
    ['an alias to nowhere fails', { groups: [{ name: 'G', tokens: [{ var: '--b', alias: '--zzz', use: 'an alias used for tests' }] }] }, 1],
    ['a malformed hex fails', { groups: [{ name: 'G', tokens: [{ var: '--a', light: '#12345', use: 'a colour used for tests' }] }] }, 1],
    ['a missing light value fails', { groups: [{ name: 'G', tokens: [{ var: '--a', dark: '#000000', use: 'a colour used for tests' }] }] }, 1],
    ['a value that would break the CSS fails', { groups: [{ name: 'G', tokens: [{ var: '--a', light: '1px; color: red', use: 'a size used for tests' }] }] }, 1],
    ['a bad variable name fails', { groups: [{ name: 'G', tokens: [{ var: 'a', light: '#FFFFFF', use: 'a colour used for tests' }] }] }, 1],
  ];
  let failed = 0;
  for (const [name, doc, expected] of cases) {
    const n = validate(doc).length;
    const ok = expected === 0 ? n === 0 : n >= 1;
    if (!ok) { failed++; console.error(`SELF-TEST FAIL: ${name} (found ${n} problems)`); }
  }
  const css = render(good);
  const wants = ['--a: #FFFFFF;', '--b: var(--a);', '--a: #000000;', '.dark {'];
  const ts = renderTs(good);
  const tsWants = ["'a': \"#FFFFFF\"", "'b': \"#FFFFFF\"", 'export const dark', "'a': \"#000000\""];
  for (const w of tsWants) if (!ts.includes(w)) { failed++; console.error(`SELF-TEST FAIL: rendered TS lacks ${w}`); }
  const withVar = { groups: [{ name: 'G', tokens: [{ var: '--a', light: '#EAF4FC', use: 'a colour used for tests' }, { var: '--ring', light: '0 0 0 3px var(--a)', use: 'a ring used for tests' }] }] };
  if (!renderTs(withVar).includes('0 0 0 3px #EAF4FC')) { failed++; console.error('SELF-TEST FAIL: var() references must be resolved in tokens.ts'); }
  for (const w of wants) if (!css.includes(w)) { failed++; console.error(`SELF-TEST FAIL: rendered CSS lacks "${w}"`); }
  if (css.split('--b:').length !== 2) { failed++; console.error('SELF-TEST FAIL: an alias must not be redefined in dark mode'); }
  if (failed) process.exit(1);
  console.log(`build.mjs self-test: ${cases.length} validation cases and ${wants.length + tsWants.length + 2} render checks passed`);
}

const args = process.argv.slice(2);
if (args.includes('--self-test')) {
  selfTest();
} else {
  const doc = JSON.parse(readFileSync(JSON_PATH, 'utf8'));
  const problems = validate(doc);
  if (problems.length) {
    console.error('tokens.json is invalid:');
    for (const p of problems) console.error(`  - ${p}`);
    process.exit(1);
  }
  const outputs = [[CSS_PATH, render(doc), 'tokens.css'], [TS_PATH, renderTs(doc), 'tokens.ts']];
  if (args.includes('--check')) {
    for (const [path, want, name] of outputs) {
      let current = '';
      try { current = readFileSync(path, 'utf8'); } catch { /* missing counts as stale */ }
      if (current !== want) {
        console.error(`${name} is stale: run \`node packages/design-tokens/scripts/build.mjs\` and commit the result.`);
        process.exit(1);
      }
    }
    const count = doc.groups.reduce((n, g) => n + g.tokens.length, 0);
    console.log(`tokens.css and tokens.ts are up to date with tokens.json (${count} tokens)`);
  } else {
    for (const [path, want] of outputs) { writeFileSync(path, want); console.log(`wrote ${path}`); }
  }
}
