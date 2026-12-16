'use server';

import { revalidatePath } from 'next/cache';
import { z } from 'zod';

import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

/**
 * `null` clears the setting, which means "inherit" — the organisation falls back
 * to the application default, a user falls back to their organisation.
 */
const SetBaseCurrencySchema = z.object({
  accountId: z.string().uuid(),
  baseCurrency: z
    .string()
    .length(3, 'Currency code must be 3 characters')
    .toUpperCase()
    .nullable(),
});

/**
 * @name setBaseCurrencyAction
 * @description Set (or clear) the base currency on an account row.
 *
 * Works for both roles this setting has: pass a team account id to set the
 * organisation default, or the user's personal account id to set their personal
 * override. Authorisation is deliberately left to RLS — the accounts_self_update
 * policy already allows exactly the right callers (row primary owner, or a
 * member holding settings.manage), so duplicating that check here would just
 * create a second copy that can drift from the database.
 */
export const setBaseCurrencyAction = enhanceAction(
  async function (data, user) {
    const logger = await getLogger();
    const ctx = {
      name: 'settings.base-currency',
      userId: user.id,
      accountId: data.accountId,
      baseCurrency: data.baseCurrency,
    };

    const client = getSupabaseServerClient();

    // Validate against the admin-managed reference table rather than a hardcoded
    // list, so an admin adding a currency makes it selectable without a deploy.
    if (data.baseCurrency !== null) {
      const { data: currency, error: currencyError } = await client
        .from('currencies')
        .select('currency_code')
        .eq('currency_code', data.baseCurrency)
        .maybeSingle();

      if (currencyError) {
        logger.error({ ...ctx, error: currencyError }, 'Currency lookup failed');
        throw new Error('Could not verify the selected currency');
      }

      if (!currency) {
        throw new Error(`Unknown currency code: ${data.baseCurrency}`);
      }
    }

    const { error } = await client
      .from('accounts')
      .update({ base_currency: data.baseCurrency })
      .eq('id', data.accountId);

    if (error) {
      logger.error({ ...ctx, error }, 'Failed to set base currency');
      throw new Error('Failed to update the base currency');
    }

    logger.info(ctx, 'Base currency updated');

    // Amounts are formatted from this value across the app, so a stale render
    // shows the old currency. layout scope covers both settings pages and every
    // module that reads the resolved value.
    revalidatePath('/home', 'layout');

    return { success: true as const };
  },
  {
    auth: true,
    schema: SetBaseCurrencySchema,
  },
);
