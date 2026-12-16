'use client';

import Link from 'next/link';
import { Package, Plus, Eye } from 'lucide-react';
import { useQuery } from '@tanstack/react-query';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Spinner } from '@kit/ui/spinner';
import { If } from '@kit/ui/if';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

interface CustomerRateCardsTabProps {
  customerId: string;
  lspAccountId: string;
  accountSlug: string;
}

interface RateCard {
  id: string;
  rate_card_name: string;
  effective_from: string;
  effective_to: string | null;
  approval_status: string;
  transport_mode: string | null;
  is_active: boolean;
  created_at: string;
}

export function CustomerRateCardsTab({ customerId, lspAccountId, accountSlug }: CustomerRateCardsTabProps) {
  const supabase = useSupabase();

  const { data: rateCards = [], isLoading } = useQuery({
    queryKey: ['customer-rate-cards', customerId, lspAccountId],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('rate_cards')
        .select('*')
        .eq('vendor_account_id', lspAccountId)
        .eq('account_id', customerId)
        .order('created_at', { ascending: false });

      if (error) throw error;
      
      return data || [];
    },
  });

  if (isLoading) {
    return (
      <Card>
        <CardContent className="flex items-center justify-center py-8">
          <Spinner className="h-8 w-8" />
        </CardContent>
      </Card>
    );
  }

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'approved':
        return 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200';
      case 'pending':
        return 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200';
      case 'rejected':
        return 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200';
      case 'draft':
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200';
      default:
        return 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200';
    }
  };

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <div>
            <CardTitle>Rate Cards</CardTitle>
            <CardDescription>
              {rateCards.length} rate card{rateCards.length !== 1 ? 's' : ''} for this customer
            </CardDescription>
          </div>
          <Link href={`/home/${accountSlug}/rate-cards/new?customer=${customerId}`}>
            <Button>
              <Plus className="h-4 w-4 mr-2" />
              Create Rate Card
            </Button>
          </Link>
        </div>
      </CardHeader>
      <CardContent>
        <If condition={rateCards.length === 0}>
          <div className="text-center py-8">
            <Package className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
            <p className="text-muted-foreground mb-4">
              No rate cards found for this customer.
            </p>
            <Link href={`/home/${accountSlug}/rate-cards/new?customer=${customerId}`}>
              <Button variant="outline">
                <Plus className="h-4 w-4 mr-2" />
                Create First Rate Card
              </Button>
            </Link>
          </div>
        </If>

        <If condition={rateCards.length > 0}>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Transport Mode</TableHead>
                <TableHead>Effective Period</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Active</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rateCards.map((rateCard) => (
                <TableRow key={rateCard.id}>
                  <TableCell className="font-medium">{rateCard.rate_card_name}</TableCell>
                  <TableCell>{(rateCard as any).transport_mode || rateCard.transport_mode_id || 'All Modes'}</TableCell>
                  <TableCell>
                    {rateCard.effective_from ? new Date(rateCard.effective_from).toLocaleDateString() : 'N/A'} -
                    {rateCard.effective_to
                      ? new Date(rateCard.effective_to).toLocaleDateString()
                      : 'No End Date'}
                  </TableCell>
                  <TableCell>
                    <Badge className={getStatusColor(rateCard.approval_status as string)}>
                      {rateCard.approval_status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <Badge variant={rateCard.is_active ? 'default' : 'secondary'}>
                      {rateCard.is_active ? 'Active' : 'Inactive'}
                    </Badge>
                  </TableCell>
                  <TableCell className="text-right">
                    <Link href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}>
                      <Button variant="ghost" size="sm">
                        <Eye className="h-4 w-4 mr-2" />
                        View
                      </Button>
                    </Link>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </If>
      </CardContent>
    </Card>
  );
}