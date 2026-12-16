import { NextResponse } from 'next/server';

import { getLogger } from '@kit/shared/logger';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';

import featureFlags from '~/config/feature-flags.config';
import { processPendingShipmentEmails } from '~/home/[account]/shipments/_lib/server/shipment-email-processor.service';
import { cronRequestRefusal } from '~/lib/server/cron-auth';

// exceljs + the admin client need the Node.js runtime (not edge).
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Cron job: import shipment CSV/XLSX attachments that arrived by email.
 * Drains incoming_emails rows with entity_type='shipment' & status='processing'
 * by reusing the shared shipment upload core. Invoked by Vercel cron.
 */
export async function GET(request: Request) {
  const logger = await getLogger();

  // Verify this is a valid cron request.
  // TRZ-314: fails closed. Without CRON_SECRET nothing is authorised (lib/server/cron-auth.ts).
  if (cronRequestRefusal(request.headers.get('authorization'))) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  if (!featureFlags.enableShipmentEmailIngestion) {
    return NextResponse.json({ success: true, skipped: 'feature_disabled' });
  }

  const startTime = Date.now();

  try {
    const client = getSupabaseServerAdminClient();
    const results = await processPendingShipmentEmails(client);

    const duration = Date.now() - startTime;
    logger.info(
      { name: 'shipments.email.cron', processed: results.length, duration },
      'Shipment email processing cron complete',
    );

    return NextResponse.json({ success: true, processed: results.length, results });
  } catch (error) {
    logger.error(
      { name: 'shipments.email.cron', error },
      'Shipment email processing cron failed',
    );
    return NextResponse.json(
      { success: false, error: 'Shipment email processing failed' },
      { status: 500 },
    );
  }
}
