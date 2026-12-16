import { describe, expect, it } from 'vitest';

import {
  FilterValueError,
  MAX_FILTER_SEARCH_LENGTH,
  MAX_FILTER_VALUE_LENGTH,
  boundedSearchTerm,
  filterContains,
  filterUuid,
  filterValue,
  isUuid,
} from '../postgrest-filter';
import { parseLogicTree } from '~/test/postgrest-logic-tree';

const HOSTILE = [
  'a,b',
  'x)',
  'x),id.gt.0',
  ',id.not.is.null',
  'or=(id.eq.1)',
  'x.eq.1',
  '"',
  '\\',
  '\\"',
  'x\\",id.gt.0,name.eq.\\"y',
  '",id.gt.0,name.eq."',
  "it's",
  '%_*',
  'and(id.gt.0)',
  'a\u0000b',
  'नमस्ते,()',
];

describe('the PostgREST model used by these tests', () => {
  it('reads an unquoted splice the way PostgREST does, so it can show the injection the helper prevents', () => {
    const term = 'x%,id.not.is.null';
    expect(parseLogicTree(`name.ilike.%${term},code.ilike.%x%`)).toHaveLength(3);
  });

  it('reads quoted values with backslash escapes', () => {
    expect(parseLogicTree('name.eq."a,b",code.eq."q\\"r"')).toEqual([
      { column: 'name', operator: 'eq', value: 'a,b' },
      { column: 'code', operator: 'eq', value: 'q"r' },
    ]);
  });
});

describe('filterValue', () => {
  it('quotes a plain value and leaves its text as it is', () => {
    expect(filterValue('INMAA')).toBe('"INMAA"');
    expect(filterValue(42)).toBe('"42"');
    expect(parseLogicTree(`code.eq.${filterValue('IN MAA')}`)).toEqual([{ column: 'code', operator: 'eq', value: 'IN MAA' }]);
  });

  it.each(HOSTILE)('keeps %j as one operand that reads back exactly', (input) => {
    const leaves = parseLogicTree(`a.eq.${filterValue(input)},b.ilike.${filterValue(input)}`);
    expect(leaves).toEqual([
      { column: 'a', operator: 'eq', value: input },
      { column: 'b', operator: 'ilike', value: input },
    ]);
  });

  it('refuses a value longer than the cap instead of sending it', () => {
    expect(() => filterValue('x'.repeat(MAX_FILTER_VALUE_LENGTH))).not.toThrow();
    expect(() => filterValue('x'.repeat(MAX_FILTER_VALUE_LENGTH + 1))).toThrow(FilterValueError);
    expect(() => filterValue('x'.repeat(100_000))).toThrow(FilterValueError);
  });
});

describe('filterContains', () => {
  it('builds the same %term% pattern a search box sent before, now quoted', () => {
    expect(filterContains('acme')).toBe('"%acme%"');
    expect(filterContains('  acme  ')).toBe('"%acme%"');
    expect(parseLogicTree(`name.ilike.${filterContains('acme')}`)).toEqual([{ column: 'name', operator: 'ilike', value: '%acme%' }]);
  });

  it.each(HOSTILE)('keeps %j inside one ilike operand on each column', (input) => {
    const leaves = parseLogicTree(`name.ilike.${filterContains(input)},code.ilike.${filterContains(input)}`);
    expect(leaves).toHaveLength(2);
    expect(leaves.map((l) => l.column)).toEqual(['name', 'code']);
    for (const l of leaves) {
      expect(l.operator).toBe('ilike');
      expect(l.value).toBe(`%${input.trim()}%`);
    }
  });

  it('cuts a very long term to the cap, so the request stays bounded', () => {
    const long = 'a,'.repeat(50_000);
    const out = filterContains(long);
    expect(out.length).toBeLessThanOrEqual(MAX_FILTER_SEARCH_LENGTH * 2 + 4);
    const leaves = parseLogicTree(`name.ilike.${out}`);
    expect(leaves).toHaveLength(1);
    expect(leaves[0]!.value.length).toBeLessThanOrEqual(MAX_FILTER_SEARCH_LENGTH + 2);
  });

  it('takes a custom cap', () => {
    expect(filterContains('abcdef', 3)).toBe('"%abc%"');
  });
});

describe('boundedSearchTerm', () => {
  it('trims, cuts and treats a missing term as empty', () => {
    expect(boundedSearchTerm('  ab  ')).toBe('ab');
    expect(boundedSearchTerm(undefined)).toBe('');
    expect(boundedSearchTerm(null)).toBe('');
    expect(boundedSearchTerm('x'.repeat(500)).length).toBe(MAX_FILTER_SEARCH_LENGTH);
  });
});

describe('filterUuid', () => {
  const id = '3f2b8c1e-9a4d-4e7f-8b2c-1d5e6f7a8b9c';

  it('passes a uuid through unchanged, in any case and version', () => {
    expect(filterUuid(id)).toBe(id);
    expect(filterUuid(id.toUpperCase())).toBe(id.toUpperCase());
    expect(filterUuid('00000000-0000-0000-0000-000000000001')).toBe('00000000-0000-0000-0000-000000000001');
    expect(isUuid(id)).toBe(true);
  });

  it.each([
    ...HOSTILE,
    '',
    `${id},id.gt.0`,
    `${id})`,
    ` ${id}`,
    `${id}\n`,
    id.slice(0, -1),
    'x'.repeat(10_000),
  ])('refuses %j', (input) => {
    expect(() => filterUuid(input)).toThrow(FilterValueError);
    expect(isUuid(input)).toBe(false);
  });

  it.each([undefined, null, 42, {}, [id]])('refuses a non-string %j', (input) => {
    expect(() => filterUuid(input)).toThrow(FilterValueError);
  });
});
