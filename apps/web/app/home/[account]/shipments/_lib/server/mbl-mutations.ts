import 'server-only';

import { getSupabaseServerClient } from '@kit/supabase/server-client';

// ----------------------------------------------------------------
// Types
// ----------------------------------------------------------------

export interface CreateMasterBillInput {
  accountId: string;
  mblNumber: string;
  bookingNumber?: string;
  carrier?: string;
  vessel?: string;
  voyage?: string;
  route?: string;
  portOfLoading?: string;
  portOfDischarge?: string;
  notes?: string;
}

export interface UpdateMasterBillInput {
  masterBillId: string;
  accountId: string;
  // Editable identity/route fields
  carrier?: string;
  vessel?: string;
  voyage?: string;
  route?: string;
  portOfLoading?: string;
  portOfDischarge?: string;
  bookingNumber?: string;
  notes?: string;
  // Vessel milestones (date strings YYYY-MM-DD or null to clear)
  etd?: string | null;
  atd?: string | null;
  eta?: string | null;
  ata?: string | null;
  // Audit
  reason?: string;
}

export interface CreateMasterBillResult {
  id: string;
  mbl_number: string;
}

// ----------------------------------------------------------------
// Business Rule Validation
// ----------------------------------------------------------------

/**
 * Check for duplicate MBL number per account.
 * The DB has a UNIQUE(account_id, mbl_number) constraint as a safety net,
 * but we check beforehand to return a friendly error message.
 */
async function checkDuplicateMblNumber(
  accountId: string,
  mblNumber: string,
): Promise<string | null> {
  const client = getSupabaseServerClient();
  const { data, error } = await client
    .from('master_bills')
    .select('id')
    .eq('account_id', accountId)
    .eq('mbl_number', mblNumber)
    .maybeSingle();

  if (error) {
    throw new Error('Failed to check for duplicate MBL number');
  }

  if (data) {
    return `MBL number "${mblNumber}" already exists for this account`;
  }

  return null;
}

// ----------------------------------------------------------------
// Vessel milestone fields for ETA history tracking
// ----------------------------------------------------------------

const VESSEL_MILESTONE_FIELDS = ['etd', 'atd', 'eta', 'ata'] as const;

// ----------------------------------------------------------------
// Mutations
// ----------------------------------------------------------------

/**
 * Create a new Master Bill of Lading with audit trail.
 * - Checks for duplicate MBL number per account
 * - Inserts into master_bills (status auto-derived by trigger)
 * - Creates audit log entry with master_bill_id (XOR: no shipment_id)
 */
export async function createMasterBill(
  input: CreateMasterBillInput,
  userId: string,
): Promise<CreateMasterBillResult> {
  // Duplicate check
  const dupeError = await checkDuplicateMblNumber(
    input.accountId,
    input.mblNumber,
  );
  if (dupeError) {
    throw new Error(dupeError);
  }

  const client = getSupabaseServerClient();

  const { data, error } = await client
    .from('master_bills')
    .insert({
      account_id: input.accountId,
      mbl_number: input.mblNumber,
      booking_number: input.bookingNumber || null,
      carrier: input.carrier || null,
      vessel: input.vessel || null,
      voyage: input.voyage || null,
      route: input.route || null,
      port_of_loading: input.portOfLoading || null,
      port_of_discharge: input.portOfDischarge || null,
      notes: input.notes || null,
      created_by: userId,
      updated_by: userId,
    })
    .select('id, mbl_number')
    .single();

  if (error) {
    // Handle the DB unique constraint as a fallback
    if (error.code === '23505') {
      throw new Error(
        `MBL number "${input.mblNumber}" already exists for this account`,
      );
    }
    console.error('Error creating master bill:', error);
    throw new Error('Failed to create master bill');
  }

  // Audit log entry (master_bill_id set, shipment_id null — satisfies XOR)
  const { error: auditError } = await client
    .from('shipment_audit_log')
    .insert({
      master_bill_id: data.id,
      account_id: input.accountId,
      field_name: 'created',
      new_value: input.mblNumber,
      change_source: 'manual',
      changed_by: userId,
    });

  if (auditError) {
    console.error('Error creating audit log for MBL creation:', auditError);
    // Non-fatal: MBL was created successfully, audit log failure shouldn't block
  }

  return { id: data.id, mbl_number: data.mbl_number };
}

