import { describe, expect, it } from 'vitest';

import {
  STALE_IMPORT_MS,
  attachmentsUnderOwnFolder,
  statusForAlreadyClaimedMail,
} from '../shipment-email-guards';

const ACCOUNT_A = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const ACCOUNT_B = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
const EMAIL = 'cccccccc-3333-4333-8333-cccccccccccc';
const OTHER_EMAIL = 'dddddddd-4444-4444-8444-dddddddddddd';

const row = (storage_path: string) => ({
  file_name: 'shipments.csv',
  mime_type: 'text/csv',
  size_bytes: 10,
  storage_path,
});

describe('attachmentsUnderOwnFolder', () => {
  it('keeps a path under the mail own account and email folder (what the ingest route writes)', () => {
    const rows = [row(`${ACCOUNT_A}/${EMAIL}/shipments.csv`)];
    expect(attachmentsUnderOwnFolder(rows, ACCOUNT_A, EMAIL)).toEqual(rows);
  });

  it('refuses a path that names another tenant object', () => {
    const rows = [row(`${ACCOUNT_B}/${EMAIL}/shipments.csv`)];
    expect(attachmentsUnderOwnFolder(rows, ACCOUNT_A, EMAIL)).toEqual([]);
  });

  it('refuses a path under the right account but another email folder', () => {
    const rows = [row(`${ACCOUNT_A}/${OTHER_EMAIL}/shipments.csv`)];
    expect(attachmentsUnderOwnFolder(rows, ACCOUNT_A, EMAIL)).toEqual([]);
  });

  it('refuses traversal, a bare name and an empty path', () => {
    const rows = [
      row(`${ACCOUNT_A}/${EMAIL}/../${ACCOUNT_B}/${EMAIL}/x.csv`),
      row('shipments.csv'),
      row(''),
      row(`${ACCOUNT_A}/${EMAIL}`),
    ];
    expect(attachmentsUnderOwnFolder(rows, ACCOUNT_A, EMAIL)).toEqual([]);
  });

  it('keeps the owned row and drops a planted one beside it', () => {
    const own = row(`${ACCOUNT_A}/${EMAIL}/real.csv`);
    const planted = row(`${ACCOUNT_B}/${EMAIL}/secret.csv`);
    expect(attachmentsUnderOwnFolder([planted, own], ACCOUNT_A, EMAIL)).toEqual([own]);
  });
});

describe('statusForAlreadyClaimedMail', () => {
  const NOW = Date.parse('2026-11-09T12:00:00Z');
  const RECENT = '2026-11-09T11:50:00Z'; // 10 minutes ago
  const OLD = '2026-11-09T10:00:00Z'; // 2 hours ago

  it('settles a mail whose import was processed as processed', () => {
    expect(statusForAlreadyClaimedMail('processed', RECENT, NOW)).toBe('processed');
  });

  it('settles a mail whose import failed or was rejected as failed', () => {
    expect(statusForAlreadyClaimedMail('failed', RECENT, NOW)).toBe('failed');
    expect(statusForAlreadyClaimedMail('rejected', OLD, NOW)).toBe('failed');
  });

  it('leaves a mail alone while its import may still be running', () => {
    expect(statusForAlreadyClaimedMail('processing', RECENT, NOW)).toBeNull();
    expect(statusForAlreadyClaimedMail('pending', RECENT, NOW)).toBeNull();
  });

  it('marks a mail failed when its import was abandoned by a run that died', () => {
    expect(statusForAlreadyClaimedMail('processing', OLD, NOW)).toBe('failed');
    expect(statusForAlreadyClaimedMail('pending', OLD, NOW)).toBe('failed');
    expect(STALE_IMPORT_MS).toBe(30 * 60 * 1000);
  });

  it('leaves a mail alone when the import is unknown or has no usable timestamp', () => {
    expect(statusForAlreadyClaimedMail(null, null, NOW)).toBeNull();
    expect(statusForAlreadyClaimedMail(undefined, undefined, NOW)).toBeNull();
    expect(statusForAlreadyClaimedMail('anything else', OLD, NOW)).toBeNull();
    expect(statusForAlreadyClaimedMail('processing', null, NOW)).toBeNull();
    expect(statusForAlreadyClaimedMail('processing', 'not a date', NOW)).toBeNull();
  });
});
