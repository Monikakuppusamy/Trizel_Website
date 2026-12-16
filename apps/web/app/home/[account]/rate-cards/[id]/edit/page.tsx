import { Button } from '@kit/ui/button';
import { ArrowLeftIcon } from 'lucide-react';
import Link from 'next/link';
import { PageBody } from '@kit/ui/page';
import { notFound } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { RateCardCreationForm } from '../../_components/rate-card-creation-form';
import { getRateCardById, getAccountIdBySlug } from '../../_lib/server/rate-card-actions';
import { getVendorRelationshipsForLSP } from '../../_lib/server/vendor-relationship-actions';
import { SmartVersionButton } from '../../_components/smart-version-button';
import { ValidationWarningsAlert } from '../../_components/validation-warnings-alert';
import { checkIsVendor } from '../../../_lib/server/check-vendor-status';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';
import { parseDateFromDatabase } from '~/lib/utils/date-format';

interface RateCardEditProps {
  params: Promise<{
    id: string;
    account: string;
  }>;
}

export default async function RateCardEditPage({ params }: RateCardEditProps) {
  const { id, account: accountSlug } = await params;

  const rateCardData = await getRateCardById(id, accountSlug);

  if (!rateCardData) {
    return notFound();
  }
  
  // Get the current account ID and vendor relationships
  const accountId = await getAccountIdBySlug(accountSlug);
  
  // Check account type
  const client = getSupabaseServerClient();
  const { data: accountData } = await client
    .from('accounts')
    .select('account_type')
    .eq('id', accountId)
    .single();
  const accountType = accountData?.account_type as 'lsp' | 'shipper' || 'shipper';
  
  // Check if current user is a vendor
  const user = await requireUserInServerComponent();
  const isVendor = await checkIsVendor(user.id, accountId);
  
  // For LSP accounts, get vendor relationships; for shipper accounts, pass empty array
  const vendorRelationships = accountType === 'lsp'
    ? await getVendorRelationshipsForLSP(accountId)
    : [];

  return (
    <>
    <PageBody>
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold tracking-tight">Edit Rate Card</h1>
            <p className="text-muted-foreground">
              Update the rate card information and charges.
            </p>
          </div>
          
          <div className="flex items-center gap-2">
            {/* Smart versioning button - shows when needed */}
            <SmartVersionButton
              rateCardId={id}
              rateCardName={rateCardData.rate_card.rate_card_name || rateCardData.rate_card.rate_card_id}
              accountSlug={accountSlug}
              approvalStatus={(rateCardData.rate_card as any).approval_status || 'draft'}
              isTemplate={!rateCardData.rate_card.customer && !rateCardData.rate_card.vendor_relationship_id && accountType === 'lsp'}
              variant="outline"
              isVendor={isVendor}
              accountType={accountType}
            />
            
            <Button variant="outline" asChild>
              <Link href={`/home/${accountSlug}/rate-cards`}>
                View All Rate Cards
              </Link>
            </Button>
          </div>
        </div>

        {/* Validation Warnings Alert - Show if rate card needs review */}
        <ValidationWarningsAlert
          approvalMetadata={(rateCardData.rate_card as any).approval_metadata}
          rateCardId={id}
        />

        <RateCardCreationForm
          initialData={rateCardData.rate_card as any}
          initialLanePairs={rateCardData.rate_card.lane_pairs?.map(lp => {
            const lanePair: any = {
              id: lp.id,
              service_scope: lp.service_scope,
              origin_location_code: lp.origin_location_code ?? undefined,
              port_of_loading_code: lp.port_of_loading_code,
              port_of_discharge_code: lp.port_of_discharge_code,
              delivery_location_code: lp.delivery_location_code ?? undefined,
              carrier_id: lp.carrier_id || '',
              // For multi-select, we need to set selected_carrier_ids with the single carrier_id
              selected_carrier_ids: lp.carrier_id ? [lp.carrier_id] : [],
              service_type_id: lp.service_type_id || '',
              container_type_id: lp.container_type_id || '',
              container_size_id: lp.container_size_id || '',
              incoterms_id: lp.incoterms_id || '',
              effective_from: parseDateFromDatabase(lp.effective_from) || new Date(),
              effective_to: lp.effective_to ? parseDateFromDatabase(lp.effective_to) : undefined,
              lane_valid_from: parseDateFromDatabase((lp as any).lane_valid_from),
              lane_valid_to: parseDateFromDatabase((lp as any).lane_valid_to),
              transit_time_days: lp.transit_time_days,
              frequency: lp.frequency || undefined,
              demurrage_origin_days: lp.demurrage_origin_days,
              detention_origin_days: lp.detention_origin_days,
              demurrage_destination_days: lp.demurrage_destination_days,
              detention_destination_days: lp.detention_destination_days,
              notes: lp.notes || undefined,
              charges: (lp.charges || []).map(charge => ({
                id: charge.id,
                charge_code_id: charge.charge_code_id || undefined,
                charge_name: charge.charge_code?.charge_name || charge.charge_description || charge.charge_code || 'Unknown Charge',
                charge_description: charge.charge_description || charge.charge_code?.description || undefined,
                charge_amount: charge.charge_amount,
                charge_currency: charge.charge_currency,
                unit_of_measurement_id: charge.unit_of_measurement_id || undefined,
                uom: charge.uom || undefined,
                charge_segment: charge.charge_segment,
                exchange_rate_to_base: charge.exchange_rate_to_base,
                minimum_charge: charge.minimum_charge,
                maximum_charge: charge.maximum_charge,
                apply_per_container: charge.apply_per_container || false,
                is_mandatory: charge.is_mandatory || false,
                sort_order: charge.sort_order || 1,
                // PCT applies-to base charge linkage
                base_charge_code_ids: (charge as any).base_charge_code_ids || null,
                // Template linking fields
                charge_template_id: (charge as any).charge_template_id || undefined,
                original_template_id: (charge as any).original_template_id || undefined,
                is_template_linked: (charge as any).is_template_linked || false,
                template_snapshot: (charge as any).template_snapshot || undefined,
              }))
            };
            
            // Only include transport_mode_id if it has a value
            if (lp.transport_mode_id) {
              lanePair.transport_mode_id = lp.transport_mode_id;
            }
            
            return lanePair;
          }) || []}
          isEditing={true}
          accountSlug={accountSlug}
          vendorRelationships={vendorRelationships as any}
          validationWarnings={(rateCardData.rate_card as any).approval_metadata?.validation_warnings || []}
        />
      </div>
    </PageBody>
    </>
  );
} 