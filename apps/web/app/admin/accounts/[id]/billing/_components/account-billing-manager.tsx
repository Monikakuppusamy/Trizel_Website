'use client';
import { fetchWithCsrf } from '~/lib/csrf';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { format } from 'date-fns';
import { toast } from '@kit/ui/sonner';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@kit/ui/select';
import { Label } from '@kit/ui/label';
import { RadioGroup, RadioGroupItem } from '@kit/ui/radio-group';
import { Alert, AlertDescription, AlertTitle } from '@kit/ui/alert';
import { 
  CreditCard, 
  Calendar, 
  DollarSign, 
  Package,
  AlertTriangle,
  CheckCircle,
  Info
} from 'lucide-react';
import { formatCurrency } from '~/lib/utils/format';

interface BillingCycle {
  id: string;
  account_id: string;
  pricing_tier_id: string | null;
  billing_period: 'monthly' | 'annual';
  period_start: string;
  period_end: string;
  base_amount: number;
  overage_amount: number;
  total_amount: number;
  status: string;
  pricing_tiers?: {
    id: string;
    display_name: string;
    tier_name: string;
    monthly_price: number;
    annual_price: number;
    account_type: string;
  };
}

interface PricingTier {
  id: string;
  display_name: string;
  tier_name: string;
  monthly_price: number;
  annual_price: number;
  account_type: string;
  is_active: boolean;
  included_users: number;
  included_monthly_invoices: number;
  included_customer_accounts?: number;
  included_lane_pairs?: number;
  included_lsp_connections?: number;
}

interface AccountBillingManagerProps {
  account: {
    id: string;
    name: string;
    account_type: string;
    email: string | null;
    is_personal_account: boolean;
  };
  currentBillingCycle: BillingCycle | null;
  availableTiers: PricingTier[];
}

