/**
 * Which inbound invoice mails one run of process-incoming-emails takes.
 *
 * Every row with status 'processing' is eligible, and each one costs an AI extraction
 * call on the platform key. Taking "any 5" lets one tenant that keeps many old mails in
 * 'processing' hold most of every batch. So:
 *   1. oldest first (received_at, then id), so an old backlog is worked off in order;
 *   2. at most `perAccount` slots per account on the first pass, so a tenant with a
 *      large backlog cannot take more than its share while other accounts have mail;
 *   3. slots still free after that go to the oldest remaining mail of anyone, so the
 *      batch is not left short when only one account has mail.
 * Pure and synchronous, so it can be tested without a database.
 */

export interface MailCandidate {
  id: string;
  account_id: string | null;
  received_at: string;
}

export const MAIL_BATCH_SIZE = 5;
export const MAIL_BATCH_PER_ACCOUNT = 2;

function compareOldestFirst(a: MailCandidate, b: MailCandidate): number {
  const ta = Date.parse(a.received_at);
  const tb = Date.parse(b.received_at);
  const byTime = (Number.isFinite(ta) ? ta : 0) - (Number.isFinite(tb) ? tb : 0);
  if (byTime !== 0) return byTime;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Returns the ids to process, oldest first. Duplicate ids in the input are counted once. */
export function selectMailBatch(
  candidates: readonly MailCandidate[],
  size: number = MAIL_BATCH_SIZE,
  perAccount: number = MAIL_BATCH_PER_ACCOUNT,
): string[] {
  const seen = new Set<string>();
  const unique: MailCandidate[] = [];
  for (const c of candidates) {
    if (!seen.has(c.id)) {
      seen.add(c.id);
      unique.push(c);
    }
  }
  unique.sort(compareOldestFirst);

  const taken = new Set<string>();
  const perAccountCount = new Map<string, number>();

  for (const c of unique) {
    if (taken.size >= size) break;
    const key = c.account_id ?? '';
    const used = perAccountCount.get(key) ?? 0;
    if (used < perAccount) {
      taken.add(c.id);
      perAccountCount.set(key, used + 1);
    }
  }
  for (const c of unique) {
    if (taken.size >= size) break;
    taken.add(c.id);
  }

  return unique.filter((c) => taken.has(c.id)).map((c) => c.id);
}
