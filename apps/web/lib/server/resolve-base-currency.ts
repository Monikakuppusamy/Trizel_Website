import 'server-only';

import { cache } from 'react';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { DEFAULT_BASE_CURRENCY } from '~/lib/base-currency';

export { DEFAULT_BASE_CURRENCY };

/**
 * The currency the user or their organisation has actually CHOSEN, or null when
 * neither has.
 *
 * Separate from resolveBaseCurrency() because some callers have a better
 * fallback than the app default. Pricing a purchase order, for instance, falls
 * back to the rate card's own base currency before reaching for AUD — quoting a
 * EUR card in AUD because nobody set a preference would be worse than quoting
 * it in EUR. Those callers need to know that nothing was chosen, which a
 * defaulted string cannot tell them.
 */
export const resolveBaseCurrencyPreference = cache(
  async function resolveBaseCurrencyPreference(
    userId: string,
    accountId?: string | null,
  ): Promise<string | null> {
    return resolveBaseCurrencyInternal(userId, accountId);
  },
);

/**
 * The currency amounts should be presented in for this user, in this workspace.
 *
 * Precedence is `personal override -> organisation default -> app default`.
 *
 * Wrapped in React cache(): a page that resolves this in several server
 * components pays for one query per request, not one per caller.
 */
export const resolveBaseCurrency = cache(async function resolveBaseCurrency(
  userId: string,
  accountId?: string | null,
): Promise<string> {
  return (
    (await resolveBaseCurrencyInternal(userId, accountId)) ??
    DEFAULT_BASE_CURRENCY
  );
});

/**
 * Personal accounts and team accounts are both rows in public.accounts and a
 * personal account's id IS the user id, so both candidates come back in a
 * single query rather than one round trip each.
 */
async function resolveBaseCurrencyInternal(
  userId: string,
  accountId?: string | null,
): Promise<string | null> {
  const client = getSupabaseServerClient();

  // Guard the personal-workspace case, where accountId is the personal account
  // and therefore identical to userId — .in() with a duplicate is wasteful and
  // makes the "team" lookup below meaningless.
  const isTeamWorkspace = Boolean(accountId) && accountId !== userId;
  const ids = isTeamWorkspace ? [userId, accountId as string] : [userId];

  const { data, error } = await client
    .from('accounts')
    .select('id, base_currency')
    .in('id', ids);

  // Currency is presentation, not authorisation — a failed read should fall
  // through to the caller's own fallback, not break the page.
  if (error || !data) {
    return null;
  }

  const personal = data.find((row) => row.id === userId)?.base_currency;

  const team = isTeamWorkspace
    ? data.find((row) => row.id === accountId)?.base_currency
    : null;

  return personal ?? team ?? null;
}

/**
 * The currency options offered by both settings cards, from the admin-managed
 * `currencies` reference table — the same source the rate-card comparison
 * selector reads, so the two never drift apart.
 */
export const loadCurrencyOptions = cache(
  async function loadCurrencyOptions(): Promise<
    Array<{ code: string; description: string | null }>
  > {
    const client = getSupabaseServerClient();

    const { data, error } = await client
      .from('currencies')
      .select('currency_code, description')
      .order('currency_code');

    if (error || !data) {
      return [];
    }

    return data.map((row) => ({
      code: row.currency_code,
      description: row.description,
    }));
  },
);
