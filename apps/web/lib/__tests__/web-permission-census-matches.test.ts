import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import { PERMISSIONS } from '../permissions';

/**
 * domestic/migrations/tests/dom_web_permission_census.test.sql asserts properties of every permission
 * the web checks, over a list it keeps between two marker lines. That list is a mirror of
 * PERMISSIONS, and a mirror nobody checks drifts: a permission added here and not there would be
 * checked by the product and never by the census. This compares them in both directions.
 */

const CENSUS = join(
  __dirname,
  '../../../../domestic/migrations/tests/dom_web_permission_census.test.sql',
);

function censusList(): string[] {
  const sql = readFileSync(CENSUS, 'utf8');
  const begin = sql.indexOf('-- census:permissions:begin');
  const end = sql.indexOf('-- census:permissions:end');
  expect(begin, 'the census has lost its begin marker').toBeGreaterThan(-1);
  expect(end, 'the census has lost its end marker').toBeGreaterThan(begin);

  return [...sql.slice(begin, end).matchAll(/\('([a-z_]+\.[a-z_]+)'\)/g)].map(
    (m) => m[1]!,
  );
}

describe('the web permission census lists exactly PERMISSIONS', () => {
  it('parses a non-empty list, so two empty lists cannot pass as agreement', () => {
    expect(censusList().length).toBeGreaterThan(0);
    expect(censusList().length).toBe(Object.keys(PERMISSIONS).length);
  });

  it('lists every PERMISSIONS value', () => {
    const listed = censusList();
    const missing = Object.values(PERMISSIONS).filter(
      (p) => !listed.includes(p),
    );
    expect(
      missing,
      'these permissions are checked by the web but not in dom_web_permission_census.test.sql',
    ).toEqual([]);
  });

  it('lists nothing that is not a PERMISSIONS value, and nothing twice', () => {
    const listed = censusList();
    const values: string[] = Object.values(PERMISSIONS);
    expect(listed.filter((p) => !values.includes(p))).toEqual([]);
    expect(new Set(listed).size).toBe(listed.length);
  });
});
