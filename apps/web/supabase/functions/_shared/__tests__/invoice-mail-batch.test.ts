import { describe, it, expect } from 'vitest';

import { selectMailBatch, type MailCandidate } from '../invoice-mail-batch';

const A = 'aaaaaaaa-1111-4111-8111-aaaaaaaaaaaa';
const B = 'bbbbbbbb-2222-4222-8222-bbbbbbbbbbbb';
const C = 'cccccccc-3333-4333-8333-cccccccccccc';

// minutes after a fixed origin
const mail = (id: string, account: string | null, minutes: number): MailCandidate => ({
  id,
  account_id: account,
  received_at: new Date(Date.parse('2026-11-01T00:00:00Z') + minutes * 60_000).toISOString(),
});

describe('selectMailBatch', () => {
  it('takes the oldest mail first', () => {
    const rows = [mail('m3', A, 30), mail('m1', A, 10), mail('m2', B, 20)];
    expect(selectMailBatch(rows, 5, 2)).toEqual(['m1', 'm2', 'm3']);
  });

  it('gives one account at most perAccount slots while others have mail', () => {
    // A has 8 old mails, B has one newer mail, C one newer still
    const rows = [
      ...Array.from({ length: 8 }, (_, i) => mail(`a${i}`, A, i)),
      mail('b0', B, 100),
      mail('c0', C, 200),
    ];
    const batch = selectMailBatch(rows, 5, 2);
    expect(batch).toHaveLength(5);
    expect(batch).toContain('b0');
    expect(batch).toContain('c0');
    expect(batch.filter((id) => id.startsWith('a'))).toHaveLength(3); // 2 on the first pass, 1 filler
  });

  it('lets a newer tenant in even when one tenant holds hundreds of older mails', () => {
    const rows = [...Array.from({ length: 600 }, (_, i) => mail(`a${i}`, A, i)), mail('b0', B, 10_000)];
    expect(selectMailBatch(rows, 5, 2)).toContain('b0');
  });

  it('fills the batch from one account when it is the only one with mail', () => {
    const rows = Array.from({ length: 9 }, (_, i) => mail(`a${i}`, A, i));
    expect(selectMailBatch(rows, 5, 2)).toEqual(['a0', 'a1', 'a2', 'a3', 'a4']);
  });

  it('never returns more than size, and returns fewer when fewer exist', () => {
    expect(selectMailBatch([mail('m1', A, 1)], 5, 2)).toEqual(['m1']);
    expect(selectMailBatch([], 5, 2)).toEqual([]);
    const many = Array.from({ length: 20 }, (_, i) => mail(`m${i}`, i % 2 ? A : B, i));
    expect(selectMailBatch(many, 5, 2)).toHaveLength(5);
  });

  it('counts a duplicated id once (the oldest-window and newest-window lists overlap)', () => {
    const m = mail('m1', A, 1);
    expect(selectMailBatch([m, m, mail('m2', B, 2)], 5, 2)).toEqual(['m1', 'm2']);
  });

  it('breaks a received_at tie by id and treats a missing account as its own bucket', () => {
    const rows = [mail('z', null, 5), mail('y', null, 5), mail('x', null, 5), mail('w', A, 5)];
    // null-account bucket gets 2 on the first pass (x, y), A gets w, the filler takes z
    expect(selectMailBatch(rows, 4, 2)).toEqual(['w', 'x', 'y', 'z']);
  });
});
