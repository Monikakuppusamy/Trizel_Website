'use server';

import { revalidatePath } from 'next/cache';

import { enhanceAction } from '@kit/next/actions';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  CreateAccountTaxRateSchema,
  UpdateAccountTaxRateSchema,
  DeleteAccountTaxRateSchema,
} from './schema/tax-rate-schemas';

// ======================
// Data Fetching Functions
// ======================

export async function getAccountTaxRates(accountId: string) {
  const supabase = getSupabaseServerClient();

  const { data, error } = await supabase
    .from('account_tax_rates')
    .select(
      `
      *,
      tax_type:tax_types(
        id,
        code,
        name,
        default_rate,
        jurisdiction:tax_jurisdictions(id, code, name)
      )
    `
    )
    .eq('account_id', accountId)
    .order('effective_from', { ascending: false });

  if (error) {
    throw new Error(`Failed to fetch account tax rates: ${error.message}`);
  }

  return data;
}

export async function getAvailableTaxTypes() {
  const supabase = getSupabaseServerClient();

  const { data, error } = await supabase
    .from('tax_types')
    .select(
      `
      id,
      code,
      name,
      default_rate,
      jurisdiction:tax_jurisdictions(id, code, name)
    `
    )
    .eq('is_active', true)
    .order('code');

  if (error) {
    throw new Error(`Failed to fetch tax types: ${error.message}`);
  }

  return data;
}

// ======================
// Tax Rate Actions
// ======================

export const createAccountTaxRateAction = enhanceAction(
  async (data, user) => {
    const supabase = getSupabaseServerClient();

    // Get account_id from the referrer path
    const headers = await import('next/headers').then((m) => m.headers());
    const actionPath = headers.get('x-action-path') || '';
    const accountSlugMatch = actionPath.match(/\/home\/([^/]+)\//);

    if (!accountSlugMatch || !accountSlugMatch[1]) {
      throw new Error('Could not determine account from request path');
    }

    const accountSlug = accountSlugMatch[1];

    // Get account ID from slug
    const { data: account, error: accountError } = await supabase
      .from('accounts')
      .select('id')
      .eq('slug', accountSlug)
      .single();

    if (accountError || !account) {
      throw new Error('Account not found');
    }

    // Check if this tax type already has an active rate for the account
    const { data: existingRate } = await supabase
      .from('account_tax_rates')
      .select('id')
      .eq('account_id', account.id)
      .eq('tax_type_id', data.tax_type_id)
      .is('effective_to', null)
      .single();

    if (existingRate) {
      throw new Error(
        'An active rate already exists for this tax type. Please update the existing rate or set an end date first.'
      );
    }

    const { error } = await supabase.from('account_tax_rates').insert({
      account_id: account.id,
      tax_type_id: data.tax_type_id,
      rate: data.rate,
      effective_from: data.effective_from,
      effective_to: data.effective_to || null,
    });

    if (error) {
      throw new Error(`Failed to create tax rate: ${error.message}`);
    }

    revalidatePath(`/home/${accountSlug}/settings/tax-rates`);

    return { success: true };
  },
  {
    auth: true,
    schema: CreateAccountTaxRateSchema,
  }
);

export const updateAccountTaxRateAction = enhanceAction(
  async (data, user) => {
    const supabase = getSupabaseServerClient();

    // Get account slug from the referrer path
    const headers = await import('next/headers').then((m) => m.headers());
    const actionPath = headers.get('x-action-path') || '';
    const accountSlugMatch = actionPath.match(/\/home\/([^/]+)\//);

    if (!accountSlugMatch || !accountSlugMatch[1]) {
      throw new Error('Could not determine account from request path');
    }

    const accountSlug = accountSlugMatch[1];

    const { error } = await supabase
      .from('account_tax_rates')
      .update({
        rate: data.rate,
        effective_from: data.effective_from,
        effective_to: data.effective_to || null,
        updated_at: new Date().toISOString(),
      })
      .eq('id', data.id);

    if (error) {
      throw new Error(`Failed to update tax rate: ${error.message}`);
    }

    revalidatePath(`/home/${accountSlug}/settings/tax-rates`);

    return { success: true };
  },
  {
    auth: true,
    schema: UpdateAccountTaxRateSchema,
  }
);

export const deleteAccountTaxRateAction = enhanceAction(
  async (data, user) => {
    const supabase = getSupabaseServerClient();

    // Get account slug from the referrer path
    const headers = await import('next/headers').then((m) => m.headers());
    const actionPath = headers.get('x-action-path') || '';
    const accountSlugMatch = actionPath.match(/\/home\/([^/]+)\//);

    if (!accountSlugMatch || !accountSlugMatch[1]) {
      throw new Error('Could not determine account from request path');
    }

    const accountSlug = accountSlugMatch[1];

    const { error } = await supabase
      .from('account_tax_rates')
      .delete()
      .eq('id', data.id);

    if (error) {
      throw new Error(`Failed to delete tax rate: ${error.message}`);
    }

    revalidatePath(`/home/${accountSlug}/settings/tax-rates`);

    return { success: true };
  },
  {
    auth: true,
    schema: DeleteAccountTaxRateSchema,
  }
);
