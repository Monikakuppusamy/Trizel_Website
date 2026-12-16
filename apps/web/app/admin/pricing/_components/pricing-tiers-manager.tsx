'use client';

import { useState } from 'react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Plus } from 'lucide-react';

import { PricingTiersList } from './pricing-tiers-list';
import { MeteredPricingRules } from './metered-pricing-rules';
import { EmailSequenceManager } from './email-sequence-manager';
import { CreatePricingTierDialog } from './create-pricing-tier-dialog';
import { LimitDefinitionsManager } from './limit-definitions-manager';

export function PricingTiersManager() {
  const [showCreateDialog, setShowCreateDialog] = useState(false);
  const [selectedAccountType, setSelectedAccountType] = useState<'lsp' | 'shipper'>('lsp');

  return (
    <div className="space-y-6">
      <Tabs defaultValue="tiers" className="space-y-4">
        <TabsList>
          <TabsTrigger value="tiers">Pricing Tiers</TabsTrigger>
          <TabsTrigger value="overage">Overage Rules</TabsTrigger>
          <TabsTrigger value="limits">Limit Definitions</TabsTrigger>
          <TabsTrigger value="emails">Email Sequences</TabsTrigger>
        </TabsList>

        <TabsContent value="tiers" className="space-y-4">
          <div className="flex justify-between items-center">
            <div className="space-y-1">
              <h2 className="text-2xl font-bold">Pricing Tiers</h2>
              <p className="text-muted-foreground">
                Manage subscription tiers for LSPs and Shippers
              </p>
            </div>
            <Button onClick={() => setShowCreateDialog(true)}>
              <Plus className="w-4 h-4 mr-2" />
              Add Tier
            </Button>
          </div>

          <Tabs value={selectedAccountType} onValueChange={(v) => setSelectedAccountType(v as 'lsp' | 'shipper')}>
            <TabsList>
              <TabsTrigger value="lsp">LSP Tiers</TabsTrigger>
              <TabsTrigger value="shipper">Shipper Tiers</TabsTrigger>
            </TabsList>

            <TabsContent value="lsp" className="mt-4">
              <PricingTiersList accountType="lsp" />
            </TabsContent>

            <TabsContent value="shipper" className="mt-4">
              <PricingTiersList accountType="shipper" />
            </TabsContent>
          </Tabs>
        </TabsContent>

        <TabsContent value="overage" className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold">Overage Pricing Rules</h2>
            <p className="text-muted-foreground">
              Configure tiered pricing for resource overages
            </p>
          </div>
          <MeteredPricingRules />
        </TabsContent>

        <TabsContent value="limits" className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold">Limit Definitions</h2>
            <p className="text-muted-foreground">
              Define new types of limits that can be used in pricing tiers
            </p>
          </div>
          <LimitDefinitionsManager />
        </TabsContent>

        <TabsContent value="emails" className="space-y-4">
          <div className="space-y-1">
            <h2 className="text-2xl font-bold">Email Sequences</h2>
            <p className="text-muted-foreground">
              Configure automated email notifications for usage limits
            </p>
          </div>
          <EmailSequenceManager />
        </TabsContent>
      </Tabs>

      <CreatePricingTierDialog 
        open={showCreateDialog} 
        onOpenChange={setShowCreateDialog}
        accountType={selectedAccountType}
      />
    </div>
  );
}