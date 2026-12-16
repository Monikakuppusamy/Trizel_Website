import { use } from 'react';
import { notFound } from 'next/navigation';
import Link from 'next/link';
import { ArrowLeft, Plus, DollarSign, Calendar, Building2 } from 'lucide-react';

import { PageBody } from '@kit/ui/page';
import { Button } from '@kit/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Trans } from '@kit/ui/trans';
import { AppBreadcrumbs } from '@kit/ui/app-breadcrumbs';

import { TeamAccountLayoutPageHeader } from '../../../_components/team-account-layout-page-header';
import { getRateCardById, getSpotRatesForRateCard } from '../../_lib/server/rate-card-actions';
import { SpotRatesList } from '../../_components/spot-rates-list';
import { CreateSpotRateDialog } from '../../_components/create-spot-rate-dialog';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

interface SpotRatesPageProps {
  params: Promise<{
    account: string;
    id: string;
  }>;
}

export default async function SpotRatesPage(props: SpotRatesPageProps) {
  const params = await props.params;
  const { account, id } = params;

  // Fetch rate card data
  const rateCardData = await getRateCardById(id, account);
  if (!rateCardData) {
    notFound();
  }

  const { rate_card } = rateCardData;
  const lane_pairs = (rateCardData as any).lane_pairs ?? rate_card.lane_pairs;
  
  // Fetch spot rates for this rate card
  const spotRates = await getSpotRatesForRateCard(id);
  
  // Fetch available customers for spot rate creation
  const supabase = getSupabaseServerClient();
  const { data: customers } = await supabase
    .from('accounts')
    .select('id, name, account_type')
    .eq('account_type', 'shipper')
    .order('name');

  // Group spot rates by lane pair
  const spotRatesByLanePair = spotRates.reduce((acc, spotRate) => {
    const originalLanePairId = spotRate.original_lane_pair_id;
    if (!originalLanePairId) return acc;
    
    if (!acc[originalLanePairId]) {
      acc[originalLanePairId] = [];
    }
    acc[originalLanePairId].push(spotRate);
    return acc;
  }, {} as Record<string, typeof spotRates>);

  return (
    <>
      <TeamAccountLayoutPageHeader
        account={account}
        title={<Trans i18nKey={'common:routes.spot-rates'} />}
        description={<AppBreadcrumbs />}
      />
      
      <PageBody>
        <div className="space-y-6">
          {/* Header */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <Link href={`/home/${account}/rate-cards/${id}`}>
                <Button variant="ghost" size="sm">
                  <ArrowLeft className="mr-2 h-4 w-4" />
                  Back to Rate Card
                </Button>
              </Link>
              <div>
                <h1 className="text-3xl font-bold tracking-tight">
                  Spot Rates for {rate_card.rate_card_id}
                </h1>
                <p className="text-muted-foreground">
                  Manage customer-specific temporary rates
                </p>
              </div>
            </div>
          </div>

          {/* Overview Cards */}
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Total Spot Rates</CardTitle>
                <DollarSign className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{spotRates.length}</div>
                <p className="text-xs text-muted-foreground">
                  Across {Object.keys(spotRatesByLanePair).length} lane pairs
                </p>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Active Spot Rates</CardTitle>
                <Calendar className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {spotRates.filter(sr => {
                    const now = new Date();
                    const validFrom = new Date(sr.lane_valid_from);
                    const validTo = new Date(sr.lane_valid_to);
                    return now >= validFrom && now <= validTo;
                  }).length}
                </div>
                <p className="text-xs text-muted-foreground">Currently in effect</p>
              </CardContent>
            </Card>
            
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">Customers</CardTitle>
                <Building2 className="h-4 w-4 text-muted-foreground" />
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">
                  {new Set(spotRates.map(sr => sr.customer_account_id)).size}
                </div>
                <p className="text-xs text-muted-foreground">With spot rates</p>
              </CardContent>
            </Card>
          </div>

          {/* Tabs for different views */}
          <Tabs defaultValue="by-lane" className="space-y-4">
            <TabsList>
              <TabsTrigger value="by-lane">By Lane Pair</TabsTrigger>
              <TabsTrigger value="all">All Spot Rates</TabsTrigger>
            </TabsList>

            <TabsContent value="by-lane" className="space-y-4">
              {lane_pairs.map((lanePair: any) => {
                const lanePairSpotRates = spotRatesByLanePair[lanePair.id] || [];
                
                return (
                  <Card key={lanePair.id}>
                    <CardHeader>
                      <div className="flex items-center justify-between">
                        <div>
                          <CardTitle className="text-lg">
                            {lanePair.origin_location_code} → {lanePair.delivery_location_code}
                          </CardTitle>
                          <CardDescription>
                            {lanePair.port_of_loading_code} → {lanePair.port_of_discharge_code} • 
                            {lanePair.service_scope.replace('_', ' ').toUpperCase()}
                          </CardDescription>
                        </div>
                        <CreateSpotRateDialog
                          lanePairId={lanePair.id}
                          chargeId={lanePair.charges?.[0]?.id || ''} // TODO: Handle multiple charges
                          currentAmount={lanePair.charges?.[0]?.charge_amount || 0}
                          customers={customers || []}
                          onSuccess={() => {
                            // Refresh the page
                            window.location.reload();
                          }}
                          trigger={
                            <Button size="sm" variant="outline">
                              <Plus className="mr-2 h-4 w-4" />
                              Add Spot Rate
                            </Button>
                          }
                        />
                      </div>
                    </CardHeader>
                    <CardContent>
                      {lanePairSpotRates.length > 0 ? (
                        <SpotRatesList
                          lanePairId={lanePair.id}
                          spotRates={lanePairSpotRates as any}
                          onRefresh={() => window.location.reload()}
                          onDelete={async (spotRateId) => {
                            const { deleteSpotRate } = await import('../../_lib/server/rate-card-actions');
                            await deleteSpotRate(spotRateId);
                          }}
                        />
                      ) : (
                        <div className="text-center py-8 text-muted-foreground">
                          No spot rates defined for this lane pair
                        </div>
                      )}
                    </CardContent>
                  </Card>
                );
              })}
            </TabsContent>

            <TabsContent value="all" className="space-y-4">
              <Card>
                <CardHeader>
                  <CardTitle>All Spot Rates</CardTitle>
                  <CardDescription>
                    Complete list of all spot rates for this rate card
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <SpotRatesList
                    lanePairId=""
                    spotRates={spotRates as any}
                    onRefresh={() => window.location.reload()}
                    onDelete={async (spotRateId) => {
                      const { deleteSpotRate } = await import('../../_lib/server/rate-card-actions');
                      await deleteSpotRate(spotRateId);
                    }}
                  />
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </PageBody>
    </>
  );
}