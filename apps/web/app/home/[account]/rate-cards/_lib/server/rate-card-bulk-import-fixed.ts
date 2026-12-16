import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { revalidatePath } from 'next/cache';

// Define types locally since they're not exported from rate-card-actions
interface BulkImportRow {
  [key: string]: unknown;
}

interface BulkImportResult {
  success: boolean;
  error?: string;
  imported?: number;
  failed?: number;
  errors?: Array<{ row: number; error: string }>;
}

// ===== BULK IMPORT OPERATIONS =====

export async function bulkImportRateCards(
  accountId: string, 
  rows: BulkImportRow[],
  userIsSuperAdmin: boolean
): Promise<BulkImportResult> {
  const supabase = getSupabaseServerClient();
  const errors: Array<{ row: number; error: string }> = [];
  let imported = 0;

  try {
    // Group rows by rate card name to create consolidated rate cards
    const rateCardGroups = new Map<string, BulkImportRow[]>();
    
    rows.forEach(row => {
      const key = `${String(row.rate_card_name)}-${String(row.carrier_name)}-${String(row.service_type)}`;
      if (!rateCardGroups.has(key)) {
        rateCardGroups.set(key, []);
      }
      rateCardGroups.get(key)!.push(row);
    });

    // Process each rate card group
    for (const [key, groupRows] of rateCardGroups) {
      try {
        const firstRow = groupRows[0]!;

        // 1. Find or create carrier (NOW GLOBAL - no account_id)
        let carrierId: string;
        const { data: existingCarrier } = await supabase
          .from('carriers')
          .select('id')
          .eq('carrier_name', String(firstRow.carrier_name))
          .single();

        if (existingCarrier) {
          carrierId = existingCarrier.id;
        } else if (userIsSuperAdmin) {
          const { data: newCarrier, error: carrierError } = await supabase
            .from('carriers')
            .insert({
              carrier_code: String(firstRow.carrier_name).substring(0, 4).toUpperCase(),
              carrier_name: String(firstRow.carrier_name),
              description: `Carrier imported from Excel: ${String(firstRow.carrier_name)}`
            })
            .select('id')
            .single();

          if (carrierError || !newCarrier) {
            errors.push({ row: 0, error: `Failed to create carrier ${String(firstRow.carrier_name)}: ${carrierError?.message}` });
            continue;
          }
          carrierId = newCarrier.id;
        } else {
          errors.push({ row: 0, error: `Carrier ${String(firstRow.carrier_name)} does not exist and cannot be created by this user. Please contact an admin to add it.` });
          continue;
        }

        // 2. Find service type (NOW GLOBAL - no account_id)
        const { data: serviceType } = await supabase
          .from('service_types')
          .select('id')
          .eq('service_type', String(firstRow.service_type))  // Fixed: was service_type_name
          .single();

        if (!serviceType) {
          errors.push({ row: 0, error: `Service type ${String(firstRow.service_type)} not found for rate card ${String(firstRow.rate_card_name)}` });
          continue;
        }

        // 3. Find currency (NOW GLOBAL - no account_id)
        const { data: currency } = await supabase
          .from('currencies')
          .select('id')
          .eq('currency_code', String(firstRow.currency))
          .single();

        if (!currency) {
          errors.push({ row: 0, error: `Currency ${String(firstRow.currency)} not found for rate card ${String(firstRow.rate_card_name)}` });
          continue;
        }

        // 4. Create the rate card (still account-specific)
        const { data: rateCard, error: rateCardError } = await supabase
          .from('rate_cards')
          .insert({
            account_id: accountId,
            rate_card_id: `${String(firstRow.carrier_name).substring(0, 4).toUpperCase()}-${Date.now()}`,
            rate_card_name: String(firstRow.rate_card_name),
            carrier_id: carrierId,
            effective_from: new Date().toISOString(),
            is_active: true,
            base_currency: String(firstRow.currency),
            comments: `Bulk imported from Excel`
          })
          .select('id')
          .single();

        if (rateCardError || !rateCard) {
          errors.push({ row: 0, error: `Failed to create rate card ${String(firstRow.rate_card_name)}: ${rateCardError?.message}` });
          continue;
        }

        // 5. Group charges by lane (origin/POL/POD/delivery combination)
        const laneGroups = new Map<string, BulkImportRow[]>();
        
        groupRows.forEach(row => {
          const laneKey = `${String(row.origin_location || 'NULL')}-${String(row.port_of_loading)}-${String(row.port_of_discharge)}-${String(row.delivery_location || 'NULL')}`;
          if (!laneGroups.has(laneKey)) {
            laneGroups.set(laneKey, []);
          }
          laneGroups.get(laneKey)!.push(row);
        });

        // 6. Create lane pairs and charges
        for (const [laneKey, laneRows] of laneGroups) {
          try {
            const laneRow = laneRows[0];
            if (!laneRow) {
              continue; // Skip if no lane data
            }

            // Determine service scope based on locations
            let serviceScope: 'DOOR_TO_DOOR' | 'DOOR_TO_PORT' | 'PORT_TO_PORT' | 'PORT_TO_DOOR' = 'PORT_TO_PORT';
            
            const hasOrigin = laneRow.origin_location && 
                             typeof laneRow.origin_location === 'string' && 
                             laneRow.origin_location.trim() !== '' && 
                             laneRow.origin_location !== laneRow.port_of_loading;
            const hasDelivery = laneRow.delivery_location && 
                               typeof laneRow.delivery_location === 'string' && 
                               laneRow.delivery_location.trim() !== '' && 
                               laneRow.delivery_location !== laneRow.port_of_discharge;
            
            if (hasOrigin && hasDelivery) {
              serviceScope = 'DOOR_TO_DOOR';
            } else if (hasOrigin && !hasDelivery) {
              serviceScope = 'DOOR_TO_PORT';
            } else if (!hasOrigin && hasDelivery) {
              serviceScope = 'PORT_TO_DOOR';
            } else {
              serviceScope = 'PORT_TO_PORT';
            }

            // Get default container type and size (FCL 40GP for now)
            const { data: containerType } = await supabase
              .from('container_types')
              .select('id')
              .eq('container_type', 'fcl')
              .single();

            const { data: containerSize } = await supabase
              .from('container_sizes')
              .select('id')
              .eq('size_code', '40GP')
              .single();

            // Create lane pair
            const { data: lanePair, error: lanePairError } = await supabase
              .from('rate_card_lane_pairs')
              .insert({
                account_id: accountId,
                rate_card_id: rateCard.id,
                carrier_id: carrierId,
                service_type_id: serviceType.id,
                service_scope: serviceScope,
                origin_location_code: hasOrigin ? String(laneRow.origin_location) : null,
                port_of_loading_code: String(laneRow.port_of_loading),
                port_of_discharge_code: String(laneRow.port_of_discharge),
                delivery_location_code: hasDelivery ? String(laneRow.delivery_location) : null,
                container_type_id: containerType?.id || null,
                container_size_id: containerSize?.id || null,
                transit_time_days: laneRow.transit_time_days ? Number(laneRow.transit_time_days) : 14,
                effective_from: new Date().toISOString(),
                is_active: true,
                // Add lane validity dates if provided
                lane_valid_from: laneRow.lane_valid_from || null,
                lane_valid_to: laneRow.lane_valid_to || null
              } as any)
              .select('id')
              .single();

            if (lanePairError || !lanePair) {
              errors.push({ row: 0, error: `Failed to create lane pair for ${laneKey}: ${lanePairError?.message}` });
              continue;
            }

            // 7. Create charges for this lane pair
            for (const chargeRow of laneRows) {
              try {
                // Find charge code (NOW GLOBAL - no account_id)
                const { data: chargeCode } = await supabase
                  .from('charge_codes')
                  .select('id')
                  .eq('charge_code', parseInt(String(chargeRow.charge_code)))
                  .single();

                // Get unit of measurement (default to TEU)
                const { data: unitOfMeasurement } = await supabase
                  .from('units_of_measurement')
                  .select('id')
                  .eq('unit_of_measurement', 'TEU')
                  .single();

                // Determine UOM based on charge row or defaults
                let uom = 'per container'; // default
                if (chargeRow.uom) {
                  uom = String(chargeRow.uom);
                }

                // Create the charge
                const { error: chargeError } = await supabase
                  .from('rate_card_charges')
                  .insert({
                    account_id: accountId,
                    lane_pair_id: lanePair.id,
                    charge_code_id: chargeCode?.id || null,
                    charge_name: String(chargeRow.charge_name),
                    charge_amount: Number(chargeRow.amount),
                    charge_currency: String(firstRow.currency),
                    charge_segment: String(chargeRow.segment) as 'ORG' | 'PTP' | 'DEST' | 'MGMT',
                    unit_of_measurement_id: unitOfMeasurement?.id || null,
                    uom: uom,
                    exchange_rate_to_base: 1.0,
                    base_currency_amount: Number(chargeRow.amount),
                    is_active: true,
                    is_mandatory: true,
                    sort_order: String(chargeRow.segment) === 'ORG' ? 1 : String(chargeRow.segment) === 'PTP' ? 2 : String(chargeRow.segment) === 'DEST' ? 3 : 4,
                    charge_description: chargeRow.description ? String(chargeRow.description) : null
                  });

                if (chargeError) {
                  errors.push({ row: 0, error: `Failed to create charge ${String(chargeRow.charge_name)}: ${chargeError.message}` });
                } else {
                  // Calculate summary after creating charges
                  await supabase.rpc('calculate_lane_pair_summary', {
                    p_lane_pair_id: lanePair.id
                  });
                }
              } catch (chargeErr) {
                errors.push({ row: 0, error: `Error processing charge ${String(chargeRow.charge_name)}: ${chargeErr}` });
              }
            }
          } catch (laneErr) {
            errors.push({ row: 0, error: `Error processing lane ${laneKey}: ${laneErr}` });
          }
        }

        imported++;
      } catch (groupErr) {
        errors.push({ row: 0, error: `Error processing rate card group ${key}: ${groupErr}` });
      }
    }

    // Revalidate the rate cards page
    revalidatePath(`/home/[account]/rate-cards`);

    return {
      success: imported > 0,
      imported,
      errors,
      error: imported === 0 ? 'No rate cards were imported' : undefined
    };

  } catch (error) {
    console.error('Bulk import error:', error);
    return {
      success: false,
      imported: 0,
      errors: [{ row: 0, error: `Bulk import failed: ${error}` }],
      error: 'Bulk import operation failed'
    };
  }
}