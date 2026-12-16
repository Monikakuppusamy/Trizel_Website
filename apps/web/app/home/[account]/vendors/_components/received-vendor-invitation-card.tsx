'use client';

import { Building2, Calendar, Clock, Mail, MessageSquare } from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardFooter } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';

import { formatRelativeTime, formatDate } from '~/lib/utils/date-format';

interface ReceivedVendorInvitationCardProps {
  invitation: {
    id: string;
    shipper_account_id: string;
    vendor_email: string;
    vendor_name: string;
    invitation_message: string | null;
    created_at: string;
    expires_at: string;
    shipper_name: string;
    shipper_email: string | null;
    shipper_picture_url: string | null;
    shipper_slug: string | null;
  };
  onAccept: (invitationId: string) => void;
  onDecline: (invitationId: string) => void;
  isPending: boolean;
}

export function ReceivedVendorInvitationCard({
  invitation,
  onAccept,
  onDecline,
  isPending,
}: ReceivedVendorInvitationCardProps) {
  const daysUntilExpiry = Math.ceil(
    // eslint-disable-next-line react-hooks/purity -- Date.now() for display calculation
    (new Date(invitation.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
  );

  const isExpiringSoon = daysUntilExpiry < 7;

  return (
    <Card className="overflow-hidden">
      <CardContent className="pt-6">
        <div className="flex items-start gap-4">
          {/* Shipper Avatar */}
          <div className="flex-shrink-0">
            {invitation.shipper_picture_url ? (
              <img
                src={invitation.shipper_picture_url}
                alt={invitation.shipper_name}
                className="h-12 w-12 rounded-full object-cover"
              />
            ) : (
              <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                <Building2 className="h-6 w-6 text-primary" />
              </div>
            )}
          </div>

          {/* Invitation Details */}
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-lg font-semibold truncate">
                {invitation.shipper_name}
              </h3>
              <Badge variant="secondary">Shipper</Badge>
            </div>

            {invitation.shipper_email && (
              <div className="flex items-center gap-2 text-sm text-muted-foreground mt-1">
                <Mail className="h-3.5 w-3.5" />
                <span className="truncate">{invitation.shipper_email}</span>
              </div>
            )}

            <div className="flex items-center gap-4 text-sm text-muted-foreground mt-2">
              <div className="flex items-center gap-1.5">
                <Calendar className="h-3.5 w-3.5" />
                <span>Sent {formatRelativeTime(invitation.created_at)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <Clock className="h-3.5 w-3.5" />
                <span className={isExpiringSoon ? 'text-destructive font-medium' : ''}>
                  Expires {formatDate(invitation.expires_at)}
                </span>
              </div>
            </div>

            {/* Invitation Message */}
            {invitation.invitation_message && (
              <div className="mt-4 bg-muted/50 rounded-lg p-3">
                <div className="flex items-start gap-2">
                  <MessageSquare className="h-4 w-4 text-muted-foreground mt-0.5 flex-shrink-0" />
                  <p className="text-sm text-muted-foreground italic">
                    &quot;{invitation.invitation_message}&quot;
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      </CardContent>

      <CardFooter className="bg-muted/30 border-t px-6 py-4">
        <div className="flex items-center justify-between w-full">
          <p className="text-sm text-muted-foreground">
            {invitation.shipper_name} wants you to be their vendor
          </p>
          <div className="flex gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => onDecline(invitation.id)}
              disabled={isPending}
            >
              Decline
            </Button>
            <Button
              size="sm"
              onClick={() => onAccept(invitation.id)}
              disabled={isPending}
            >
              Accept
            </Button>
          </div>
        </div>
      </CardFooter>
    </Card>
  );
}
