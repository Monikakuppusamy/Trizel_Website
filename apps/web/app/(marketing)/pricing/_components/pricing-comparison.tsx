'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Switch } from '@kit/ui/switch';
import { Label } from '@kit/ui/label';
import { Separator } from '@kit/ui/separator';
import Link from 'next/link';
import { formatCurrency } from '~/lib/utils/format';

interface PricingTier {
  id: string;
  display_name: string;
  monthly_price: number;
  annual_price: number;
  included_users: number;
  included_monthly_invoices: number;
  included_customer_accounts?: number;
  included_lane_pairs?: number;
  included_lsp_connections?: number;
  features: Record<string, any>;
  is_popular: boolean;
  is_custom_pricing?: boolean;
}

const featureDescriptions = {
  // Common features
  email_support: 'Email Support',
  phone_support: 'Phone Support', 
  phone_support_247: '24/7 Phone Support',
  priority_support: 'Priority Support',
  dedicated_csm: 'Dedicated Customer Success Manager',
  dedicated_team: 'Dedicated Support Team',
  
  // Platform features
  basic_dashboard: 'Basic Dashboard',
  standard_reporting: 'Standard Reporting',
  advanced_reporting: 'Advanced Reporting',
  advanced_analytics: 'Advanced Analytics',
  api_access: 'API Access',
  full_api_access: 'Full API Access',
  bulk_processing: 'Bulk Processing',
  custom_integrations: 'Custom Integrations',
  custom_workflows: 'Custom Workflows',
  custom_development: 'Custom Development',
  white_labeling: 'White Labeling',
  dedicated_infrastructure: 'Dedicated Infrastructure',
  on_premise_deployment: 'On-Premise Deployment',
  sla_guarantees: 'SLA Guarantees',
  
  // Shipper specific
  invoice_validation: 'Invoice Validation',
  cost_optimization: 'Cost Optimization',
  spend_analytics: 'Spend Analytics',
  advanced_spend_analytics: 'Advanced Spend Analytics',
  predictive_insights: 'Predictive Insights',
  custom_dashboards: 'Custom Dashboards',
  erp_integrations: 'ERP Integrations',
  enterprise_sso: 'Enterprise SSO',
  compliance_reporting: 'Compliance Reporting',
};

interface PricingComparisonProps {
  defaultView?: 'shipper' | 'lsp' | 'both';
}