export function AccountBillingManager({ 
  account, 
  currentBillingCycle, 
  availableTiers 
}: AccountBillingManagerProps) {
  const router = useRouter();
  const [selectedTierId, setSelectedTierId] = useState(
    currentBillingCycle?.pricing_tier_id || ''
  );
  const [billingPeriod, setBillingPeriod] = useState<'monthly' | 'annual'>(
    currentBillingCycle?.billing_period || 'monthly'
  );
  const [isUpdating, setIsUpdating] = useState(false);

  const selectedTier = availableTiers.find(tier => tier.id === selectedTierId);
  const currentPrice = billingPeriod === 'monthly' 
    ? selectedTier?.monthly_price 
    : selectedTier?.annual_price;

  const handleUpdateBilling = async () => {
    if (!selectedTierId) {
      toast.error('Please select a pricing tier');
      return;
    }

    setIsUpdating(true);
    
    try {
      const response = await fetchWithCsrf(`/api/admin/accounts/${account.id}/billing`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pricing_tier_id: selectedTierId,
          billing_period: billingPeriod,
        }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to update billing');
      }

      toast.success('Billing updated successfully');
      router.refresh();
    } catch (error) {
      console.error('Error updating billing:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to update billing');
    } finally {
      setIsUpdating(false);
    }
  };

  if (account.is_personal_account) {
    return (
      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>Personal Account</AlertTitle>
        <AlertDescription>
          Billing management is not available for personal accounts.
        </AlertDescription>
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      {/* Current Billing Status */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <CreditCard className="h-5 w-5" />
            Current Billing Status
          </CardTitle>
          <CardDescription>
            Current billing cycle and pricing tier information
          </CardDescription>
        </CardHeader>
        <CardContent>
          {currentBillingCycle ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <p className="text-sm text-muted-foreground">Current Tier</p>
                  <p className="text-lg font-semibold">
                    {currentBillingCycle.pricing_tiers?.display_name || 'No tier assigned'}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Billing Period</p>
                  <p className="text-lg font-semibold capitalize">
                    {currentBillingCycle.billing_period}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Current Period</p>
                  <p className="text-lg font-semibold">
                    {format(new Date(currentBillingCycle.period_start), 'MMM d, yyyy')} - 
                    {format(new Date(currentBillingCycle.period_end), 'MMM d, yyyy')}
                  </p>
                </div>
                <div>
                  <p className="text-sm text-muted-foreground">Base Amount</p>
                  <p className="text-lg font-semibold">
                    {formatCurrency(currentBillingCycle.base_amount)}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={currentBillingCycle.status === 'active' ? 'default' : 'secondary'}>
                  {currentBillingCycle.status}
                </Badge>
              </div>
            </div>
          ) : (
            <Alert variant="warning">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>No Active Billing Cycle</AlertTitle>
              <AlertDescription>
                This account doesn&apos;t have an active billing cycle. Create one below.
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Update/Create Billing */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Package className="h-5 w-5" />
            {currentBillingCycle ? 'Update' : 'Create'} Billing
          </CardTitle>
          <CardDescription>
            Select a pricing tier and billing period for this account
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Pricing Tier Selection */}
          <div className="space-y-2">
            <Label>Pricing Tier</Label>
            <Select value={selectedTierId} onValueChange={setSelectedTierId}>
              <SelectTrigger>
                <SelectValue placeholder="Select a pricing tier" />
              </SelectTrigger>
              <SelectContent>
                {availableTiers.map((tier) => (
                  <SelectItem key={tier.id} value={tier.id}>
                    <div className="flex items-center justify-between w-full">
                      <span>{tier.display_name}</span>
                      <span className="text-sm text-muted-foreground ml-2">
                        {formatCurrency(tier.monthly_price)}/mo
                      </span>
                    </div>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Billing Period */}
          <div className="space-y-2">
            <Label>Billing Period</Label>
            <RadioGroup value={billingPeriod} onValueChange={(value) => setBillingPeriod(value as 'monthly' | 'annual')}>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="monthly" id="monthly" />
                <Label htmlFor="monthly" className="cursor-pointer">
                  Monthly billing
                </Label>
              </div>
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="annual" id="annual" />
                <Label htmlFor="annual" className="cursor-pointer">
                  Annual billing (save 15%)
                </Label>
              </div>
            </RadioGroup>
          </div>

          {/* Selected Tier Details */}
          {selectedTier && (
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">{selectedTier.display_name}</CardTitle>
                <CardDescription>
                  <span className="text-2xl font-bold">
                    {formatCurrency(currentPrice || 0)}
                  </span>
                  <span className="text-muted-foreground">/{billingPeriod === 'monthly' ? 'month' : 'year'}</span>
                </CardDescription>
              </CardHeader>
              <CardContent>
                <div className="space-y-2 text-sm">
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>{selectedTier.included_users} users included</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle className="h-4 w-4 text-green-600" />
                    <span>{selectedTier.included_monthly_invoices.toLocaleString()} invoices/month</span>
                  </div>
                  {account.account_type === 'lsp' && (
                    <>
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-green-600" />
                        <span>{selectedTier.included_customer_accounts} customer accounts</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <CheckCircle className="h-4 w-4 text-green-600" />
                        <span>{selectedTier.included_lane_pairs} lane pairs</span>
                      </div>
                    </>
                  )}
                  {account.account_type === 'shipper' && selectedTier.included_lsp_connections && (
                    <div className="flex items-center gap-2">
                      <CheckCircle className="h-4 w-4 text-green-600" />
                      <span>{selectedTier.included_lsp_connections} LSP connections</span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          )}

          {/* Update Button */}
          <div className="flex justify-end">
            <Button 
              onClick={handleUpdateBilling} 
              disabled={!selectedTierId || isUpdating}
            >
              {isUpdating ? 'Updating...' : currentBillingCycle ? 'Update Billing' : 'Create Billing Cycle'}
            </Button>
          </div>
        </CardContent>
      </Card>

      {/* Information Alert */}
      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>Important Information</AlertTitle>
        <AlertDescription className="space-y-2">
          <p>• Changes to the billing cycle will take effect immediately</p>
          <p>• The new pricing will be applied starting from the next billing period</p>
          <p>• Usage limits and features will be updated based on the selected tier</p>
        </AlertDescription>
      </Alert>
    </div>
  );
}