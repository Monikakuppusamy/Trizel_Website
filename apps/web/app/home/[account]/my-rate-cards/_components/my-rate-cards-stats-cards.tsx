import { FileText, CheckCircle, Clock, XCircle, Building2 } from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { getMyAssignedRateCards } from '../_lib/server/my-rate-cards-actions';
import { isEffectiveToExpired } from '~/lib/utils/date-format';

interface MyRateCardsStatsCardsProps {
  accountId: string;
}

export async function MyRateCardsStatsCards({ accountId }: MyRateCardsStatsCardsProps) {
  try {
    // Fetch all rate cards without filters to get total stats
    const rateCardsData = await getMyAssignedRateCards(accountId);
    
    // Calculate stats
    const totalRateCards = rateCardsData.total_count;
    const totalVendors = rateCardsData.grouped_by_lsp.length;
    
    let activeCount = 0;
    let pendingCount = 0;
    let expiredCount = 0;
    
    const now = new Date();
    
    rateCardsData.rate_cards.forEach(rateCard => {
      // Check if expired — effective_to is a whole calendar day, so the card
      // stays valid through 23:59:59 of that day, not from its 00:00 start.
      if (rateCard.effective_to && isEffectiveToExpired(rateCard.effective_to)) {
        expiredCount++;
      }
      // Check if active (approved and effective)
      else if (
        rateCard.approval_status === 'approved' &&
        rateCard.effective_from &&
        new Date(rateCard.effective_from) <= now &&
        (!rateCard.effective_to || !isEffectiveToExpired(rateCard.effective_to))
      ) {
        activeCount++;
      }
      // Otherwise it's pending (future, draft, or awaiting approval)
      else {
        pendingCount++;
      }
    });

    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Rate Cards</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalRateCards}</div>
            <p className="text-xs text-muted-foreground">
              Assigned to your account
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Vendors</CardTitle>
            <Building2 className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{totalVendors}</div>
            <p className="text-xs text-muted-foreground">
              Providing rate cards
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{activeCount}</div>
            <p className="text-xs text-muted-foreground">
              Currently effective
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <Clock className="h-4 w-4 text-yellow-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">{pendingCount}</div>
            <p className="text-xs text-muted-foreground">
              Future or in review
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Expired</CardTitle>
            <XCircle className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{expiredCount}</div>
            <p className="text-xs text-muted-foreground">
              Past effective date
            </p>
          </CardContent>
        </Card>
      </div>
    );
  } catch (error) {
    console.error('Error loading rate card stats:', error);
    // Return placeholder cards on error
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
        {Array.from({ length: 5 }).map((_, i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">--</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">--</div>
              <p className="text-xs text-muted-foreground">
                Failed to load
              </p>
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }
}