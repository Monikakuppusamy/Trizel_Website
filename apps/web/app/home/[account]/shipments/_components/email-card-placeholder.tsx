'use client';

import { Mail } from 'lucide-react';
import { Badge } from '@kit/ui/badge';
import { Card, CardContent } from '@kit/ui/card';

import featureFlags from '~/config/feature-flags.config';
import { EMAIL_INGEST_DOMAIN } from '~/lib/env/email-domain';

interface EmailCardPlaceholderProps {
  accountSlug: string;
}

/**
 * The shipment email address card. It shows only while shipment email ingestion is on: with the flag off the cron
 * does nothing with mail sent to the address, so the card would advertise an address that does not work (TRZ-526).
 */
export function EmailCardPlaceholder({ accountSlug }: EmailCardPlaceholderProps) {
  if (!featureFlags.enableShipmentEmailIngestion) {
    return null;
  }

  const emailAddress = `shipment+${accountSlug}@${EMAIL_INGEST_DOMAIN}`;

  return (
    <Card data-test="email-card-placeholder">
      <CardContent className="flex items-start gap-3 pt-4">
        <Mail className="text-muted-foreground mt-0.5 h-5 w-5 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex items-center justify-between gap-2">
            <p className="text-sm font-medium">Email Processing</p>
            <Badge variant="secondary" className="text-xs">
              Active
            </Badge>
          </div>
          <p className="font-mono bg-muted inline-block rounded px-2 py-1 text-sm">
            {emailAddress}
          </p>
          <p className="text-muted-foreground text-xs">
            Email a CSV or XLSX shipment template to this address to auto-process it
          </p>
        </div>
      </CardContent>
    </Card>
  );
}
