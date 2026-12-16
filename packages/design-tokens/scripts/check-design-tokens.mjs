#!/usr/bin/env node
/**
 * Design-system check: no hard-coded colour, gradient, blur or off-brand font in product code.
 *
 * The rules (docs/design-system/DESIGN_SYSTEM.md, section "Rules for anyone building a screen"):
 *   hex           a hex colour literal (#0076CC)
 *   color-fn      a colour function with literal numbers (rgb(0 118 204), hsl(205 100% 40%), oklch(...))
 *   raw-palette   a Tailwind raw-palette class (bg-white, text-gray-500, border-blue-600/50)
 *   gradient      linear-gradient(...) or a bg-gradient-to-* class
 *   backdrop      backdrop-blur-* or backdrop-filter
 *   font-family   a font family named outside the tokens, or a next/font/google font outside the brand two (Inter, Space Grotesk)
 *   named-color   a CSS colour keyword (white, red, navy) as the value of a colour property or a fill/stroke/color attribute
 * Colours, fonts and sizes are written once, in packages/design-tokens/tokens.json. Everything else uses them.
 *
 * It is a RATCHET TO ZERO (decision 9, CR-99). baseline.json records today's violations per file and rule:
 *   - a count that rises above the baseline fails;
 *   - a count that falls passes, and `--update` lowers the baseline (it never raises it);
 *   - on Thu 17 Dec 2026 baseline.json is DELETED, and with no baseline the check is strict everywhere.
 *
 * A document whose layout an external form dictates is listed by name in allowlist.json, with the reason.
 * A single line can be excused with a comment `design-ok: <reason>` on the same or the previous line.
 *
 * baseline.json lists the rules it covers (`rules`). A rule the TARGET branch's baseline does not list is a new rule: its first
 * counts are not a raise, because the target has nothing to compare them with. Adding a rule means editing this script, which is the
 * tokens owner's path, so a rule can only be introduced with the tokens owner's approval.
 *
 * The baseline can only shrink, and CI proves it: `--against <file>` compares baseline.json with the copy on the pull request's
 * target branch and fails if any count is higher or any file is new. That is why baseline.json can be approved by a second code
 * owner without risking a raise, while the tokens and the allowlist stay with the tokens owner.
 *
 * Node built-ins only, so CI needs no install step.
 *
 * Usage: node packages/design-tokens/scripts/check-design-tokens.mjs            check against the baseline
 *        node packages/design-tokens/scripts/check-design-tokens.mjs --strict   ignore the baseline
 *        node packages/design-tokens/scripts/check-design-tokens.mjs --update   lower the baseline
 *        node packages/design-tokens/scripts/check-design-tokens.mjs --against base-baseline.json   also prove the baseline was not raised
 *        node packages/design-tokens/scripts/check-design-tokens.mjs --init-baseline [--force]   write the first baseline
 *        node packages/design-tokens/scripts/check-design-tokens.mjs --self-test
 */
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const PKG = join(HERE, '..');
const REPO = join(PKG, '..', '..');
const BASELINE_PATH = join(PKG, 'baseline.json');
const ALLOWLIST_PATH = join(PKG, 'allowlist.json');

export const RULES = ['hex', 'color-fn', 'raw-palette', 'gradient', 'backdrop', 'font-family', 'named-color'];
/** The rules a baseline with no `rules` list covers: the six that existed before `named-color`. */
export const RULES_V1 = ['hex', 'color-fn', 'raw-palette', 'gradient', 'backdrop', 'font-family'];

// Every product surface: the web app (marketing pages included), shared packages (UI kit, email templates),
// the domestic desks and the tracking page. Tests, scripts, static assets, migrations and docs are not product surfaces.
const SCAN_ROOTS = ['apps/web', 'packages', 'domestic/packages/ui-harness/src'];
const EXTENSIONS = new Set(['.ts', '.tsx', '.css']);
const SKIP_DIRS = new Set([
  'node_modules', '.next', '.turbo', 'dist', 'build', 'coverage', '.git', '__tests__', 'tests', 'test',
  'e2e', 'fixtures', 'public', 'supabase', 'scripts', 'locales', '.vercel',
]);
const SKIP_DIR_PATHS = new Set(['packages/design-tokens']);
const SKIP_FILE = /\.(?:test|spec|stories)\.[cm]?[jt]sx?$|\.d\.ts$/;

