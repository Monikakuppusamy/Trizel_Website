import { SupabaseClient } from '@supabase/supabase-js';

import { getLogger } from '@kit/shared/logger';
import { Database } from '@kit/supabase/database';

export function createAdminDashboardService(client: SupabaseClient<Database>) {
  return new AdminDashboardService(client);
}

export class AdminDashboardService {
  constructor(private readonly client: SupabaseClient<Database>) {}

  /**
   * Get the dashboard data for the admin dashboard
   * @param count
   */
  async getDashboardData(
    { count }: { count: 'exact' | 'estimated' | 'planned' } = {
      count: 'estimated',
    },
  ) {
    const logger = await getLogger();
    const ctx = {
      name: `admin.dashboard`,
    };

    const selectParams = {
      count,
      head: true,
    };

    const subscriptionsPromise = this.client
      .from('subscriptions')
      .select('*', selectParams)
      .eq('status', 'active')
      .then((response) => {
        if (response.error) {
          logger.error(
            { ...ctx, error: response.error.message },
            `Error fetching active subscriptions`,
          );

          throw new Error();
        }

        return response.count;
      });

    const trialsPromise = this.client
      .from('subscriptions')
      .select('*', selectParams)
      .eq('status', 'trialing')
      .then((response) => {
        if (response.error) {
          logger.error(
            { ...ctx, error: response.error.message },
            `Error fetching trialing subscriptions`,
          );

          throw new Error();
        }

        return response.count;
      });

    const accountsPromise = this.client
      .from('accounts')
      .select('*', selectParams)
      .eq('is_personal_account', true)
      .then((response) => {
        if (response.error) {
          logger.error(
            { ...ctx, error: response.error.message },
            `Error fetching personal accounts`,
          );

          throw new Error();
        }

        return response.count;
      });

    const teamAccountsPromise = this.client
      .from('accounts')
      .select('*', selectParams)
      .eq('is_personal_account', false)
      .then((response) => {
        if (response.error) {
          logger.error(
            { ...ctx, error: response.error.message },
            `Error fetching team accounts`,
          );

          throw new Error();
        }

        return response.count;
      });

    // Add usage tracking statistics
    const currentMonthStart = new Date(new Date().getFullYear(), new Date().getMonth(), 1).toISOString().split('T')[0] ?? '';
    const totalInvoicesPromise = this.client
      .from('usage_tracking')
      .select('quantity')
      .eq('metric_type', 'invoices_processed')
      .eq('period_start', currentMonthStart)
      .then(async (response) => {
        if (response.error) {
          logger.error(
            { ...ctx, error: response.error.message },
            `Error fetching invoice usage`,
          );
          return 0;
        }
        return response.data?.reduce((sum, item) => sum + Number(item.quantity), 0) || 0;
      });

    const accountsWithOveragesPromise = this.client
      .from('billing_cycles')
      .select('*', selectParams)
      .eq('status', 'active')
      .gt('overage_amount', 0)
      .then((response) => {
        if (response.error) {
          logger.error(
            { ...ctx, error: response.error.message },
            `Error fetching accounts with overages`,
          );
          return 0;
        }
        return response.count || 0;
      });

    const [subscriptions, trials, accounts, teamAccounts, totalInvoices, accountsWithOverages] = await Promise.all([
      subscriptionsPromise,
      trialsPromise,
      accountsPromise,
      teamAccountsPromise,
      totalInvoicesPromise,
      accountsWithOveragesPromise,
    ]);

    return {
      subscriptions,
      trials,
      accounts,
      teamAccounts,
      totalInvoices,
      accountsWithOverages,
    };
  }
}
