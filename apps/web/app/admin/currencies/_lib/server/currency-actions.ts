'use server';

import { revalidatePath } from 'next/cache';

import { isSuperAdmin } from '@kit/admin';
import { enhanceAction } from '@kit/next/actions';
import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import {
  CreateCurrencySchema,
  DeleteCurrencySchema,
} from '../schema/currency-actions.schema';

export interface Currency {
  id: string;
  currency_code: string;
  description: string | null;
  last_modified: string;
}

export async function getCurrencies(): Promise<Currency[]> {
  const logger = await getLogger();
  const ctx = { name: 'currency-actions', operation: 'getCurrencies' };

  const client = getSupabaseServerClient();

  const isAdmin = await isSuperAdmin(client);

  if (!isAdmin) {
    logger.warn(ctx, 'Unauthorized access attempt');
    return [];
  }

  const { data, error } = await client
    .from('currencies')
    .select('*')
    .order('currency_code');

  if (error) {
    logger.error({ ...ctx, error }, 'Error fetching currencies');
    return [];
  }

  return data || [];
}

export const createCurrencyAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const ctx = {
      name: 'currency-actions',
      operation: 'createCurrency',
      userId: user.id,
    };

    const client = getSupabaseServerClient();

    const isAdmin = await isSuperAdmin(client);

    if (!isAdmin) {
      logger.warn(ctx, 'Unauthorized create attempt');
      return { success: false, error: 'Unauthorized: Admin access required' };
    }

    const adminClient = getSupabaseServerAdminClient();

    // Check for duplicates
    const { data: existing } = await adminClient
      .from('currencies')
      .select('id')
      .eq('currency_code', data.currency_code)
      .single();

    if (existing) {
      return {
        success: false,
        error: `Currency ${data.currency_code} already exists`,
      };
    }

    const { error } = await adminClient.from('currencies').insert({
      currency_code: data.currency_code,
      description: data.description,
    });

    if (error) {
      logger.error({ ...ctx, error }, 'Error creating currency');
      return { success: false, error: error.message };
    }

    logger.info(
      { ...ctx, currencyCode: data.currency_code },
      'Currency created',
    );

    revalidatePath('/admin/currencies');
    return { success: true };
  },
  {
    auth: true,
    schema: CreateCurrencySchema,
  },
);

export const deleteCurrencyAction = enhanceAction(
  async (data, user) => {
    const logger = await getLogger();
    const ctx = {
      name: 'currency-actions',
      operation: 'deleteCurrency',
      userId: user.id,
      id: data.id,
    };

    const client = getSupabaseServerClient();

    const isAdmin = await isSuperAdmin(client);

    if (!isAdmin) {
      logger.warn(ctx, 'Unauthorized delete attempt');
      return { success: false, error: 'Unauthorized: Admin access required' };
    }

    const adminClient = getSupabaseServerAdminClient();

    const { error } = await adminClient
      .from('currencies')
      .delete()
      .eq('id', data.id);

    if (error) {
      logger.error({ ...ctx, error }, 'Error deleting currency');
      return { success: false, error: error.message };
    }

    logger.info(ctx, 'Currency deleted');

    revalidatePath('/admin/currencies');
    return { success: true };
  },
  {
    auth: true,
    schema: DeleteCurrencySchema,
  },
);