const BRAND_FONTS = new Set(['Inter', 'Space_Grotesk']);
const PALETTE = 'slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
// CSS colour keywords. `transparent`, `currentColor`, `inherit` and `none` are not colours and are not listed.
const NAMED = 'aliceblue|antiquewhite|aqua|aquamarine|azure|beige|bisque|black|blanchedalmond|blue|blueviolet|brown|burlywood|cadetblue|chartreuse|chocolate|coral|cornflowerblue|cornsilk|crimson|cyan|darkblue|darkcyan|darkgoldenrod|darkgray|darkgreen|darkgrey|darkkhaki|darkmagenta|darkolivegreen|darkorange|darkorchid|darkred|darksalmon|darkseagreen|darkslateblue|darkslategray|darkslategrey|darkturquoise|darkviolet|deeppink|deepskyblue|dimgray|dimgrey|dodgerblue|firebrick|floralwhite|forestgreen|fuchsia|gainsboro|ghostwhite|gold|goldenrod|gray|green|greenyellow|grey|honeydew|hotpink|indianred|indigo|ivory|khaki|lavender|lavenderblush|lawngreen|lemonchiffon|lightblue|lightcoral|lightcyan|lightgoldenrodyellow|lightgray|lightgreen|lightgrey|lightpink|lightsalmon|lightseagreen|lightskyblue|lightslategray|lightslategrey|lightsteelblue|lightyellow|lime|limegreen|linen|magenta|maroon|mediumaquamarine|mediumblue|mediumorchid|mediumpurple|mediumseagreen|mediumslateblue|mediumspringgreen|mediumturquoise|mediumvioletred|midnightblue|mintcream|mistyrose|moccasin|navajowhite|navy|oldlace|olive|olivedrab|orange|orangered|orchid|palegoldenrod|palegreen|paleturquoise|palevioletred|papayawhip|peachpuff|peru|pink|plum|powderblue|purple|rebeccapurple|red|rosybrown|royalblue|saddlebrown|salmon|sandybrown|seagreen|seashell|sienna|silver|skyblue|slateblue|slategray|slategrey|snow|springgreen|steelblue|tan|teal|thistle|tomato|turquoise|violet|wheat|white|whitesmoke|yellow|yellowgreen';
// Properties whose value is a colour, in CSS (kebab-case) and in a style object (camelCase).
const COLOR_PROPS = 'color|background(?:-color)?|backgroundColor|border(?:-(?:top|right|bottom|left))?(?:-color)?|border(?:Top|Right|Bottom|Left)?(?:Color)?|outline(?:-color)?|outlineColor|fill|stroke|caret-color|caretColor|accent-color|accentColor|text-decoration-color|textDecorationColor|stop-color|stopColor|flood-color|floodColor|box-shadow|boxShadow|text-shadow|textShadow|text-decoration|textDecoration';
const VARIANTS = '(?:[a-z0-9-]+:)*';
const BEFORE = '(?<![\\w-])';

