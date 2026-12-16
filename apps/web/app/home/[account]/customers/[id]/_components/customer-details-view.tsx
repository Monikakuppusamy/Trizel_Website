'use client';

import { useState } from 'react';
import { ArrowLeft, Building2, Mail, Phone, Calendar, Package, FileText } from 'lucide-react';
import Link from 'next/link';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Badge } from '@kit/ui/badge';
import { PageBody, PageHeader } from '@kit/ui/page';
import { Trans } from '@kit/ui/trans';
import { If } from '@kit/ui/if';

import { CustomerDetails } from '../../_lib/server/get-customer-details';
import { CustomerProfileCard } from './customer-profile-card';
import { CustomerMetricsCards } from './customer-metrics-cards';
import { CustomerRateCardsTab } from './customer-rate-cards-tab';

interface CustomerDetailsViewProps {
  customer: CustomerDetails;
  accountSlug: string;
}

export function CustomerDetailsView({ customer, accountSlug }: CustomerDetailsViewProps) {
  const [activeTab, setActiveTab] = useState('overview');

  const statusColors = {
    active: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
    inactive: 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200',
    pending: 'bg-yellow-100 text-yellow-800 dark:bg-yellow-900 dark:text-yellow-200',
    suspended: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
  };

  return (
    <>
      <PageHeader
        title={
          <div className="flex items-center gap-4">
            <Link href={`/home/${accountSlug}/customers`}>
              <Button variant="ghost" size="icon">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            </Link>
            <div>
              <h1 className="text-2xl font-semibold">{customer.customer_name}</h1>
              <div className="flex items-center gap-2 mt-1">
                <span className="text-sm text-muted-foreground">{customer.customer_code}</span>
                <Badge className={statusColors[customer.customer_status as keyof typeof statusColors]}>
                  {customer.customer_status}
                </Badge>
                <If condition={customer.source_type === 'vendor_relationship'}>
                  <Badge variant="secondary">Vendor</Badge>
                </If>
              </div>
            </div>
          </div>
        }
        description={<Trans i18nKey="customers:detailsPageDescription" />}
      />

      <PageBody>
        <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
          <TabsList>
            <TabsTrigger value="overview">
              <Building2 className="h-4 w-4 mr-2" />
              Overview
            </TabsTrigger>
            <TabsTrigger value="profile">
              <FileText className="h-4 w-4 mr-2" />
              Profile
            </TabsTrigger>
            <TabsTrigger value="rate-cards">
              <Package className="h-4 w-4 mr-2" />
              Rate Cards
            </TabsTrigger>
          </TabsList>

          <TabsContent value="overview" className="space-y-6">
            <CustomerMetricsCards customer={customer} />
            
            <div className="grid gap-6 md:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle>Contact Information</CardTitle>
                  <CardDescription>Primary contact details</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <If condition={customer.primary_contact_name}>
                    <div className="flex items-center gap-2">
                      <Building2 className="h-4 w-4 text-muted-foreground" />
                      <span>{customer.primary_contact_name}</span>
                    </div>
                  </If>
                  
                  <If condition={customer.primary_contact_email}>
                    <div className="flex items-center gap-2">
                      <Mail className="h-4 w-4 text-muted-foreground" />
                      <a href={`mailto:${customer.primary_contact_email}`} className="text-primary hover:underline">
                        {customer.primary_contact_email}
                      </a>
                    </div>
                  </If>
                  
                  <If condition={customer.primary_contact_phone}>
                    <div className="flex items-center gap-2">
                      <Phone className="h-4 w-4 text-muted-foreground" />
                      <a href={`tel:${customer.primary_contact_phone}`} className="text-primary hover:underline">
                        {customer.primary_contact_phone}
                      </a>
                    </div>
                  </If>

                  <If condition={!customer.primary_contact_name && !customer.primary_contact_email && !customer.primary_contact_phone}>
                    <p className="text-muted-foreground text-sm">No contact information available</p>
                  </If>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Account Information</CardTitle>
                  <CardDescription>Customer account details</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div>
                    <p className="text-sm text-muted-foreground">Category</p>
                    <p className="font-medium">{customer.customer_category || 'Not specified'}</p>
                  </div>
                  
                  <div>
                    <p className="text-sm text-muted-foreground">Tier</p>
                    <p className="font-medium">{customer.customer_tier || 'Not specified'}</p>
                  </div>
                  
                  <div>
                    <p className="text-sm text-muted-foreground">Member Since</p>
                    <p className="font-medium">
                      {new Date(customer.created_at).toLocaleDateString()}
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </TabsContent>

          <TabsContent value="profile">
            <CustomerProfileCard customer={customer} accountSlug={accountSlug} />
          </TabsContent>

          <TabsContent value="rate-cards">
            <CustomerRateCardsTab 
              customerId={customer.customer_account_id} 
              lspAccountId={customer.lsp_account_id}
              accountSlug={accountSlug}
            />
          </TabsContent>
        </Tabs>
      </PageBody>
    </>
  );
}