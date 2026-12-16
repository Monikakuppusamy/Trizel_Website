'use client';

import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Switch } from '@kit/ui/switch';
import { 
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger 
} from '@kit/ui/dropdown-menu';
import { 
  MoreHorizontal, 
  Edit, 
  Trash, 
  DollarSign,
  Users,
  FileText,
  Link,
  Package
} from 'lucide-react';
import { toast } from '@kit/ui/sonner';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { Database } from '~/lib/database.types';

import { EditPricingTierDialog } from './edit-pricing-tier-dialog';
import { formatCurrency } from '~/lib/utils/format';
import { fetchWithCsrf } from '~/lib/csrf';

type PricingTier = Database['public']['Tables']['pricing_tiers']['Row'];

interface PricingTiersListProps {
  accountType: 'lsp' | 'shipper';
}

export function PricingTiersList({ accountType }: PricingTiersListProps) {
  const [editingTier, setEditingTier] = useState<PricingTier | null>(null);
  const queryClient = useQueryClient();

  const { data: tiers, isLoading } = useQuery({
    queryKey: ['pricing-tiers', accountType],
    queryFn: async () => {
      const response = await fetchWithCsrf(`/api/admin/pricing-tiers?type=${accountType}`);
      if (!response.ok) throw new Error('Failed to fetch pricing tiers');
      const data = await response.json();
      return data;
    }
  });

  const toggleActiveMutation = useMutation({
    mutationFn: async ({ id, isActive }: { id: string; isActive: boolean }) => {
      const response = await fetchWithCsrf(`/api/admin/pricing-tiers/${id}/toggle`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive })
      });
      if (!response.ok) throw new Error('Failed to update tier');
      return response.json();
    },
    onSuccess: (data, variables) => {
      // Optimistically update the cache to prevent disappearing
      queryClient.setQueryData(['pricing-tiers', accountType], (oldData: any) => {
        if (!oldData) return oldData;
        return oldData.map((tier: any) => 
          tier.id === variables.id ? { ...tier, is_active: variables.isActive } : tier
        );
      });
      // Then invalidate to fetch fresh data
      queryClient.invalidateQueries({ queryKey: ['pricing-tiers', accountType] });
      toast.success('Tier updated successfully');
    },
    onError: () => {
      toast.error('Failed to update tier');
    }
  });

  const deleteTierMutation = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetchWithCsrf(`/api/admin/pricing-tiers/${id}`, {
        method: 'DELETE'
      });
      if (!response.ok) throw new Error('Failed to delete tier');
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['pricing-tiers', accountType] });
      toast.success('Tier deleted successfully');
    }
  });

  if (isLoading) {
    return <div>Loading pricing tiers...</div>;
  }

  if (!tiers || tiers.length === 0) {
    return <div>No pricing tiers found for {accountType} accounts.</div>;
  }

  return (
    <>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {tiers?.map((tier: any) => (
          <Card key={tier.id} className={tier.is_popular ? 'border-primary' : ''}>
            <CardHeader>
              <div className="flex justify-between items-start">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    {tier.display_name}
                    {tier.is_popular && (
                      <Badge variant="default">Popular</Badge>
                    )}
                  </CardTitle>
                  <CardDescription className="mt-2">
                    <span className="text-3xl font-bold">
                      {formatCurrency(tier.monthly_price)}
                    </span>
                    <span className="text-muted-foreground">/month</span>
                  </CardDescription>
                </div>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <Button variant="ghost" size="icon">
                      <MoreHorizontal className="w-4 h-4" />
                    </Button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuItem onClick={() => setEditingTier(tier)}>
                      <Edit className="w-4 h-4 mr-2" />
                      Edit
                    </DropdownMenuItem>
                    <DropdownMenuItem 
                      className="text-destructive"
                      onClick={() => {
                        if (confirm('Are you sure you want to delete this tier?')) {
                          deleteTierMutation.mutate(tier.id);
                        }
                      }}
                    >
                      <Trash className="w-4 h-4 mr-2" />
                      Delete
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </div>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Active</span>
                <Switch
                  checked={tier.is_active}
                  disabled={toggleActiveMutation.isPending}
                  onCheckedChange={(checked) => 
                    toggleActiveMutation.mutate({ id: tier.id, isActive: checked })
                  }
                />
              </div>

              <div className="space-y-2">
                <h4 className="text-sm font-medium">Included Resources</h4>
                <div className="space-y-1 text-sm">
                  <div className="flex items-center gap-2">
                    <Users className="w-4 h-4 text-muted-foreground" />
                    <span>{tier.included_users} users</span>
                  </div>
                  {tier.included_monthly_invoices > 0 && (
                  <div className="flex items-center gap-2">
                    <FileText className="w-4 h-4 text-muted-foreground" />
                    <span>{tier.included_monthly_invoices.toLocaleString()} invoices/month</span>
                  </div>
                  )}
                  {accountType === 'lsp' && (
                    <>
                      <div className="flex items-center gap-2">
                        <Users className="w-4 h-4 text-muted-foreground" />
                        <span>{tier.included_customer_accounts} customer accounts</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <Package className="w-4 h-4 text-muted-foreground" />
                        <span>{tier.included_lane_pairs} lane pairs</span>
                      </div>
                    </>
                  )}
                  {accountType === 'shipper' && (
                    <div className="flex items-center gap-2">
                      <Link className="w-4 h-4 text-muted-foreground" />
                      <span>{tier.included_lsp_connections} LSP connections</span>
                    </div>
                  )}
                </div>
              </div>

              {tier.features && Object.keys(tier.features).length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-sm font-medium">Key Features</h4>
                  <div className="space-y-1 text-sm text-muted-foreground">
                    {tier.features.unlimited && <div>✓ Unlimited everything</div>}
                    {tier.features.api_access && <div>✓ API access</div>}
                    {tier.features.priority_support && <div>✓ Priority support</div>}
                    {tier.features.dedicated_csm && <div>✓ Dedicated CSM</div>}
                    {tier.features.phone_support_247 && <div>✓ 24/7 phone support</div>}
                  </div>
                </div>
              )}

              {tier.annual_price && (
                <div className="pt-2 border-t">
                  <p className="text-sm text-muted-foreground">
                    Annual: {formatCurrency(tier.annual_price)}/year
                    <span className="text-green-600 ml-1">(Save 15%)</span>
                  </p>
                </div>
              )}
            </CardContent>
          </Card>
        ))}
      </div>

      {editingTier && (
        <EditPricingTierDialog
          tier={{ ...editingTier, account_type: accountType }}
          isOpen={!!editingTier}
          onClose={() => setEditingTier(null)}
        />
      )}
    </>
  );
}