const RE = {
  hex: /(?<![\w&/:?=.#-])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})(?![\w-])/g,
  colorFn: /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*[-+.\d]/g,
  paletteShade: new RegExp(`${BEFORE}${VARIANTS}(?:bg|text|border|ring|ring-offset|outline|fill|stroke|divide|from|via|to|accent|caret|decoration|shadow|placeholder)-(?:${PALETTE})-(?:50|100|200|300|400|500|600|700|800|900|950)(?:/\\d{1,3})?(?![\\w-])`, 'g'),
  whiteBlack: new RegExp(`${BEFORE}${VARIANTS}(?:bg|text|border|ring|fill|stroke|outline|divide)-(?:white|black)(?:/\\d{1,3})?(?![\\w-])`, 'g'),
  gradient: new RegExp(`\\b(?:repeating-)?(?:linear|radial|conic)-gradient\\(|${BEFORE}${VARIANTS}bg-(?:gradient-to-\\w+|linear-\\S+|radial\\S*|conic\\S*)`, 'g'),
  backdrop: new RegExp(`${BEFORE}${VARIANTS}backdrop-(?:blur|filter|brightness|contrast|grayscale|hue-rotate|invert|opacity|saturate|sepia)(?![\\w])|backdrop-filter\\s*:`, 'g'),
  cssFont: /font-family\s*:\s*([^;}]*)/g,
  tsFont: /fontFamily\s*:\s*(['"`])([^'"`]*)\1/g,
  twFont: /(?<![\w-])font-\[['"][^\]]+\]/g,
  // a property declaration (`color: white`, `border: 1px solid red`, `backgroundColor: 'navy'`): the value up to `;`, `}`, a comma or the line end
  colorDecl: new RegExp(`(?<![\\w-])(?:${COLOR_PROPS})\\s*:\\s*([^;}\\n,]*)`, 'g'),
  // an attribute (`fill="white"`, `stopColor={'red'}`, `color="blue"`)
  colorAttr: new RegExp(`(?<![\\w-])(?:fill|stroke|stopColor|stop-color|floodColor|flood-color|lightingColor|lighting-color|color|bgcolor)=(?:\\{\\s*)?['"\`]\\s*(${NAMED})(?![\\w.-])`, 'gi'),
  namedWord: new RegExp(`(?<![\\w.#-])(?:${NAMED})(?![\\w.-])`, 'gi'),
  // a Tailwind arbitrary value that is a colour keyword (`text-[red]`, `bg-[white]/50`)
  twNamed: new RegExp(`${BEFORE}${VARIANTS}(?:bg|text|border|ring|fill|stroke|outline|divide|from|via|to|accent|caret|decoration|shadow)-\\[(?:${NAMED})\\]`, 'gi'),
  nextFont: /import\s*\{([^}]*)\}\s*from\s*['"]next\/font\/google['"]/g,
};

/** Replace comment text with spaces, keeping every newline, so line numbers stay right. */
export function stripComments(text, isCss) {
  const blank = (m) => m.replace(/[^\n]/g, ' ');
  let out = text.replace(/\/\*[\s\S]*?\*\//g, blank);
  if (!isCss) out = out.replace(/(^|[\s;,{}()[\]])\/\/[^\n]*/gm, (m, lead) => lead + blank(m.slice(lead.length)));
  return out;
}

/** Line numbers (1-based) excused by a `design-ok: <reason>` comment on the line or the line above, with the reason. A reason is required. */
export function ignoredLines(text) {
  const lines = text.split('\n');
  const ok = new Map();
  lines.forEach((l, i) => {
    const m = /design-ok:\s*(\S.{10,})/.exec(l);
    if (m) { ok.set(i + 1, m[1].trim()); ok.set(i + 2, m[1].trim()); }
  });
  return ok;
}

function lineOf(text, index) {
  let n = 1;
  for (let i = 0; i < index; i++) if (text.charCodeAt(i) === 10) n++;
  return n;
}

/** @returns {{rule: string, line: number, text: string}[]} the violations in one file's text */
export function scanText(path, text, excusedOut) {
  const isCss = path.endsWith('.css');
  const excused = ignoredLines(text);
  let code = stripComments(text, isCss);
  const found = [];
  const add = (rule, index, matched) => found.push({ rule, line: lineOf(code, index), text: String(matched).trim().slice(0, 80) });

  // url(#id) is a reference, not a colour. Blank it, keeping the length so positions stay right.
  const noUrl = code.replace(/url\([^)]*\)/g, (m) => ' '.repeat(m.length));

  let hexSource = noUrl;
  if (isCss) {
    // In a stylesheet a selector like `#abc {` is an id, not a colour: blank everything before a `{` and any line ending in `,`.
    hexSource = noUrl.split('\n').map((l) => {
      const brace = l.indexOf('{');
      if (brace >= 0) return ' '.repeat(brace) + l.slice(brace);
      if (/,\s*$/.test(l)) return ' '.repeat(l.length);
      return l;
    }).join('\n');
  }

  for (const m of hexSource.matchAll(RE.hex)) add('hex', m.index, m[0]);
  for (const m of noUrl.matchAll(RE.colorFn)) add('color-fn', m.index, m[0]);
  for (const m of noUrl.matchAll(RE.paletteShade)) add('raw-palette', m.index, m[0]);
  for (const m of noUrl.matchAll(RE.whiteBlack)) add('raw-palette', m.index, m[0]);
  for (const m of noUrl.matchAll(RE.gradient)) add('gradient', m.index, m[0]);
  for (const m of noUrl.matchAll(RE.backdrop)) add('backdrop', m.index, m[0]);
  for (const m of noUrl.matchAll(RE.colorDecl)) {
    const value = m[1];
    for (const w of value.matchAll(RE.namedWord)) add('named-color', m.index + m[0].length - value.length + w.index, w[0]);
  }
  for (const m of noUrl.matchAll(RE.colorAttr)) add('named-color', m.index, m[0]);
  for (const m of noUrl.matchAll(RE.twNamed)) add('named-color', m.index, m[0]);

  if (isCss) {
    for (const m of code.matchAll(RE.cssFont)) {
      const v = m[1].trim();
      if (!/^(?:var\(|inherit\b|initial\b|unset\b|revert\b)/.test(v)) add('font-family', m.index, m[0]);
    }
  } else {
    for (const m of code.matchAll(RE.tsFont)) {
      if (!m[2].trim().startsWith('var(')) add('font-family', m.index, m[0]);
    }
    for (const m of code.matchAll(RE.twFont)) add('font-family', m.index, m[0]);
    for (const m of code.matchAll(RE.nextFont)) {
      for (const spec of m[1].split(',')) {
        const name = spec.trim().split(/\s+as\s+/)[0].trim();
        if (name && !BRAND_FONTS.has(name)) add('font-family', m.index, `next/font/google: ${name}`);
      }
    }
  }
  const kept = [];
  for (const v of found) {
    if (excused.has(v.line)) {
      if (excusedOut) excusedOut.push({ ...v, reason: excused.get(v.line) });
    } else {
      kept.push(v);
    }
  }
  return kept;
}

/** Does an allowlist entry cover this file and rule? An entry path ending in "/" covers a folder. */
export function allowed(allowlist, path, rule) {
  return allowlist.entries.some((e) => (e.path.endsWith('/') ? path.startsWith(e.path) : path === e.path) && e.rules.includes(rule));
}

export function validateAllowlist(allowlist) {
  const problems = [];
  if (!allowlist || !Array.isArray(allowlist.entries)) return ['allowlist.json needs an "entries" array'];
  for (const e of allowlist.entries) {
    if (typeof e.path !== 'string' || !e.path) problems.push(`allowlist entry without a path: ${JSON.stringify(e)}`);
    if (!Array.isArray(e.rules) || !e.rules.length || e.rules.some((r) => !RULES.includes(r))) problems.push(`allowlist entry ${e.path} needs rules from ${RULES.join(', ')}`);
    if (typeof e.reason !== 'string' || e.reason.trim().length < 15) problems.push(`allowlist entry ${e.path} needs a reason of at least 15 characters`);
  }
  return problems;
}

function* walk(root, dir) {
  for (const name of readdirSync(join(root, dir)).sort()) {
    const rel = dir ? `${dir}/${name}` : name;
    const full = join(root, rel);
    const st = statSync(full, { throwIfNoEntry: false });
    if (!st) continue;
    if (st.isDirectory()) {
      if (SKIP_DIRS.has(name) || SKIP_DIR_PATHS.has(rel)) continue;
      yield* walk(root, rel);
    } else if (st.isFile()) {
      const ext = name.slice(name.lastIndexOf('.'));
      if (EXTENSIONS.has(ext) && !SKIP_FILE.test(name)) yield rel;
    }
  }
}

/** @returns {Map<string, {rule: string, line: number, text: string}[]>} violations per file, after the allowlist */
export function scanTree(root, allowlist, roots = SCAN_ROOTS, excusedOut) {
  const result = new Map();
  for (const r of roots) {
    if (!existsSync(join(root, r))) continue;
    for (const file of walk(root, r)) {
      const text = readFileSync(join(root, file), 'utf8');
      const local = [];
      const vs = scanText(file, text, local).filter((v) => !allowed(allowlist, file, v.rule));
      if (vs.length) result.set(file, vs);
      if (excusedOut) for (const e of local) if (!allowed(allowlist, file, e.rule)) excusedOut.push({ file, ...e });
    }
  }
  return result;
}

export function countByFile(found) {
  const counts = {};
  for (const [file, vs] of found) {
    for (const v of vs) {
      counts[file] ??= {};
      counts[file][v.rule] = (counts[file][v.rule] ?? 0) + 1;
    }
  }
  return counts;
}

/** Compare counts with a baseline. Returns the rises (fail), the falls (pass), and totals. A null baseline is strict mode. */
export function compare(counts, baseline) {
  const base = baseline?.files ?? {};
  const rises = [];
  const falls = [];
  const files = new Set([...Object.keys(counts), ...Object.keys(base)]);
  for (const f of files) {
    for (const rule of RULES) {
      const now = counts[f]?.[rule] ?? 0;
      const was = base[f]?.[rule] ?? 0;
      if (now > was) rises.push({ file: f, rule, was, now });
      else if (now < was) falls.push({ file: f, rule, was, now });
    }
  }
  return { rises, falls };
}

/**
 * Where `current` raises the baseline above `base`: a higher count, a file the base did not have, or a rule dropped from `rules`.
 * The original six rules are always covered. A further rule is covered once the base lists it in `rules`; a rule the base does not
 * list is NEW, so its first counts are not a raise. A new rule can only be added by editing this script, which needs the tokens
 * owner's approval. A rule the base covers must stay in `current.rules`: dropping it from the list would switch its ratchet off,
 * and the baseline file can be approved by a second code owner. A `rules` that is not an array is read as "the original six".
 */
export function baselineRises(base, current) {
  const rises = [];
  const was = base?.files ?? {};
  const listed = Array.isArray(base?.rules) ? base.rules.filter((r) => RULES.includes(r)) : [];
  const covered = new Set([...RULES_V1, ...listed]);
  const kept = new Set(Array.isArray(current?.rules) ? current.rules : RULES_V1);
  for (const rule of covered) if (!kept.has(rule)) rises.push({ file: '(rules)', rule, was: 1, now: 0 });
  for (const [file, rules] of Object.entries(current?.files ?? {})) {
    for (const [rule, now] of Object.entries(rules)) {
      if (!covered.has(rule)) continue;
      const before = was[file]?.[rule] ?? 0;
      if (now > before) rises.push({ file, rule, was: before, now });
    }
  }
  return rises;
}

/** The baseline after `--update`: every count is the lower of the old baseline and today's count, zeros removed. It never raises. */
export function lowered(counts, baseline) {
  const out = {};
  for (const [f, rules] of Object.entries(baseline?.files ?? {})) {
    for (const [rule, was] of Object.entries(rules)) {
      const v = Math.min(was, counts[f]?.[rule] ?? 0);
      if (v > 0) { out[f] ??= {}; out[f][rule] = v; }
    }
  }
  return out;
}

const total = (files) => Object.values(files).reduce((n, r) => n + Object.values(r).reduce((a, b) => a + b, 0), 0);

function readJson(path, fallback) {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; }
}

function selfTest() {
  let failed = 0;
  const expectRules = (name, path, text, want) => {
    const got = scanText(path, text).map((v) => v.rule).sort();
    if (JSON.stringify(got) !== JSON.stringify([...want].sort())) { failed++; console.error(`SELF-TEST FAIL: ${name}: wanted [${want}] got [${got}]`); }
  };
  expectRules('hex in a string', 'a.tsx', "const c = '#0076CC';", ['hex']);
  expectRules('short hex', 'a.tsx', "const c = '#fff';", ['hex']);
  expectRules('hex with alpha', 'a.css', 'a { color: #0076CC80; }', ['hex']);
  expectRules('hex in a comment is ignored', 'a.tsx', "// colour was #0076CC\n/* #fff */\nconst x = 1;", []);
  expectRules('a url fragment is not a colour', 'a.tsx', "const u = 'https://x.com/page#abc';", []);
  expectRules('an issue number in a comment is not a colour', 'a.tsx', '// fixes (#424) for TRZ-100\nconst x = 1;', []);
  expectRules('a css id selector is not a colour', 'a.css', '#abc {\n  color: var(--text-primary);\n}', []);
  expectRules('a css selector list is not a colour', 'a.css', '#add,\n#bad,\n.x { margin: 0; }', []);
  expectRules('a hex in a css declaration is', 'a.css', '#abc {\n  color: #fff;\n}', ['hex']);
  expectRules('url(#id) is not a colour', 'a.css', '.x { fill: url(#grad); }', []);
  expectRules('rgb with numbers', 'a.css', '.x { color: rgb(0 118 204); }', ['color-fn']);
  expectRules('rgba with numbers', 'a.css', '.x { color: rgba(15, 23, 42, 0.5); }', ['color-fn']);
  expectRules('oklch with numbers', 'a.css', '.x { --a: oklch(60% 0.14 245); }', ['color-fn']);
  expectRules('hsl(var(--x)) is a token reference', 'a.css', '.x { color: hsl(var(--primary)); }', []);
  expectRules('label( is not lab(', 'a.ts', 'label(1);', []);
  expectRules('bg-white', 'a.tsx', '<div className="bg-white">', ['raw-palette']);
  expectRules('variant palette class', 'a.tsx', '<div className="hover:text-blue-600">', ['raw-palette']);
  expectRules('palette with opacity and dark variant', 'a.tsx', '<div className="dark:border-gray-700/50">', ['raw-palette']);
  expectRules('text-white', 'a.tsx', '<span className="text-white">', ['raw-palette']);
  expectRules('semantic classes are fine', 'a.tsx', '<div className="bg-background text-muted-foreground border-border bg-destructive">', []);
  expectRules('a css variable named like a palette is fine', 'a.css', '.x { color: var(--color-red-500); }', []);
  expectRules('gradient class', 'a.tsx', '<div className="bg-gradient-to-r">', ['gradient']);
  expectRules('gradient plus palette stops', 'a.tsx', '<div className="bg-gradient-to-r from-blue-500 to-teal-500">', ['gradient', 'raw-palette', 'raw-palette']);
  expectRules('css gradient', 'a.css', '.x { background: linear-gradient(180deg, var(--a), var(--b)); }', ['gradient']);
  expectRules('a comment saying no gradients is not a gradient', 'a.css', '/* no gradients, no linear-gradient( here */\n.x { margin: 0; }', []);
  expectRules('backdrop-blur', 'a.tsx', '<div className="backdrop-blur-sm">', ['backdrop']);
  expectRules('backdrop-filter once', 'a.css', '.x { backdrop-filter: blur(4px); }', ['backdrop']);
  expectRules('webkit backdrop-filter once', 'a.css', '.x { -webkit-backdrop-filter: blur(4px); }', ['backdrop']);
  expectRules('font-family from a token', 'a.css', '.x { font-family: var(--font-ui); }', []);
  expectRules('font-family named', 'a.css', ".x { font-family: 'Figtree', sans-serif; }", ['font-family']);
  expectRules('fontFamily literal', 'a.tsx', "const s = { fontFamily: 'Arial' };", ['font-family']);
  expectRules('fontFamily from a token', 'a.tsx', "const s = { fontFamily: 'var(--font-mono)' };", []);
  expectRules('tailwind arbitrary font', 'a.tsx', "<div className=\"font-['Inter']\">", ['font-family']);
  expectRules('brand fonts from next/font', 'a.ts', "import { Inter, Space_Grotesk as H } from 'next/font/google';", []);
  expectRules('JetBrains Mono is no longer a brand font', 'a.ts', "import { JetBrains_Mono } from 'next/font/google';", ['font-family']);
  expectRules('off-brand next/font', 'a.ts', "import { Figtree as S, Gabarito } from 'next/font/google';", ['font-family', 'font-family']);
  expectRules('named colour in a css declaration', 'a.css', '.x { color: red; background-color: white; }', ['named-color', 'named-color']);
  expectRules('named colour in a border shorthand', 'a.css', '.x { border: 1px solid navy; }', ['named-color']);
  expectRules('named colour in a style object', 'a.tsx', "const s = { color: 'red', backgroundColor: \"black\" };", ['named-color', 'named-color']);
  expectRules('named colour in a ternary', 'a.tsx', "const s = { color: ok ? 'green' : 'blue' };", ['named-color', 'named-color']);
  expectRules('fill attribute', 'a.tsx', '<svg fill="white" />', ['named-color']);
  expectRules('stroke attribute in braces', 'a.tsx', "<path stroke={'red'} />", ['named-color']);
  expectRules('fill none and currentColor are fine', 'a.tsx', '<svg fill="none" stroke="currentColor" />', []);
  expectRules('transparent is fine', 'a.css', '.x { background: transparent; color: inherit; }', []);
  expectRules('a token is fine', 'a.css', '.x { color: var(--text-primary); border: 1px solid var(--border); }', []);
  expectRules('a variable named white is fine', 'a.css', '.x { color: var(--color-white); }', []);
  expectRules('a property of another object is fine', 'a.tsx', 'const s = { color: theme.white };', []);
  expectRules('a word outside a colour property is fine', 'a.tsx', "const label = 'red alert'; const o = { title: 'green' };", []);
  expectRules('a named colour in a comment is ignored', 'a.css', '/* color: red; */\n.x { margin: 0; }', []);
  expectRules('a colour keyword in any letter case', 'a.css', '.x { color: White; background: NAVY; }', ['named-color', 'named-color']);
  expectRules('an upper-case fill attribute', 'a.tsx', '<svg fill="WHITE" />', ['named-color']);
  expectRules('box-shadow and text-shadow colours', 'a.css', '.x { box-shadow: 0 1px 2px red; text-shadow: 0 0 1px black; }', ['named-color', 'named-color']);
  expectRules('a Tailwind arbitrary colour keyword', 'a.tsx', '<div className="text-[red] hover:bg-[white]/50">', ['named-color', 'named-color']);
  expectRules('a Tailwind arbitrary token is fine', 'a.tsx', '<div className="text-[var(--ok-ink)] w-[240px]">', []);
  expectRules('bgcolor and stop-color attributes in an HTML string', 'a.ts', "const h = '<td bgcolor=\"white\"><stop stop-color=\"red\">';", ['named-color', 'named-color']);
  expectRules('design-ok on the same line', 'a.tsx', "const c = '#fff'; // design-ok: third-party brand mark", []);
  expectRules('design-ok on the previous line', 'a.tsx', "// design-ok: third-party brand mark colour\nconst c = '#fff';", []);
  expectRules('design-ok without a reason does not excuse', 'a.tsx', "const c = '#fff'; // design-ok:", ['hex']);
  const exOut = [];
  scanText('a.tsx', "const c = '#fff'; // design-ok: third-party brand mark", exOut);
  if (exOut.length !== 1 || exOut[0].rule !== 'hex' || !exOut[0].reason.startsWith('third-party')) { failed++; console.error('SELF-TEST FAIL: an excused violation must be recorded with its rule and reason'); }
  const lines = scanText('a.tsx', 'const a = 1;\n\nconst c = "#fff";').map((v) => v.line);
  if (JSON.stringify(lines) !== '[3]') { failed++; console.error(`SELF-TEST FAIL: line number: wanted [3] got [${lines}]`); }
  const blockLines = scanText('a.css', '/* a\n b\n c */\n.x {\n  color: #fff;\n}').map((v) => v.line);
  if (JSON.stringify(blockLines) !== '[5]') { failed++; console.error(`SELF-TEST FAIL: line number after a block comment: wanted [5] got [${blockLines}]`); }

  // allowlist
  const al = { entries: [{ path: 'apps/web/x.tsx', rules: ['hex'], reason: 'third-party brand mark' }, { path: 'apps/web/docs/', rules: ['font-family'], reason: 'carrier form dictates the font' }] };
  const checks = [
    [allowed(al, 'apps/web/x.tsx', 'hex'), true, 'exact path and rule'],
    [allowed(al, 'apps/web/x.tsx', 'gradient'), false, 'another rule is not covered'],
    [allowed(al, 'apps/web/docs/a/b.tsx', 'font-family'), true, 'a folder entry covers its files'],
    [allowed(al, 'apps/web/docs2/a.tsx', 'font-family'), false, 'a folder entry does not cover a sibling'],
    [validateAllowlist({ entries: [{ path: 'a', rules: ['hex'], reason: 'short' }] }).length > 0, true, 'a short reason is refused'],
    [validateAllowlist({ entries: [{ path: 'a', rules: ['nope'], reason: 'a long enough reason' }] }).length > 0, true, 'an unknown rule is refused'],
  ];
  for (const [got, want, name] of checks) if (got !== want) { failed++; console.error(`SELF-TEST FAIL: allowlist: ${name}`); }

  // baseline logic
  const base = { files: { 'a.tsx': { hex: 2 }, 'gone.tsx': { 'raw-palette': 3 } } };
  const up = compare({ 'a.tsx': { hex: 3 } }, base);
  if (up.rises.length !== 1 || up.rises[0].now !== 3) { failed++; console.error('SELF-TEST FAIL: a rise above the baseline must fail'); }
  const same = compare({ 'a.tsx': { hex: 2 }, 'gone.tsx': { 'raw-palette': 3 } }, base);
  if (same.rises.length || same.falls.length) { failed++; console.error('SELF-TEST FAIL: equal counts must pass quietly'); }
  const down = compare({ 'a.tsx': { hex: 1 } }, base);
  if (down.rises.length || down.falls.length !== 2) { failed++; console.error('SELF-TEST FAIL: falls must pass and be reported'); }
  const fresh = compare({ 'new.tsx': { hex: 1 } }, base);
  if (fresh.rises.length !== 1) { failed++; console.error('SELF-TEST FAIL: a violation in a file not in the baseline must fail'); }
  const strict = compare({ 'a.tsx': { hex: 1 } }, null);
  if (strict.rises.length !== 1) { failed++; console.error('SELF-TEST FAIL: no baseline means strict'); }
  const low = lowered({ 'a.tsx': { hex: 1, gradient: 9 } }, base);
  if (JSON.stringify(low) !== '{"a.tsx":{"hex":1}}') { failed++; console.error(`SELF-TEST FAIL: --update must lower, never raise or add (got ${JSON.stringify(low)})`); }

  // a rule the target's baseline does not list is new, so its first counts are not a raise; a listed rule still is
  const v1 = { files: { 'a.tsx': { hex: 2 } } };
  const withNew = { rules: RULES, files: { 'a.tsx': { hex: 2, 'named-color': 3 }, 'z.tsx': { 'named-color': 1 } } };
  if (baselineRises(v1, withNew).length !== 0) { failed++; console.error('SELF-TEST FAIL: counts of a rule the target does not list are not a raise'); }
  if (baselineRises(withNew, { rules: RULES, files: { 'a.tsx': { hex: 2, 'named-color': 4 } } }).length !== 1) { failed++; console.error('SELF-TEST FAIL: once the target lists a rule, a higher count is a raise'); }
  if (baselineRises(v1, { rules: RULES, files: { 'a.tsx': { hex: 3 } } }).length !== 1) { failed++; console.error('SELF-TEST FAIL: a rule the target lists still cannot be raised'); }

  // a rule cannot be dropped from `rules` (it would switch its ratchet off), and a malformed `rules` fails closed
  const dropBase = { rules: RULES, files: { 'a.tsx': { 'raw-palette': 1 } } };
  const dropRules = baselineRises(dropBase, { rules: RULES.filter((r) => r !== 'raw-palette'), files: { 'a.tsx': { 'raw-palette': 1 } } });
  if (dropRules.length !== 1 || dropRules[0].file !== '(rules)' || dropRules[0].rule !== 'raw-palette') { failed++; console.error('SELF-TEST FAIL: dropping a rule from "rules" must be refused'); }
  if (baselineRises(dropBase, { files: { 'a.tsx': { 'raw-palette': 1 } } }).length < 1) { failed++; console.error('SELF-TEST FAIL: a baseline that drops "rules" entirely must be refused once the target lists a new rule'); }
  if (baselineRises({ rules: [], files: { 'a.tsx': { hex: 1 } } }, { rules: RULES_V1, files: { 'a.tsx': { hex: 51 } } }).length !== 1) { failed++; console.error('SELF-TEST FAIL: a target "rules" of [] must not switch the original six off'); }
  if (baselineRises({ rules: 'named-color', files: { 'a.tsx': { hex: 1 } } }, { rules: RULES, files: { 'a.tsx': { hex: 51 } } }).length !== 1) { failed++; console.error('SELF-TEST FAIL: a target "rules" that is not an array must fail closed'); }
  if (baselineRises(dropBase, { rules: RULES, files: { 'a.tsx': { 'raw-palette': 0 } } }).length !== 0) { failed++; console.error('SELF-TEST FAIL: lowering a count must still pass'); }
  if (baselineRises({ files: { 'a.tsx': { hex: 2 } } }, { files: { 'a.tsx': { hex: 2 } } }).length !== 0) { failed++; console.error('SELF-TEST FAIL: two baselines with no "rules" list must compare as before'); }

  const baseDoc = { files: { 'a.tsx': { hex: 2 }, 'b.tsx': { gradient: 1 } } };
  const raiseCases = [
    [baselineRises(baseDoc, { files: { 'a.tsx': { hex: 2 } } }).length, 0, 'a baseline that only shrinks is fine'],
    [baselineRises(baseDoc, { files: { 'a.tsx': { hex: 3 } } }).length, 1, 'a higher count is a raise'],
    [baselineRises(baseDoc, { files: { 'c.tsx': { hex: 1 } } }).length, 1, 'a new file in the baseline is a raise'],
    [baselineRises(baseDoc, { files: { 'a.tsx': { hex: 2, gradient: 1 } } }).length, 1, 'a new rule on a known file is a raise'],
    [baselineRises(baseDoc, { files: {} }).length, 0, 'an emptied baseline is fine'],
  ];
  for (const [got, want, name] of raiseCases) if (got !== want) { failed++; console.error(`SELF-TEST FAIL: baseline raise: ${name} (got ${got})`); }

  // a planted violation in a scratch tree, and the folders that are skipped
  const tmp = mkdtempSync(join(tmpdir(), 'design-tokens-'));
  try {
    const put = (rel, text) => { const p = join(tmp, ...rel.split('/')); mkdirSync(dirname(p), { recursive: true }); writeFileSync(p, text); };
    put('apps/web/app/page.tsx', 'export const A = () => <div className="bg-white" />;\n');
    put('apps/web/app/page.test.tsx', 'const x = "#fff";\n');
    put('apps/web/app/__tests__/b.tsx', 'const x = "#fff";\n');
    put('apps/web/public/c.css', '.x { color: #fff; }\n');
    put('apps/web/scripts/d.ts', 'const x = "#fff";\n');
    put('packages/design-tokens/e.css', ':root { --a: #fff; }\n');
    put('packages/ui/f.tsx', 'const x = "#fff";\n');
    put('packages/ui/h.tsx', 'const x = "#fff"; // design-ok: third-party brand mark\n');
    put('domestic/packages/ui-harness/src/g.css', '.x { background: linear-gradient(red, blue); }\n');
    const found = scanTree(tmp, { entries: [] });
    const files = [...found.keys()].sort();
    const want = ['apps/web/app/page.tsx', 'domestic/packages/ui-harness/src/g.css', 'packages/ui/f.tsx'];
    if (JSON.stringify(files) !== JSON.stringify(want)) { failed++; console.error(`SELF-TEST FAIL: tree scan: wanted ${JSON.stringify(want)} got ${JSON.stringify(files)}`); }
    const exTree = [];
    scanTree(tmp, { entries: [] }, SCAN_ROOTS, exTree);
    if (exTree.length !== 1 || exTree[0].file !== 'packages/ui/h.tsx') { failed++; console.error(`SELF-TEST FAIL: the tree scan must list the one excused line (got ${JSON.stringify(exTree.map((e) => e.file))})`); }
    const allowedTree = scanTree(tmp, { entries: [{ path: 'packages/ui/', rules: ['hex'], reason: 'a folder allowed for this test' }] });
    if (allowedTree.has('packages/ui/f.tsx')) { failed++; console.error('SELF-TEST FAIL: the allowlist must remove a file from the scan'); }
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }

  if (failed) { console.error(`${failed} self-test failure(s)`); process.exit(1); }
  console.log('check-design-tokens self-test: every rule fires and every false positive is refused');
}

function report(counts, found) {
  const byRule = Object.fromEntries(RULES.map((r) => [r, 0]));
  for (const rules of Object.values(counts)) for (const [r, n] of Object.entries(rules)) byRule[r] += n;
  console.log(`scanned ${found.size} files with violations; ${total(counts)} violations: ${RULES.map((r) => `${r} ${byRule[r]}`).join(', ')}`);
}

function main() {
  const args = new Set(process.argv.slice(2));
  if (args.has('--self-test')) return selfTest();

  const allowlist = readJson(ALLOWLIST_PATH, { entries: [] });
  const problems = validateAllowlist(allowlist);
  if (problems.length) { for (const p of problems) console.error(`allowlist.json: ${p}`); process.exit(1); }

  const excused = [];
  const found = scanTree(REPO, allowlist, SCAN_ROOTS, excused);
  const counts = countByFile(found);
  const hasBaseline = existsSync(BASELINE_PATH);
  const baseline = hasBaseline && !args.has('--strict') ? readJson(BASELINE_PATH, null) : null;

  if (args.has('--init-baseline')) {
    if (hasBaseline && !args.has('--force')) { console.error('baseline.json already exists. Use --update to lower it. It is never raised. (--init-baseline --force is for regenerating it before the check goes live, and a change to baseline.json needs the tokens owner\'s approval.)'); process.exit(1); }
    writeFileSync(BASELINE_PATH, `${JSON.stringify({ version: 1, rules: RULES, note: 'Violations recorded on creation. A count may only fall. This file is deleted on Thu 17 Dec 2026, after which the check is strict everywhere (CR-99).', files: counts }, null, 2)}\n`);
    console.log(`wrote baseline.json with ${total(counts)} violations in ${Object.keys(counts).length} files`);
    return;
  }

  if (args.has('--update')) {
    if (!hasBaseline) { console.error('There is no baseline.json to lower. The check is strict.'); process.exit(1); }
    const doc = readJson(BASELINE_PATH, { files: {} });
    const next = lowered(counts, doc);
    writeFileSync(BASELINE_PATH, `${JSON.stringify({ ...doc, files: next }, null, 2)}\n`);
    console.log(`baseline lowered from ${total(doc.files)} to ${total(next)} violations`);
    return;
  }

  const againstIdx = process.argv.indexOf('--against');
  if (againstIdx >= 0) {
    const basePath = process.argv[againstIdx + 1];
    const current = hasBaseline ? readJson(BASELINE_PATH, null) : null;
    const base = basePath && existsSync(basePath) ? readJson(basePath, null) : null;
    if (current && base) {
      const raised = baselineRises(base, current);
      if (raised.length) {
        const dropped = raised.filter((r) => r.file === '(rules)');
        const counts = raised.filter((r) => r.file !== '(rules)');
        if (counts.length) {
          console.error(`FAIL: baseline.json was raised above the target branch's copy in ${counts.length} place(s). The baseline may only shrink:`);
          for (const r of counts.slice(0, 20)) console.error(`  ${r.file} [${r.rule}] ${r.was} -> ${r.now}`);
          console.error('If your branch is behind the target branch, update it from the target and run again: a sweep that lowered the baseline there makes an older branch look as if it raised it.');
        }
        if (dropped.length) {
          console.error(`FAIL: baseline.json no longer lists ${dropped.map((r) => r.rule).join(', ')} in "rules", but the target branch's baseline covers ${dropped.length === 1 ? 'it' : 'them'}.`);
          console.error('A rule cannot be dropped from the baseline: that would switch its ratchet off. Keep the "rules" list as it is on the target branch (a rule is only ever added, by a change to the checker that the tokens owner approves).');
        }
        process.exit(1);
      }
      console.log('baseline.json has not been raised above the target branch');
    } else {
      console.log('no baseline on the target branch (or none here): nothing to compare against');
    }
  }

  report(counts, found);
  if (excused.length) {
    console.log(`${excused.length} violation(s) excused with design-ok. They are not removed when the baseline is deleted, so each needs a reason a reviewer accepts:`);
    for (const e of excused.slice(0, 25)) console.log(`  ${e.file}:${e.line} [${e.rule}] ${e.reason}`);
  } else {
    console.log('no design-ok excusals');
  }
  const { rises, falls } = compare(counts, baseline);
  if (!baseline) console.log(hasBaseline ? 'strict mode (--strict): the baseline is ignored' : 'no baseline.json: strict mode, zero violations allowed');
  if (falls.length) console.log(`${falls.length} count(s) fell below the baseline: run \`node packages/design-tokens/scripts/check-design-tokens.mjs --update\` to lock in the improvement.`);

  if (rises.length) {
    console.error(`\nFAIL: ${rises.length} rule count(s) rose above the ${baseline ? 'baseline' : 'allowed zero'}:`);
    for (const r of rises.slice(0, 40)) {
      console.error(`\n  ${r.file}  [${r.rule}]  ${r.was} -> ${r.now}`);
      for (const v of found.get(r.file).filter((x) => x.rule === r.rule).slice(0, 8)) console.error(`    line ${v.line}: ${v.text}`);
    }
    console.error('\nUse a token from packages/design-tokens (docs/design-system/DESIGN_SYSTEM.md). A document whose layout an external form dictates goes in allowlist.json with its reason.');
    process.exit(1);
  }
  console.log('design-token check passed');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main();
