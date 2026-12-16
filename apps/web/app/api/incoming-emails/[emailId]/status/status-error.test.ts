import { describe, expect, it } from 'vitest';

import { statusUpdateErrorResponse } from './status-error';

describe('statusUpdateErrorResponse', () => {
  it('answers 429 with a readable message when the retry cap is reached (54000)', () => {
    const r = statusUpdateErrorResponse('54000');
    expect(r.status).toBe(429);
    expect(r.message).toContain('retried 3 times');
  });

  it('answers 429 with a readable message for a Retry inside the cooldown (55000)', () => {
    const r = statusUpdateErrorResponse('55000');
    expect(r.status).toBe(429);
    expect(r.message).toContain('wait a minute');
  });

  it('answers 403 for any other refused change (42501)', () => {
    expect(statusUpdateErrorResponse('42501').status).toBe(403);
  });

  it('keeps 500 for anything else, including no code', () => {
    expect(statusUpdateErrorResponse('22P02').status).toBe(500);
    expect(statusUpdateErrorResponse(undefined).status).toBe(500);
    expect(statusUpdateErrorResponse(null).status).toBe(500);
  });
});
