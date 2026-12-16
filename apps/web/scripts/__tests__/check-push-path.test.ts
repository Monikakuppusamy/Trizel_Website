import { readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { HISTORIC, PUSH_DIR, pushPathProblems, seedWord, selfTest } from '../check-push-path.mjs';

/**
 * TRZ-533: no seed or demo file in the production push path, which is apps/web/supabase/migrations
 * (`supabase db push --remote`). The check runs before `next build`.
 */

const MIGRATIONS = resolve(__dirname, '..', '..', PUSH_DIR);

describe('what counts as a seed or demo file', () => {
  it.each([
    '20990101000000_seed_demo_accounts.sql',
    '20990101000001_add-sample-cards.sql',
    '20990101000002_test.sql',
    '20990101000003_lane.fixtures.sql',
    '20990101000004_MOCK_rows.sql',
    '20990101000005_dummy_invoices.sql',
  ])('%s is one', (name) => {
    expect(seedWord(name)).not.toBeNull();
  });

  it.each([
    '20990101000006_attest_invoices.sql',
    '20990101000007_seedling_table.sql',
    '20990101000008_contest.sql',
    '20990101000009_testimonials.sql',
    '20990101000010_rate_card_uploads.sql',
    '20260823200036_dom144_spend_authorisation_write_gate.sql',
  ])('%s is not', (name) => {
    expect(seedWord(name)).toBeNull();
  });
});

describe('the push path', () => {
  it('as it is in the repository: no seed or demo file beyond the eleven named', () => {
    const names = readdirSync(MIGRATIONS).filter((n) => !n.startsWith('.'));
    expect(pushPathProblems(names).problems).toEqual([]);
    expect(Object.keys(HISTORIC)).toHaveLength(11);
  });

  it('a new seed file in it fails, naming the file and the word', () => {
    const { problems } = pushPathProblems(['20990101000000_seed_demo_accounts.sql', ...Object.keys(HISTORIC)]);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('20990101000000_seed_demo_accounts.sql');
    expect(problems[0]).toContain('"seed"');
  });

  it('a HISTORIC entry whose file is gone fails, so the list cannot outlive what it excuses', () => {
    const [first, ...rest] = Object.keys(HISTORIC);
    const { problems } = pushPathProblems(rest);
    expect(problems).toEqual([`${first}: listed in HISTORIC but not in the push path; take it off the list.`]);
  });

  it('every HISTORIC entry gives a reason', () => {
    for (const reason of Object.values(HISTORIC)) expect(reason.length).toBeGreaterThan(20);
  });
});

it('its self-test passes', () => {
  expect(selfTest()).toBe(0);
});

it('the seed files themselves live outside the push path', () => {
  expect(readdirSync(join(MIGRATIONS, '..'))).toContain('seeds');
});
