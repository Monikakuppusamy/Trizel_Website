import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

interface PartnerRateCardStatsProps {
  accountId: string;
  partnerRelationshipId: string;
}

export async function PartnerRateCardStats({ 
  accountId, 
  partnerRelationshipId 
}: PartnerRateCardStatsProps) {
  const client = getSupabaseServerClient();
  
  // Get partner-specific rate card stats
  const { data: stats } = await client
    .from('rate_cards')
    .select('approval_status', { count: 'exact' })
    .eq('account_id', accountId)
    .eq('partner_relationship_id', partnerRelationshipId);
    
  // Count by status
  const statusCounts = {
    total: 0,
    draft: 0,
    pending_approval: 0,
    approved: 0,
    rejected: 0,
  };
  
  if (stats) {
    statusCounts.total = stats.length;
    stats.forEach(card => {
      const status = card.approval_status as keyof typeof statusCounts;
      if (status in statusCounts && status !== 'total') {
        statusCounts[status]++;
      }
    });
  }
  
  // Get active rate cards (approved and within validity period)
  const { count: activeCount } = await client
    .from('rate_cards')
    .select('*', { count: 'exact', head: true })
    .eq('account_id', accountId)
    .eq('partner_relationship_id', partnerRelationshipId)
    .eq('approval_status', 'approved')
    .eq('is_active', true);
    
  // Get expiring soon (within 30 days)
  const thirtyDaysFromNow = new Date();
  thirtyDaysFromNow.setDate(thirtyDaysFromNow.getDate() + 30);
  
  const { count: expiringSoonCount } = await client
    .from('rate_cards')
    .select('*', { count: 'exact', head: true })
    .eq('account_id', accountId)
    .eq('partner_relationship_id', partnerRelationshipId)
    .eq('approval_status', 'approved')
    .lte('effective_to', thirtyDaysFromNow.toISOString())
    .gte('effective_to', new Date().toISOString());

  return (
    <div className="grid gap-4 md:grid-cols-4">
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Total Rate Cards</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{statusCounts.total}</div>
          <p className="text-xs text-muted-foreground mt-1">
            All your rate cards
          </p>
        </CardContent>
      </Card>
      
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Active</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{activeCount || 0}</div>
          <p className="text-xs text-muted-foreground mt-1">
            Approved & active
          </p>
        </CardContent>
      </Card>
      
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Pending Approval</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{statusCounts.pending_approval}</div>
          <p className="text-xs text-muted-foreground mt-1">
            Awaiting LSP review
          </p>
        </CardContent>
      </Card>
      
      <Card>
        <CardHeader className="pb-2">
          <CardTitle className="text-sm font-medium">Draft</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="text-2xl font-bold">{statusCounts.draft}</div>
          <p className="text-xs text-muted-foreground mt-1">
            Not yet submitted
          </p>
        </CardContent>
      </Card>
    </div>
  );
}