'use client';

import { useEffect, useState } from 'react';
import { FileText, Download, Eye, MoreHorizontal } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Skeleton } from '@kit/ui/skeleton';
import { getSupabaseClient } from '@kit/supabase/client';
import { format } from 'date-fns';

interface PartnerRateCardsProps {
  relationshipId: string;
  partnerUserId: string;
  accountId: string;
}

interface RateCard {
  id: string;
  rate_card_name: string;
  effective_from: string;
  effective_to: string;
  approval_status: string;
  submitted_at: string;
  created_at: string;
  is_imported: boolean;
}

export function PartnerRateCards({
  relationshipId,
  partnerUserId,
  accountId
}: PartnerRateCardsProps) {
  const [rateCards, setRateCards] = useState<RateCard[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    loadRateCards();
  }, [relationshipId]);

  const loadRateCards = async () => {
    try {
      const supabase = getSupabaseClient();
      
      // Get rate cards submitted by this partner
      const { data, error } = await supabase
        .from('rate_cards')
        .select('*')
        .eq('created_by_partner_id', relationshipId)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      
      setRateCards((data || []) as any);
    } catch (error) {
      console.error('Error loading rate cards:', error);
    } finally {
      setLoading(false);
    }
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'secondary' | 'destructive' | 'outline'> = {
      approved: 'default',
      pending: 'secondary',
      rejected: 'destructive',
      draft: 'outline',
    };

    return (
      <Badge variant={variants[status] || 'outline'}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    );
  };

  const handleImportRateCard = async (rateCardId: string) => {
    try {
      const supabase = getSupabaseClient();
      
      // Call the import function
      const { error } = await supabase.rpc('import_partner_rate_card' as any, {
        p_rate_card_id: rateCardId,
        p_relationship_id: relationshipId,
      });

      if (error) throw error;

      // Refresh the list
      loadRateCards();
    } catch (error) {
      console.error('Error importing rate card:', error);
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Rate Cards</CardTitle>
          <CardDescription>
            Rate cards submitted by this partner
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="space-y-2">
            {[1, 2, 3].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Rate Cards</CardTitle>
        <CardDescription>
          {rateCards.length} rate cards submitted by this partner
        </CardDescription>
      </CardHeader>
      <CardContent>
        {rateCards.length === 0 ? (
          <div className="text-center py-8 text-muted-foreground">
            No rate cards submitted yet
          </div>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Rate Card Name</TableHead>
                <TableHead>Effective Period</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Submitted</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rateCards.map((rateCard) => (
                <TableRow key={rateCard.id}>
                  <TableCell className="font-medium">
                    <div className="flex items-center gap-2">
                      <FileText className="h-4 w-4 text-muted-foreground" />
                      {rateCard.rate_card_name}
                      {rateCard.is_imported && (
                        <Badge variant="outline" className="text-xs">
                          Imported
                        </Badge>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {format(new Date(rateCard.effective_from), 'MMM d, yyyy')} - 
                    {format(new Date(rateCard.effective_to), 'MMM d, yyyy')}
                  </TableCell>
                  <TableCell>
                    {getStatusBadge(rateCard.approval_status)}
                  </TableCell>
                  <TableCell>
                    {format(new Date(rateCard.submitted_at || rateCard.created_at), 'MMM d, yyyy')}
                  </TableCell>
                  <TableCell className="text-right">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="sm" className="h-8 w-8 p-0">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem>
                          <Eye className="mr-2 h-4 w-4" />
                          View Details
                        </DropdownMenuItem>
                        {rateCard.approval_status === 'approved' && !rateCard.is_imported && (
                          <DropdownMenuItem onClick={() => handleImportRateCard(rateCard.id)}>
                            <Download className="mr-2 h-4 w-4" />
                            Import with Markup
                          </DropdownMenuItem>
                        )}
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}