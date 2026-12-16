import 'server-only';

import { timingSafeEqual } from 'node:crypto';

/**
 * TRZ-314 · may this request run a cron job?
 *
 * Vercel sends `Authorization: Bearer <CRON_SECRET>` to a cron route when the project sets CRON_SECRET. The routes used
 * to check the header only `if (process.env.CRON_SECRET)`, so in an environment without the secret every cron route
 * ran for anyone who called it, with the service role; one compared against `Bearer ${process.env.CRON_SECRET}`, which
 * accepted the literal `Bearer undefined` there.
 *
 * This fails closed: without a CRON_SECRET nothing is authorised, and the header is compared in constant time. An
 * environment that runs crons must set CRON_SECRET (docs/infra/01-devops.md).
 */
export function cronRequestRefusal(
  authorizationHeader: string | null,
  secret: string | undefined = process.env.CRON_SECRET,
): 'no-secret' | 'bad-header' | null {
  if (!secret) return 'no-secret';

  const given = Buffer.from(authorizationHeader ?? '');
  const expected = Buffer.from(`Bearer ${secret}`);

  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return 'bad-header';
  }

  return null;
}
