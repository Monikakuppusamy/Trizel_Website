'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  CreateAccountExchangeRateSchema,
  UpdateAccountExchangeRateSchema,
  DeleteAccountExchangeRateSchema,
} from '../schema/exchange-rate-schemas';

// ======================
// Data Fetching Functions
// ======================

export async function getAccountExchangeRates(accountId: string) {
  const supabase = getSupabaseServerClient();

  const { data, error } = await supabase
    .from('account_exchange_rates')
    .select('*')
    .eq('account_id', accountId)
    .order('effective_from', { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch account exchange rates: ${error.message}`);
  }

  return data;
}

// ======================
// Helper: Get account from slug
// ======================

async function getAccountFromHeaders() {
  const supabase = getSupabaseServerClient();
  const headers = await import('next/headers').then((m) => m.headers());
  const actionPath = headers.get('x-action-path') || '';
  const accountSlugMatch = actionPath.match(/\/home\/([^/]+)\//);

  if (!accountSlugMatch || !accountSlugMatch[1]) {
    throw new Error('Could not determine account from request path');
  }

  const accountSlug = accountSlugMatch[1];

  const { data: account, error: accountError } = await supabase
    .from('accounts')
    .select('id')
    .eq('slug', accountSlug)
    .single();

  if (accountError || !account) {
    throw new Error('Account not found');
  }

  return { accountId: account.id, accountSlug };
}

// ======================
// Exchange Rate Actions
// ======================

export const createAccountExchangeRateAction = enhanceAction(
  async (data, user) => {
    const supabase = getSupabaseServerClient();
    const { accountId, accountSlug } = await getAccountFromHeaders();

    // Check for existing active rate for the same currency pair
    const { data: existingRate } = await supabase
      .from('account_exchange_rates')
      .select('id')
      .eq('account_id', accountId)
      .eq('from_currency', data.from_currency)
      .eq('to_currency', data.to_currency)
      .eq('is_active', true)
      .is('effective_to', null)
      .maybeSingle();

    if (existingRate) {
      throw new Error(
        `An active rate already exists for ${data.from_currency} → ${data.to_currency}. Please update the existing rate or set an end date first.`
      );
    }

    const { error } = await supabase.from('account_exchange_rates').insert({
      account_id: accountId,
      from_currency: data.from_currency.toUpperCase(),
      to_currency: data.to_currency.toUpperCase(),
      rate: data.rate,
      effective_from: data.effective_from,
      effective_to: data.effective_to || null,
    });

    if (error) {
      throw new Error(`Failed to create exchange rate: ${error.message}`);
    }

    revalidatePath(`/home/${accountSlug}/settings/exchange-rates`);

    return { success: true };
  },
  {
    auth: true,
    schema: CreateAccountExchangeRateSchema,
  }
);

export const updateAccountExchangeRateAction = enhanceAction(
  async (data, user) => {
    const supabase = getSupabaseServerClient();
    const { accountSlug } = await getAccountFromHeaders();

    const { error } = await supabase
      .from('account_exchange_rates')
      .update({
        rate: data.rate,
        effective_from: data.effective_from,
        effective_to: data.effective_to || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.id);

    if (error) {
      throw new Error(`Failed to update exchange rate: ${error.message}`);
    }

    revalidatePath(`/home/${accountSlug}/settings/exchange-rates`);

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateAccountExchangeRateSchema,
  }
);

export const deleteAccountExchangeRateAction = enhanceAction(
  async (data, user) => {
    const supabase = getSupabaseServerClient();
    const { accountSlug } = await getAccountFromHeaders();

    const { error } = await supabase
      .from('account_exchange_rates')
      .delete()
      .eq('id', data.id);

    if (error) {
      throw new Error(`Failed to delete exchange rate: ${error.message}`);
    }

    revalidatePath(`/home/${accountSlug}/settings/exchange-rates`);

    return { success: true };
  },
  {
    auth: true,
    schema: DeleteAccountExchangeRateSchema,
  }
);
