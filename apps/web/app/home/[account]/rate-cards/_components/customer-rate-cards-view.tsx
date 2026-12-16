import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { RateCardListWithTabs } from './rate-card-list-with-tabs';

interface CustomerRateCardsViewProps {
  accountId: string;
  accountSlug: string;
  userId: string;
  filters: any;
}

export async function CustomerRateCardsView({
  accountId,
  accountSlug,
  userId,
  filters
}: CustomerRateCardsViewProps) {
  const client = getSupabaseServerClient();

  // Get customer's personal account
  const { data: customerAccount } = await client
    .from('accounts')
    .select('id, name')
    .eq('primary_owner_user_id', userId)
    .eq('is_personal_account', true)
    .single();

  if (!customerAccount) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Error</CardTitle>
          <CardDescription>Unable to load your rate cards</CardDescription>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Your Rate Cards</h1>
        <p className="text-muted-foreground">
          View rate cards assigned to your account by {accountSlug.replace(/-/g, ' ').toUpperCase()}
        </p>
      </div>

      <RateCardListWithTabs
        accountId={accountId}
        accountSlug={accountSlug}
        accountType="lsp"
        isCustomer={true}
        searchParams={filters}
      />
    </div>
  );
}