export function PricingComparison({ defaultView = 'both' }: PricingComparisonProps) {
  const [accountType, setAccountType] = useState<'lsp' | 'shipper'>(
    defaultView === 'both' ? 'shipper' : defaultView
  );
  const [billingCycle, setBillingCycle] = useState<'monthly' | 'annual'>('monthly');
  const showTabs = defaultView === 'both';

  const { data: tiers, isLoading } = useQuery({
    queryKey: ['pricing-tiers', accountType, 'active'],
    queryFn: async () => {
      const response = await fetch(`/api/pricing-tiers?type=${accountType}`);
      if (!response.ok) throw new Error('Failed to fetch pricing tiers');
      return response.json();
    }
  });

  if (isLoading) {
    return <div>Loading pricing information...</div>;
  }

  // Group enterprise tiers and show only one with custom pricing
  const processedTiers = tiers?.reduce((acc: PricingTier[], tier: PricingTier) => {
    // Check if this is an enterprise tier
    const isEnterprise = tier.display_name.toLowerCase().includes('enterprise');
    
    if (isEnterprise) {
      // Check if we already have an enterprise tier
      const existingEnterpriseIndex = acc.findIndex(t => 
        t.display_name.toLowerCase().includes('enterprise')
      );
      
      if (existingEnterpriseIndex === -1) {
        // First enterprise tier - add it with custom pricing
        acc.push({
          ...tier,
          display_name: 'Enterprise',
          monthly_price: 0, // Will show as "Custom"
          annual_price: 0,
          is_custom_pricing: true,
        });
      }
      // Skip additional enterprise tiers
    } else {
      // Non-enterprise tier - add as is
      acc.push(tier);
    }
    
    return acc;
  }, []) || [];
  
  const sortedTiers = processedTiers.sort((a: PricingTier, b: PricingTier) => {
    // Enterprise (custom) should be last
    if (a.is_custom_pricing) return 1;
    if (b.is_custom_pricing) return -1;
    return a.monthly_price - b.monthly_price;
  });
  const allFeatures = Array.from(new Set(
    sortedTiers.flatMap((tier: PricingTier) => Object.keys(tier.features || {}))
  ));

  return (
    <div className="space-y-8 w-full">
      <div className="flex flex-col sm:flex-row justify-center items-center gap-4">
        {showTabs ? (
          <Tabs value={accountType} onValueChange={(v) => setAccountType(v as 'lsp' | 'shipper')}>
            <TabsList className="grid w-full grid-cols-2">
              <TabsTrigger value="shipper">For Shippers</TabsTrigger>
              <TabsTrigger value="lsp">For LSPs</TabsTrigger>
            </TabsList>
          </Tabs>
        ) : (
          <div className="text-center">
            <h2 className="text-2xl font-bold">
              {accountType === 'shipper' ? 'Shipper Plans' : 'LSP Plans'}
            </h2>
            <p className="text-muted-foreground mt-1">
              Choose the plan that best fits your business needs
            </p>
          </div>
        )}

        <div className="flex items-center space-x-2">
          <Label htmlFor="billing-toggle">Monthly</Label>
          <Switch
            id="billing-toggle"
            checked={billingCycle === 'annual'}
            onCheckedChange={(checked) => setBillingCycle(checked ? 'annual' : 'monthly')}
          />
          <Label htmlFor="billing-toggle">Annual <span className="text-green-600">(Save 15%)</span></Label>
        </div>
      </div>

      {/* Pricing Cards */}
      <div className={`grid gap-6 ${
        sortedTiers.length <= 3 
          ? 'md:grid-cols-2 lg:grid-cols-3 max-w-5xl mx-auto' 
          : 'lg:grid-cols-3 xl:grid-cols-4'
      }`}>
        {sortedTiers.map((tier: PricingTier) => (
          <Card key={tier.id} className={`h-full flex flex-col ${tier.is_popular ? 'border-primary shadow-lg scale-105' : ''}`}>
            <CardHeader>
              <div className="space-y-2">
                {tier.is_popular && (
                  <Badge className="w-fit">Most Popular</Badge>
                )}
                <CardTitle>{tier.display_name}</CardTitle>
                <CardDescription>
                  {tier.is_custom_pricing ? (
                    <div>
                      <span className="text-3xl font-bold">Custom</span>
                      <p className="text-sm text-muted-foreground mt-1">
                        Contact sales for pricing
                      </p>
                    </div>
                  ) : (
                    <>
                      <span className="text-3xl font-bold">
                        {formatCurrency(billingCycle === 'annual' ? tier.annual_price / 12 : tier.monthly_price)}
                      </span>
                      <span className="text-muted-foreground">/month</span>
                      {billingCycle === 'annual' && (
                        <div className="text-sm text-muted-foreground mt-1">
                          {formatCurrency(tier.annual_price)} billed annually
                        </div>
                      )}
                    </>
                  )}
                </CardDescription>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 flex-1">
              <div className="space-y-2">
                <h4 className="font-medium text-sm">Included:</h4>
                <ul className="space-y-1 text-sm">
                  <li>• {tier.is_custom_pricing ? 'Unlimited' : tier.included_users} users</li>
                  {tier.included_monthly_invoices > 0 && (
                    <>
                      <li>• {tier.is_custom_pricing ? 'Unlimited' : tier.included_monthly_invoices.toLocaleString()} invoices/month</li>
                    </>
                  )}
                  {accountType === 'lsp' && (
                    <>
                      <li>• {tier.is_custom_pricing ? 'Unlimited' : tier.included_customer_accounts} customer accounts</li>
                      <li>• {tier.is_custom_pricing ? 'Unlimited' : tier.included_lane_pairs} lane pairs</li>
                    </>
                  )}
                  {accountType === 'shipper' && (
                    <li>• {tier.is_custom_pricing ? 'Unlimited' : tier.included_lsp_connections} LSP connections</li>
                  )}
                </ul>
              </div>

              <Separator />

              <div className="space-y-2">
                <h4 className="font-medium text-sm">Key Features:</h4>
                <ul className="space-y-1">
                  {Object.entries(tier.features).map(([key, value]) => {
                    if (value && featureDescriptions[key as keyof typeof featureDescriptions]) {
                      // Special handling for response_time_hours
                      if (key === 'response_time_hours' && typeof value === 'number' && value > 0) {
                        return (
                          <li key={key} className="flex items-center gap-2 text-sm">
                            <Check className="w-4 h-4 text-green-500" />
                            {value} Hour Response Time SLA
                          </li>
                        );
                      }
                      // Regular boolean features
                      if (key !== 'response_time_hours') {
                        return (
                          <li key={key} className="flex items-center gap-2 text-sm">
                            <Check className="w-4 h-4 text-green-500" />
                            {featureDescriptions[key as keyof typeof featureDescriptions]}
                          </li>
                        );
                      }
                    }
                    return null;
                  })}
                </ul>
              </div>
            </CardContent>

            <CardFooter className="mt-auto">
              <Button className="w-full" variant={tier.is_popular ? 'default' : 'outline'} asChild>
                <Link href={tier.is_custom_pricing ? "/contact" : "/auth/sign-up"}>
                  {tier.is_custom_pricing ? 'Contact Sales' : 'Get Started'}
                </Link>
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>

      {/* Detailed Feature Comparison Table */}
      <div className="mt-12">
        <h3 className="text-2xl font-bold mb-6">Detailed Feature Comparison</h3>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b">
                <th className="text-left py-4 px-4">Features</th>
                {sortedTiers.map((tier: PricingTier) => (
                  <th key={tier.id} className="text-center py-4 px-4 min-w-[150px]">
                    {tier.display_name}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              <tr className="border-b bg-muted/50">
                <td className="py-4 px-4 font-medium" colSpan={sortedTiers.length + 1}>
                  Resources & Limits
                </td>
              </tr>
              <tr className="border-b">
                <td className="py-3 px-4">Users</td>
                {sortedTiers.map((tier: PricingTier) => (
                  <td key={tier.id} className="text-center py-3 px-4">
                    {tier.is_custom_pricing ? 'Unlimited' : tier.included_users}
                  </td>
                ))}
              </tr>
              { sortedTiers.some((tier: PricingTier) => tier.included_monthly_invoices > 0) && (
              <tr className="border-b">
                <td className="py-3 px-4">Monthly Invoices</td>
                {sortedTiers.map((tier: PricingTier) => (
                  <td key={tier.id} className="text-center py-3 px-4">
                    {tier.is_custom_pricing ? 'Unlimited' : tier.included_monthly_invoices.toLocaleString()}
                  </td>
                ))}
              </tr>
              )}
              {accountType === 'lsp' && (
                <>
                  <tr className="border-b">
                    <td className="py-3 px-4">Customer Accounts</td>
                    {sortedTiers.map((tier: PricingTier) => (
                      <td key={tier.id} className="text-center py-3 px-4">
                        {tier.is_custom_pricing ? 'Unlimited' : tier.included_customer_accounts}
                      </td>
                    ))}
                  </tr>
                  <tr className="border-b">
                    <td className="py-3 px-4">Lane Pairs</td>
                    {sortedTiers.map((tier: PricingTier) => (
                      <td key={tier.id} className="text-center py-3 px-4">
                        {tier.is_custom_pricing ? 'Unlimited' : tier.included_lane_pairs}
                      </td>
                    ))}
                  </tr>
                </>
              )}
              {accountType === 'shipper' && (
                <tr className="border-b">
                  <td className="py-3 px-4">LSP Connections</td>
                  {sortedTiers.map((tier: PricingTier) => (
                    <td key={tier.id} className="text-center py-3 px-4">
                      {tier.is_custom_pricing ? 'Unlimited' : tier.included_lsp_connections}
                    </td>
                  ))}
                </tr>
              )}

              <tr className="border-b bg-muted/50">
                <td className="py-4 px-4 font-medium" colSpan={sortedTiers.length + 1}>
                  Features
                </td>
              </tr>
              {allFeatures.map((feature) => {
                const description = featureDescriptions[feature as keyof typeof featureDescriptions];
                if (!description) return null;

                return (
                  <tr key={feature as string} className="border-b">
                    <td className="py-3 px-4">{description}</td>
                    {sortedTiers.map((tier: PricingTier) => (
                      <td key={tier.id} className="text-center py-3 px-4">
                        {(tier.features as any)[feature as string] ? (
                          <Check className="w-5 h-5 text-green-500 mx-auto" />
                        ) : (
                          <X className="w-5 h-5 text-gray-300 mx-auto" />
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}

              <tr className="border-b bg-muted/50">
                <td className="py-4 px-4 font-medium" colSpan={sortedTiers.length + 1}>
                  Support
                </td>
              </tr>
              <tr className="border-b">
                <td className="py-3 px-4">Response Time</td>
                {sortedTiers.map((tier: PricingTier) => (
                  <td key={tier.id} className="text-center py-3 px-4">
                    {tier.is_custom_pricing ? 'Priority' : tier.features.response_time_hours ? `${tier.features.response_time_hours}h` : 'N/A'}
                  </td>
                ))}
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Overage Pricing Information */}
      <div className="mt-12 bg-muted/50 rounded-lg p-6">
        <h3 className="text-xl font-bold mb-4">Usage-Based Pricing</h3>
        <p className="text-muted-foreground mb-4">
          All plans include generous limits. If you exceed them, we charge fair overage rates that decrease with volume.
        </p>
        <Button variant="outline" asChild>
          <Link href="/contact">Contact Sales for Details</Link>
        </Button>
      </div>
    </div>
  );
}