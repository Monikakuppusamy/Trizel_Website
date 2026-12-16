import 'server-only';

import { SupabaseClient } from '@supabase/supabase-js';

import { Database } from '~/lib/database.types';

/**
 * Fetch all documents for a given entity (HBL or container).
 *
 * Returns documents ordered by document_type ascending, then version_number
 * descending (newest version first within each type).
 *
 * RLS on shipment_documents handles account scoping automatically via the
 * can_view_shipments policy — no explicit account_id filter is needed here.
 *
 * Returns the raw query result so the caller can handle errors.
 */
export function getDocumentsByEntity(
  client: SupabaseClient<Database>,
  entityType: 'hbl' | 'container',
  entityId: string,
) {
  return client
    .from('shipment_documents')
    .select('*')
    .eq('entity_type', entityType)
    .eq('entity_id', entityId)
    .is('deleted_at', null)
    .order('document_type', { ascending: true })
    .order('version_number', { ascending: false });
}

/**
 * Fetch the active documents on the parent HBL for a container detail page.
 *
 * Used to display parent HBL documents as a read-only cross-link on the
 * container detail page.
 *
 * Returns the raw query result so the caller can handle errors.
 */
export function getParentHblDocuments(
  client: SupabaseClient<Database>,
  houseBillId: string,
) {
  return client
    .from('shipment_documents')
    .select('*')
    .eq('entity_type', 'hbl')
    .eq('entity_id', houseBillId)
    .eq('status', 'active')
    .is('deleted_at', null)
    .order('document_type', { ascending: true });
}
