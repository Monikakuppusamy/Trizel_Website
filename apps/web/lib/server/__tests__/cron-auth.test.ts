/**
 * TRZ-314 · a cron route runs only with the right CRON_SECRET, and refuses everything when the secret is not set.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

import { cronRequestRefusal } from '../cron-auth';

describe('cronRequestRefusal', () => {
  it('admits the exact bearer header', () => {
    expect(cronRequestRefusal('Bearer s3cret-value', 's3cret-value')).toBeNull();
  });

  it('refuses a wrong, missing or differently shaped header', () => {
    expect(cronRequestRefusal('Bearer wrong', 's3cret-value')).toBe('bad-header');
    expect(cronRequestRefusal(null, 's3cret-value')).toBe('bad-header');
    expect(cronRequestRefusal('s3cret-value', 's3cret-value')).toBe('bad-header');
    expect(cronRequestRefusal('Bearer s3cret-value ', 's3cret-value')).toBe('bad-header');
  });

  it('refuses everything when no secret is set, the literal `Bearer undefined` included', () => {
    expect(cronRequestRefusal('Bearer undefined', undefined)).toBe('no-secret');
    expect(cronRequestRefusal('Bearer ', '')).toBe('no-secret');
    expect(cronRequestRefusal(null, undefined)).toBe('no-secret');
  });
});

describe('every cron route', () => {
  const cronDir = resolve(__dirname, '..', '..', '..', 'app', 'api', 'cron');
  const routes = readdirSync(cronDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => join(cronDir, d.name, 'route.ts'));

  it.each(routes)('%s checks the request with cronRequestRefusal and not by hand', (file) => {
    const code = readFileSync(file, 'utf8');
    expect(code).toMatch(/cronRequestRefusal\(request\.headers\.get\('authorization'\)\)/);
    expect(code).not.toMatch(/if \(process\.env\.CRON_SECRET\)/);
    expect(code).not.toMatch(/`Bearer \$\{process\.env\.CRON_SECRET\}`/);
  });
});
