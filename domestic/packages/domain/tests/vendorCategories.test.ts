/**
 * TRZ-072 · OQ-043 · the vendor category list is the six OQ-043 fixes, the same in the migrations and in the code.
 *
 * OQ-043 (requirements workbook v0.3, sheet 11) freezes six vendor categories: Airline, Pickup transporter, Delivery transporter,
 * Interbranch, Destination agent or partner, Airport terminal or CFS handling. The database holds them as the enum
 * public.vendor_category (dom078 creates it with four, dom187 adds two). The boundary holds them as VENDOR_CATEGORIES in
 * src/rateCardService.ts, which CreateVendorSchema and the list filter use.
 *
 * WHAT THIS ASKS. It reads the migrations in filename order (the apply order), rebuilds the enum from its `create type` and every
 * `alter type ... add value` after it, and asserts that this equals VENDOR_CATEGORIES and equals the six, in order. So:
 *   * a seventh value in the code without a migration fails (code and migrations disagree);
 *   * a seventh value in a migration without the code fails (the same);
 *   * a seventh in both fails too, because the six are written here: changing the frozen list means changing this test as well.
 * migrations/tests/ven_vendor_categories.test.sql asserts the same six against the database the clean room builds.
 *
 * WHAT IT READS. Line comments and block comments are removed first, so prose naming a category is never read as a statement. Any
 * other statement that changes the type's labels (rename value, drop and re-create, rename type) makes the reader refuse, rather
 * than guess what the enum became. The reader is shown to fail on synthetic migration sets before its answer on the real set is
 * trusted. No database, no network: a pure unit suite, found by step 5b of the clean room.
 */
import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { VENDOR_CATEGORIES, VendorCategorySchema } from '../src/rateCardService.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const MIGRATIONS = join(ROOT, '..', 'apps', 'web', 'supabase', 'migrations');

/** OQ-043's six, in OQ-043's order. Changing this list is changing the frozen list: it needs a migration and a decision. */
const OQ_043 = [
  'airline',
  'pickup_transport',
  'delivery_transport',
  'interbranch',
  'destination_agent',
  'terminal_handling',
];

interface Source {
  name: string;
  sql: string;
}

function stripComments(sql: string): string {
  return sql.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/--[^\n]*/g, '');
}

/** The labels of public.vendor_category after applying `sources` in order. Throws when a statement changes the type in a way it does not read. */
export function rebuildVendorCategory(sources: Source[]): string[] {
  let labels: string[] | null = null;
  const TYPE = String.raw`(?:public\.)?"?vendor_category"?`;
  const create = new RegExp(String.raw`create\s+type\s+${TYPE}\s+as\s+enum\s*\(([^)]*)\)`, 'gi');
  const add = new RegExp(
    String.raw`alter\s+type\s+${TYPE}\s+add\s+value\s+(?:if\s+not\s+exists\s+)?'([^']+)'(?:\s+(before|after)\s+'([^']+)')?`,
    'gi',
  );
  const other = new RegExp(String.raw`(?:alter\s+type\s+${TYPE}\s+(?!add\s+value)\w+|drop\s+type\s+(?:if\s+exists\s+)?${TYPE}\b)`, 'gi');

  for (const { name, sql } of sources) {
    const text = stripComments(sql);
    const unread = text.match(other);
    if (unread) throw new Error(`${name}: changes public.vendor_category in a way this reader does not follow: ${unread[0]}`);

    const events: { at: number; apply: () => void }[] = [];
    for (const m of text.matchAll(create)) {
      events.push({
        at: m.index ?? 0,
        apply: () => {
          if (labels) throw new Error(`${name}: creates public.vendor_category a second time`);
          labels = [...m[1]!.matchAll(/'([^']+)'/g)].map((l) => l[1]!);
        },
      });
    }
    for (const m of text.matchAll(add)) {
      events.push({
        at: m.index ?? 0,
        apply: () => {
          if (!labels) throw new Error(`${name}: adds '${m[1]}' to public.vendor_category before it is created`);
          const [, value, where, anchor] = m;
          if (labels.includes(value!)) return; // `if not exists`, or a re-run: the label is already there
          if (!where) {
            labels.push(value!);
            return;
          }
          const i = labels.indexOf(anchor!);
          if (i < 0) throw new Error(`${name}: adds '${value}' ${where} '${anchor}', which public.vendor_category does not carry`);
          labels.splice(where.toLowerCase() === 'before' ? i : i + 1, 0, value!);
        },
      });
    }
    events.sort((a, b) => a.at - b.at).forEach((e) => e.apply());
  }

  if (!labels) throw new Error('no migration creates public.vendor_category');
  return labels;
}

