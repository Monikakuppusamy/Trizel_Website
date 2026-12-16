import { use } from 'react';
import { notFound } from 'next/navigation';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { ArrowLeft, Calendar, DollarSign, MapPin, Package2, Truck } from 'lucide-react';
import Link from 'next/link';

interface PublicRateCardPageProps {
  params: Promise<{
    id: string;
  }>;
  searchParams: Promise<{
    token?: string;
  }>;
}

export default function PublicRateCardPage({ params, searchParams }: PublicRateCardPageProps) {
  const { id } = use(params);
  const { token } = use(searchParams);

  if (!token) {
    notFound();
  }

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-gray-900 p-4">
      <div className="max-w-6xl mx-auto">
        <RateCardDetailsWrapper rateCardId={id} token={token} />
      </div>
    </div>
  );
}

async function RateCardDetailsWrapper({ rateCardId, token }: { rateCardId: string; token: string }) {
  const adminClient = getSupabaseServerAdminClient();

  // Verify the token is valid for this rate card
  const { data: approvalRequest, error: approvalError } = await adminClient
    .from('rate_card_approvals')
    .select('rate_card_id')
    .eq('approval_token', token)
    .eq('rate_card_id', rateCardId)
    .single();

  if (approvalError || !approvalRequest) {
    return (
      <div className="max-w-md mx-auto bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
          Invalid Access
        </h1>
        <p className="text-gray-600 dark:text-gray-400">
          You don&apos;t have permission to view this rate card.
        </p>
      </div>
    );
  }

  // Fetch rate card details
  const { data: rateCard, error: rateCardError } = await adminClient
    .from('rate_cards')
    .select(`
      *,
      vendor_relationship:vendor_relationships(
        vendor_name,
        vendor_code,
        shipper_account:accounts!vendor_relationships_shipper_account_id_fkey(
          name,
          slug
        )
      ),
      lane_pairs:rate_card_lane_pairs(
        *,
        service_type:service_types(*),
        container_type:container_types(*),
        container_size:container_sizes(*),
        charges:rate_card_charges(
          *,
          charge_code:charge_codes(*)
        )
      )
    `)
    .eq('id', rateCardId)
    .single();

  if (rateCardError || !rateCard) {
    return (
      <div className="max-w-md mx-auto bg-white dark:bg-gray-800 rounded-lg shadow-lg p-8 text-center">
        <h1 className="text-2xl font-bold text-gray-900 dark:text-gray-100 mb-4">
          Rate Card Not Found
        </h1>
        <p className="text-gray-600 dark:text-gray-400">
          The requested rate card could not be found.
        </p>
      </div>
    );
  }

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-white dark:bg-gray-800 rounded-lg shadow-lg p-6">
        <Link
          href={`/approve/rate-card?token=${token}`}
          className="inline-flex items-center text-sm text-primary hover:underline mb-4"
        >
          <ArrowLeft className="mr-2 h-4 w-4" />
          Back to Approval
        </Link>
        
        <h1 className="text-3xl font-bold mb-2">{rateCard.rate_card_name || rateCard.rate_card_id}</h1>
        <p className="text-muted-foreground">{rateCard.comments || 'Rate card details and pricing structure'}</p>
      </div>

      {/* Overview Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Vendor/LSP</CardTitle>
            <Truck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">
              {rateCard.vendor_relationship?.vendor_name || 'Direct'}
            </div>
            {rateCard.vendor_relationship?.vendor_code && (
              <p className="text-xs text-muted-foreground">
                {rateCard.vendor_relationship.vendor_code}
              </p>
            )}
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Customer</CardTitle>
            <Package2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-xl font-bold">
              {rateCard.vendor_relationship?.shipper_account?.name || 'N/A'}
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Currency</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {rateCard.base_currency || 'N/A'}
            </div>
            <p className="text-xs text-muted-foreground">
              Base currency
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Lane Pairs</CardTitle>
            <MapPin className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{rateCard.lane_pairs?.length || 0}</div>
            <p className="text-xs text-muted-foreground">
              Origin-destination routes
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Rate Card Details */}
      <Card>
        <CardHeader>
          <CardTitle>Service Information</CardTitle>
          <CardDescription>
            Basic details and configuration of this rate card
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="text-sm font-medium text-muted-foreground">Rate Card ID</label>
              <p className="text-sm">{rateCard.rate_card_id}</p>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground">Base Currency</label>
              <p className="text-sm">{rateCard.base_currency || 'N/A'}</p>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground">Effective From</label>
              <p className="text-sm">{formatDate(rateCard.effective_from)}</p>
            </div>
            <div>
              <label className="text-sm font-medium text-muted-foreground">Effective To</label>
              <p className="text-sm">{formatDate(rateCard.effective_to)}</p>
            </div>
          </div>
          {rateCard.comments && (
            <div>
              <label className="text-sm font-medium text-muted-foreground">Comments</label>
              <p className="text-sm mt-1">{rateCard.comments}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Lane Pairs and Charges */}
      {rateCard.lane_pairs && rateCard.lane_pairs.length > 0 && (
        <Tabs defaultValue="lane-pairs" className="space-y-4">
          <TabsList>
            <TabsTrigger value="lane-pairs">Lane Pairs ({rateCard.lane_pairs.length})</TabsTrigger>
            <TabsTrigger value="charges">Charges</TabsTrigger>
          </TabsList>

          <TabsContent value="lane-pairs">
            <Card>
              <CardHeader>
                <CardTitle>Lane Pairs</CardTitle>
                <CardDescription>
                  Origin and destination routes covered by this rate card
                </CardDescription>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Origin</TableHead>
                      <TableHead>Port of Loading</TableHead>
                      <TableHead>Port of Discharge</TableHead>
                      <TableHead>Delivery</TableHead>
                      <TableHead>Service Type</TableHead>
                      <TableHead>Container</TableHead>
                      <TableHead>Transit Time</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {rateCard.lane_pairs.map((lanePair: any) => (
                      <TableRow key={lanePair.id}>
                        <TableCell className="font-medium">
                          {lanePair.origin_location_code || '-'}
                        </TableCell>
                        <TableCell>{lanePair.port_of_loading_code}</TableCell>
                        <TableCell>{lanePair.port_of_discharge_code}</TableCell>
                        <TableCell>{lanePair.delivery_location_code || '-'}</TableCell>
                        <TableCell>{lanePair.service_type?.service_type || 'Any'}</TableCell>
                        <TableCell>
                          {lanePair.container_type?.container_type || 'Any'} / {lanePair.container_size?.container_size || 'Any'}
                        </TableCell>
                        <TableCell>
                          {lanePair.transit_time_days ? `${lanePair.transit_time_days} days` : 'Not specified'}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </TabsContent>

          <TabsContent value="charges">
            <div className="space-y-6">
              {rateCard.lane_pairs.map((lanePair: any) => {
                const charges = lanePair.charges || [];
                if (charges.length === 0) return null;

                return (
                  <Card key={lanePair.id}>
                    <CardHeader>
                      <CardTitle className="flex flex-col gap-1 text-base">
                        <span>
                          <strong>Lane:</strong> {lanePair.origin_location_code || 'Any'} → {lanePair.port_of_loading_code} → {lanePair.port_of_discharge_code}{lanePair.delivery_location_code ? ` → ${lanePair.delivery_location_code}` : ''}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          <strong>Container:</strong> {lanePair.container_type?.container_type || 'Any'} / {lanePair.container_size?.container_size || 'Any'}
                        </span>
                        <span className="text-sm text-muted-foreground">
                          <strong>Effective:</strong> {formatDate(lanePair.effective_from)} - {formatDate(lanePair.effective_to)}
                        </span>
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Charge Code</TableHead>
                            <TableHead>Description</TableHead>
                            <TableHead>Amount</TableHead>
                            <TableHead>Currency</TableHead>
                            <TableHead>Segment</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {charges.map((charge: any) => (
                            <TableRow key={charge.id}>
                              <TableCell className="font-medium">
                                {charge.charge_code?.charge_code || 'N/A'}
                              </TableCell>
                              <TableCell>
                                {charge.charge_code?.charge_name || 'N/A'}
                              </TableCell>
                              <TableCell className="font-medium">
                                {new Intl.NumberFormat('en-US', {
                                  style: 'currency',
                                  currency: charge.charge_currency || 'USD',
                                }).format(charge.charge_amount || 0)}
                              </TableCell>
                              <TableCell>{charge.charge_currency || 'USD'}</TableCell>
                              <TableCell>{charge.charge_segment || 'N/A'}</TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </CardContent>
                  </Card>
                );
              })}
              {!rateCard.lane_pairs.some((lp: any) => lp.charges && lp.charges.length > 0) && (
                <Card>
                  <CardContent className="text-center py-8">
                    <p className="text-muted-foreground">No charges have been configured for this rate card.</p>
                  </CardContent>
                </Card>
              )}
            </div>
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}