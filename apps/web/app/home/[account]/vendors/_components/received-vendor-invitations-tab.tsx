'use client';

import { useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Mail } from 'lucide-react';

import { Card, CardContent } from '@kit/ui/card';
import {
  EmptyState,
  EmptyStateHeading,
  EmptyStateText,
  EmptyMedia,
} from '@kit/ui/empty-state';
import { toast } from '@kit/ui/sonner';

import { ReceivedVendorInvitationCard } from './received-vendor-invitation-card';
import {
  acceptReceivedVendorInvitationAction,
  declineReceivedVendorInvitationAction,
  type ReceivedVendorInvitation,
} from '../_lib/server/received-vendor-invitation-actions';

interface ReceivedVendorInvitationsTabProps {
  invitations: ReceivedVendorInvitation[];
  accountId: string;
  accountSlug: string;
}

export function ReceivedVendorInvitationsTab({
  invitations,
  accountId,
  accountSlug,
}: ReceivedVendorInvitationsTabProps) {
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  const handleAccept = (invitationId: string) => {
    startTransition(async () => {
      try {
        const result = await acceptReceivedVendorInvitationAction({
          invitationId,
          acceptingAccountId: accountId,
        });

        if (result.success) {
          toast.success('Invitation accepted', {
            description: 'You are now a vendor for this shipper.',
          });
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to accept invitation');
        }
      } catch (error) {
        toast.error('An unexpected error occurred');
      }
    });
  };

  const handleDecline = (invitationId: string) => {
    startTransition(async () => {
      try {
        const result = await declineReceivedVendorInvitationAction({
          invitationId,
        });

        if (result.success) {
          toast.success('Invitation declined');
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to decline invitation');
        }
      } catch (error) {
        toast.error('An unexpected error occurred');
      }
    });
  };

  if (invitations.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          <EmptyState className="py-8">
            <EmptyMedia variant="icon">
              <Mail className="h-6 w-6" />
            </EmptyMedia>
            <EmptyStateHeading>No received invitations</EmptyStateHeading>
            <EmptyStateText>
              You haven&apos;t received any vendor invitations from shippers yet
            </EmptyStateText>
          </EmptyState>
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="grid grid-cols-1 gap-4">
      {invitations.map((invitation) => (
        <ReceivedVendorInvitationCard
          key={invitation.id}
          invitation={invitation}
          onAccept={handleAccept}
          onDecline={handleDecline}
          isPending={isPending}
        />
      ))}
    </div>
  );
}