function realMigrations(): Source[] {
  return readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort()
    .map((name) => ({ name, sql: readFileSync(join(MIGRATIONS, name), 'utf8') }));
}

describe('vendor categories (OQ-043)', () => {
  it('the reader follows a create, plain adds and positioned adds, and ignores prose', () => {
    expect(
      rebuildVendorCategory([
        { name: 'a.sql', sql: `-- create type public.vendor_category as enum ('nope');\ncreate type public.vendor_category as enum ('a','c');` },
        { name: 'b.sql', sql: `alter type public.vendor_category add value if not exists 'd';\n/* alter type public.vendor_category add value 'x'; */` },
        { name: 'c.sql', sql: `alter type public.vendor_category add value 'b' after 'a'; alter type vendor_category add value 'z' before 'a';` },
        { name: 'd.sql', sql: `alter type public.vendor_category add value if not exists 'd';` },
      ]),
    ).toEqual(['z', 'a', 'b', 'c', 'd']);
  });

  it('the reader refuses what it cannot follow, rather than guessing', () => {
    expect(() => rebuildVendorCategory([{ name: 'x.sql', sql: `select 1;` }])).toThrow(/no migration creates/);
    expect(() =>
      rebuildVendorCategory([
        { name: 'a.sql', sql: `create type public.vendor_category as enum ('a');` },
        { name: 'b.sql', sql: `alter type public.vendor_category rename value 'a' to 'b';` },
      ]),
    ).toThrow(/b\.sql: changes public\.vendor_category/);
    expect(() =>
      rebuildVendorCategory([
        { name: 'a.sql', sql: `create type public.vendor_category as enum ('a');` },
        { name: 'b.sql', sql: `drop type if exists public.vendor_category;` },
      ]),
    ).toThrow(/b\.sql: changes public\.vendor_category/);
    expect(() =>
      rebuildVendorCategory([{ name: 'a.sql', sql: `alter type public.vendor_category add value 'a';` }]),
    ).toThrow(/before it is created/);
  });

  it('a seventh value added by a migration alone is told apart from the six', () => {
    const withSeventh = [...realMigrations(), { name: '99999999999999_seventh.sql', sql: `alter type public.vendor_category add value 'freight_forwarder';` }];
    expect(rebuildVendorCategory(withSeventh)).not.toEqual([...VENDOR_CATEGORIES]);
  });

  it('the migrations build exactly the six OQ-043 categories, in OQ-043 order', () => {
    expect(rebuildVendorCategory(realMigrations())).toEqual(OQ_043);
  });

  it('the boundary list is exactly the six, the same as the migrations', () => {
    expect([...VENDOR_CATEGORIES]).toEqual(OQ_043);
    expect([...VENDOR_CATEGORIES]).toEqual(rebuildVendorCategory(realMigrations()));
  });

  it('the boundary schema refuses a category outside the six and a missing one', () => {
    for (const c of OQ_043) expect(VendorCategorySchema.safeParse(c).success).toBe(true);
    for (const c of ['other', 'freight_forwarder', 'Airline', '', undefined, null]) {
      expect(VendorCategorySchema.safeParse(c).success, String(c)).toBe(false);
    }
  });
});
