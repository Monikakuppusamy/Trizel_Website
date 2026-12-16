/**
 * TRZ-369 · 1A-SEC-011 · the public pages may state only what the repository can evidence.
 *
 * Scans every source file of the marketing pages (the landing page, the stats strip, the three alternative
 * pages, the legal and FAQ pages) and every translation file. A certification word, "Fortune 500", "GDPR
 * compliant", an uptime percentage or a customer, shipment, carrier, node or country count may appear only
 * inside a sentence listed under "Allowed claims" in ../CLAIMS.md, with its evidence. Anything else fails here,
 * naming the file and line.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const MARKETING_DIR = join(HERE, '..');
const LOCALES_DIR = join(HERE, '..', '..', '..', 'public', 'locales');
const CLAIMS_FILE = join(MARKETING_DIR, 'CLAIMS.md');

/** What may not appear unless an allowed claim covers it. The first four are the issue's own list. */
export const FORBIDDEN: ReadonlyArray<{ name: string; re: RegExp }> = [
  { name: 'SOC 2', re: /\bSOC\s*-?\s*2\b/i },
  { name: 'ISO 27001', re: /\bISO\s*\/?\s*(IEC\s*)?27001\b/i },
  { name: 'certified', re: /\bcertified\b/i },
  { name: 'Fortune 500', re: /\bFortune\s*500\b/i },
  { name: 'GDPR compliant', re: /\bGDPR[\s-]*compliant\b/i },
  { name: 'uptime percentage', re: /\b9\d(\.\d+)?\s*%[^.\n]{0,40}\b(uptime|availability|SLA)\b|\b(uptime|availability)\b[^.\n]{0,40}\b9\d(\.\d+)?\s*%/i },
  { name: 'count of customers, shipments, carriers, nodes or countries', re: /\b\d[\d,.]*\s*(\+|k\+|m\+|million|thousand)\s*(logistics\s+)?(companies|enterprises|enterprise clients|clients|customers|teams|shipments|operations|carriers|countries|nodes)\b/i },
  { name: 'stat value', re: /value:\s*['"`]\s*(\d[\d,.]*\s*(\+|k\+|M\+)|9\d(\.\d+)?%)\s*['"`]/ },
];

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (name === '__tests__' || name === 'node_modules') continue;
      walk(p, out);
    } else if (/\.(tsx?|jsx?|mdx?|json)$/.test(name) && p !== CLAIMS_FILE) {
      out.push(p);
    }
  }
  return out;
}

/** The first column of the "Allowed claims" table in CLAIMS.md. */
export function allowedClaims(markdown: string): string[] {
  const section = markdown.split(/^## /m).find((s) => s.startsWith('Allowed claims')) ?? '';
  return section
    .split('\n')
    .filter((l) => l.startsWith('|') && !/^\|\s*-/.test(l) && !/^\|\s*Claim\s*\|/.test(l))
    .map((l) => l.split('|')[1]!.trim())
    .filter(Boolean);
}

/** Every line of `text` that carries a forbidden pattern no allowed claim covers. */
export function violations(text: string, allowed: readonly string[]): Array<{ line: number; rule: string; text: string }> {
  const found: Array<{ line: number; rule: string; text: string }> = [];
  text.split('\n').forEach((raw, i) => {
    for (const f of FORBIDDEN) {
      if (!f.re.test(raw)) continue;
      const covered = allowed.some((a) => raw.toLowerCase().includes(a.toLowerCase()));
      if (!covered) found.push({ line: i + 1, rule: f.name, text: raw.trim().slice(0, 120) });
    }
  });
  return found;
}

describe('TRZ-369 · the public pages carry no claim the repository cannot evidence', () => {
  const allowed = allowedClaims(readFileSync(CLAIMS_FILE, 'utf8'));
  const files = [...walk(MARKETING_DIR), ...walk(LOCALES_DIR)];

  it('reads the allowed-claims list and finds the pages it guards', () => {
    expect(allowed.length, 'CLAIMS.md lists its allowed claims').toBeGreaterThan(5);
    const names = files.map((f) => relative(MARKETING_DIR, f).split(sep).join('/'));
    for (const must of ['page.tsx', 'page-option1.tsx', 'page-option2.tsx', 'page-option3.tsx', '_components/stats-section.tsx']) {
      expect(names, `the scan covers ${must}`).toContain(must);
    }
    expect(files.some((f) => f.endsWith(`${sep}marketing.json`)), 'the scan covers the translation files').toBe(true);
  });

  it('every forbidden word or figure on a public page sits inside an allowed claim', () => {
    const report = files.flatMap((f) =>
      violations(readFileSync(f, 'utf8'), allowed).map((v) => `${relative(join(MARKETING_DIR, '..', '..'), f)}:${v.line} [${v.rule}] ${v.text}`));
    expect(report, 'remove the claim, or evidence it and list it in app/(marketing)/CLAIMS.md with Sai\'s agreement').toEqual([]);
  });

  it('the detector fails on each kind of claim it exists to stop (so a passing scan means something)', () => {
    const planted = [
      'SOC 2 Type II certified with end-to-end encryption',
      'SOC 2, ISO 27001, and GDPR compliant infrastructure.',
      'Trusted by Fortune 500 Companies',
      "{ value: '99.9%', label: 'Platform uptime' },",
      "{ value: '10M+', label: 'Shipments tracked' },",
      'Join 500+ companies already using Trizel',
      'Access trusted agents in 150+ countries instantly',
      'One-click booking with 200+ carriers',
      '99.9% uptime guaranteed',
    ];
    for (const line of planted) expect(violations(line, allowed).length, line).toBeGreaterThan(0);
    // and the replacements in this change pass
    for (const line of ['Rate cards, invoice audit and shipment tracking in one platform', "{ value: 'Rate cards', label: 'Versioned, approved, compared' },"]) {
      expect(violations(line, allowed), line).toEqual([]);
    }
  });
});