/**
 * Update an existing Master Bill of Lading.
 * - Fetches current row for change detection
 * - For vessel milestone changes: inserts ETA history (master_bill_id, XOR with shipment_id)
 * - For all changes: inserts audit log entries
 * - Status auto-derived from milestones via DB trigger
 */
export async function updateMasterBill(
  input: UpdateMasterBillInput,
  userId: string,
): Promise<void> {
  const client = getSupabaseServerClient();

  // 1. Fetch current MBL row
  const { data: current, error: fetchError } = await client
    .from('master_bills')
    .select('*')
    .eq('id', input.masterBillId)
    .eq('account_id', input.accountId)
    .single();

  if (fetchError || !current) {
    throw new Error(`Master bill not found: ${input.masterBillId}`);
  }

  // 2. Build updates object from non-undefined fields
  const updates: Record<string, unknown> = {
    updated_by: userId,
  };

  // Map of input field -> DB column for non-milestone fields
  const fieldMap: Record<string, string> = {
    carrier: 'carrier',
    vessel: 'vessel',
    voyage: 'voyage',
    route: 'route',
    portOfLoading: 'port_of_loading',
    portOfDischarge: 'port_of_discharge',
    bookingNumber: 'booking_number',
    notes: 'notes',
  };

  // Track changed fields for audit logging
  const changedFields: Array<{
    fieldName: string;
    oldValue: string | null;
    newValue: string | null;
  }> = [];

  // Non-milestone fields
  for (const [inputKey, dbColumn] of Object.entries(fieldMap)) {
    const newVal = input[inputKey as keyof UpdateMasterBillInput];
    if (newVal !== undefined) {
      const dbVal = (newVal as string) || null;
      const oldVal =
        (current[dbColumn as keyof typeof current] as string | null) ?? null;
      if (dbVal !== oldVal) {
        updates[dbColumn] = dbVal;
        changedFields.push({
          fieldName: dbColumn,
          oldValue: oldVal,
          newValue: dbVal,
        });
      }
    }
  }

  // 3. Vessel milestone fields — with ETA history
  for (const field of VESSEL_MILESTONE_FIELDS) {
    const newVal = input[field];
    if (newVal !== undefined) {
      const dbVal = newVal || null;
      const oldVal = (current[field] as string | null) ?? null;

      if (dbVal !== oldVal) {
        updates[field] = dbVal;

        // Insert ETA history entry (master_bill_id set, shipment_id null)
        const { data: existingHistory } = await client
          .from('shipment_eta_history')
          .select('id')
          .eq('master_bill_id', input.masterBillId)
          .eq('field_name', field)
          .limit(1);

        const isInitial = !existingHistory || existingHistory.length === 0;

        const { error: historyError } = await client
          .from('shipment_eta_history')
          .insert({
            master_bill_id: input.masterBillId,
            account_id: input.accountId,
            field_name: field,
            previous_value: isInitial ? null : oldVal,
            new_value: dbVal ?? '',
            is_initial: isInitial,
            change_source: 'manual',
            changed_by: userId,
          });

        if (historyError) {
          console.error(
            `Error inserting ETA history for ${field}:`,
            historyError,
          );
        }

        changedFields.push({
          fieldName: field,
          oldValue: oldVal,
          newValue: dbVal,
        });
      }
    }
  }

  // 4. Insert audit log entries for all changed fields
  if (changedFields.length > 0) {
    const auditEntries = changedFields.map((change) => ({
      master_bill_id: input.masterBillId,
      account_id: input.accountId,
      field_name: change.fieldName,
      old_value: change.oldValue,
      new_value: change.newValue,
      change_source: 'manual' as const,
      changed_by: userId,
      reason: input.reason || null,
    }));

    const { error: auditError } = await client
      .from('shipment_audit_log')
      .insert(auditEntries);

    if (auditError) {
      console.error('Error creating audit log entries:', auditError);
    }
  }

  // 5. Update master_bills row (status auto-derived by trigger)
  // Only update if there are actual field changes beyond updated_by
  if (Object.keys(updates).length > 1) {
    const { error: updateError } = await client
      .from('master_bills')
      .update(updates)
      .eq('id', input.masterBillId)
      .eq('account_id', input.accountId);

    if (updateError) {
      throw new Error(
        `Failed to update master bill: ${updateError.message}`,
      );
    }
  }
}

