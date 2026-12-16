/** The two copies of the "what does PAID read as" rule agree on every case (see ui-harness/src/shell/submissionStatus.ts). */
import { describe, it, expect } from 'vitest';
import { shownStatus as server } from './submissionStatus';
import { shownStatus as ui } from '../ui-harness/src/shell/submissionStatus';

const CASES: Array<[string, { submission_date?: string | null; courier_date?: string | null }, string]> = [
  ['PAID', { submission_date: '2026-10-01', courier_date: '2026-10-03' }, 'COURIERED'],
  ['PAID', { submission_date: '2026-10-01', courier_date: null }, 'SUBMITTED'],
  ['PAID', { submission_date: null, courier_date: null }, 'PENDING'],
  ['PAID', {}, 'PENDING'],
  ['PAID', { courier_date: '2026-10-03' }, 'COURIERED'],
  ['SUBMITTED', { submission_date: '2026-10-01' }, 'SUBMITTED'],
  ['COURIERED', {}, 'COURIERED'],
  ['CREDITED', { submission_date: '2026-10-01' }, 'CREDITED'],
  ['CANCELLED', {}, 'CANCELLED'],
  ['PENDING', {}, 'PENDING'],
];

describe('shownStatus', () => {
  for (const [status, dates, expected] of CASES) {
    it(`${status} with ${JSON.stringify(dates)} reads ${expected}, in both copies`, () => {
      expect(server(status, dates)).toBe(expected);
      expect(ui(status, dates)).toBe(expected);
    });
  }
});