/**
 * Link a shipment (HBL) to a Master Bill of Lading.
 * - Verifies both entities exist and belong to the same account
 * - Updates shipments.master_bill_id
 * - Creates audit log entry on the shipment (shipment_id set, not master_bill_id)
 */
export async function linkShipmentToMbl(
  shipmentId: string,
  masterBillId: string,
  accountId: string,
  userId: string,
): Promise<void> {
  const client = getSupabaseServerClient();

  // Verify MBL exists and belongs to account
  const { data: mbl, error: mblError } = await client
    .from('master_bills')
    .select('id')
    .eq('id', masterBillId)
    .eq('account_id', accountId)
    .single();

  if (mblError || !mbl) {
    throw new Error('Master bill not found or access denied');
  }

  // Verify shipment exists and belongs to account
  const { data: shipment, error: shipmentError } = await client
    .from('shipments')
    .select('id, master_bill_id')
    .eq('id', shipmentId)
    .eq('account_id', accountId)
    .single();

  if (shipmentError || !shipment) {
    throw new Error('Shipment not found or access denied');
  }

  // Update shipment to link to MBL
  const { error: updateError } = await client
    .from('shipments')
    .update({
      master_bill_id: masterBillId,
      updated_by: userId,
    })
    .eq('id', shipmentId)
    .eq('account_id', accountId);

  if (updateError) {
    throw new Error(`Failed to link shipment to MBL: ${updateError.message}`);
  }

  // Audit log entry on the shipment (shipment_id set, not master_bill_id)
  const { error: auditError } = await client
    .from('shipment_audit_log')
    .insert({
      shipment_id: shipmentId,
      account_id: accountId,
      field_name: 'master_bill_id',
      old_value: shipment.master_bill_id || null,
      new_value: masterBillId,
      change_source: 'manual',
      changed_by: userId,
    });

  if (auditError) {
    console.error('Error creating audit log for MBL link:', auditError);
  }
}

/**
 * Unlink a shipment (HBL) from its Master Bill of Lading.
 * - Fetches current master_bill_id for audit trail
 * - Sets shipments.master_bill_id to null
 * - Creates audit log entry on the shipment
 */
export async function unlinkShipmentFromMbl(
  shipmentId: string,
  accountId: string,
  userId: string,
): Promise<void> {
  const client = getSupabaseServerClient();

  // Fetch current shipment to get the current master_bill_id
  const { data: shipment, error: fetchError } = await client
    .from('shipments')
    .select('id, master_bill_id')
    .eq('id', shipmentId)
    .eq('account_id', accountId)
    .single();

  if (fetchError || !shipment) {
    throw new Error('Shipment not found or access denied');
  }

  if (!shipment.master_bill_id) {
    throw new Error('Shipment is not linked to any master bill');
  }

  const previousMblId = shipment.master_bill_id;

  // Update shipment to unlink from MBL
  const { error: updateError } = await client
    .from('shipments')
    .update({
      master_bill_id: null,
      updated_by: userId,
    })
    .eq('id', shipmentId)
    .eq('account_id', accountId);

  if (updateError) {
    throw new Error(
      `Failed to unlink shipment from MBL: ${updateError.message}`,
    );
  }

  // Audit log entry
  const { error: auditError } = await client
    .from('shipment_audit_log')
    .insert({
      shipment_id: shipmentId,
      account_id: accountId,
      field_name: 'master_bill_id',
      old_value: previousMblId,
      new_value: null,
      change_source: 'manual',
      changed_by: userId,
    });

  if (auditError) {
    console.error('Error creating audit log for MBL unlink:', auditError);
  }
}
