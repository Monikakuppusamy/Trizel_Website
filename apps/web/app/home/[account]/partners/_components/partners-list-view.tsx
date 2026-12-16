'use client';

import Link from 'next/link';
import { useState, useTransition } from 'react';
import { MoreHorizontal, Mail, AlertTriangle, TrendingUp, Plus, FileText } from 'lucide-react';
import { formatPercent } from '~/lib/utils/format';
import { toast } from '@kit/ui/sonner';

import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '@kit/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { If } from '@kit/ui/if';

import type { PartnerWithDetails } from '../_lib/server/get-partners';
import { InvitePartnerDialog } from './invite-partner-dialog';
import { 
  resendPartnerInvitationAction, 
  cancelPartnerInvitationAction 
} from '../_lib/server/partner-actions';

interface PartnersListViewProps {
  partners: PartnerWithDetails[];
  invitations: any[];
  accountSlug: string;
  accountId: string;
}

export function PartnersListView({ 
  partners, 
  invitations,
  accountSlug,
  accountId
}: PartnersListViewProps) {
  const [selectedTab, setSelectedTab] = useState('active');
  
  const activePartners = partners.filter(s => s.status === 'active');
  const inactivePartners = partners.filter(s => s.status !== 'active');
  const pendingInvitations = invitations.filter(i => i.status === 'pending');

  return (
    <div className="space-y-6">
      {/* Metrics Cards */}
      <div className="grid gap-4 md:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Partners
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{activePartners.length}</div>
            <p className="text-xs text-muted-foreground">
              Active partnerships
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Average Performance
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {activePartners.length > 0
                ? (activePartners.reduce((acc, s) => acc + (s.performance_score || 0), 0) / activePartners.length).toFixed(1)
                : '0'}%
            </div>
            <p className="text-xs text-muted-foreground">
              Overall score
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Average Markup
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {activePartners.length > 0
                ? formatPercent(activePartners.reduce((acc, s) => acc + (s.markup_percentage || 0), 0) / activePartners.length * 100)
                : '0%'}
            </div>
            <p className="text-xs text-muted-foreground">
              On partner rates
            </p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Pending Invitations
            </CardTitle>
            <Mail className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{pendingInvitations.length}</div>
            <p className="text-xs text-muted-foreground">
              Awaiting response
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Partners List */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle>Partner Relationships</CardTitle>
              <CardDescription>
                Manage your LSP-to-LSP partner relationships
              </CardDescription>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" asChild>
                <Link href={`/home/${accountSlug}/partners/rate-cards`}>
                  <FileText className="mr-2 h-4 w-4" />
                  View Rate Cards
                </Link>
              </Button>
              <InvitePartnerDialog accountId={accountId}>
                <Button>
                  <Plus className="mr-2 h-4 w-4" />
                  Invite Partner
                </Button>
              </InvitePartnerDialog>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <Tabs value={selectedTab} onValueChange={setSelectedTab}>
            <TabsList>
              <TabsTrigger value="active">
                Active ({activePartners.length})
              </TabsTrigger>
              <TabsTrigger value="pending">
                Pending ({pendingInvitations.length})
              </TabsTrigger>
              <TabsTrigger value="inactive">
                Inactive ({inactivePartners.length})
              </TabsTrigger>
            </TabsList>

            <TabsContent value="active" className="mt-6">
              <If condition={activePartners.length > 0} fallback={
                <div className="text-center py-8 text-muted-foreground">
                  No active partners. Invite LSPs to expand your service network.
                </div>
              }>
                <PartnersTable 
                  partners={activePartners} 
                  accountSlug={accountSlug}
                />
              </If>
            </TabsContent>

            <TabsContent value="pending" className="mt-6">
              <If condition={pendingInvitations.length > 0} fallback={
                <div className="text-center py-8 text-muted-foreground">
                  No pending invitations.
                </div>
              }>
                <InvitationsTable invitations={pendingInvitations} accountId={accountId} />
              </If>
            </TabsContent>

            <TabsContent value="inactive" className="mt-6">
              <If condition={inactivePartners.length > 0} fallback={
                <div className="text-center py-8 text-muted-foreground">
                  No inactive partners.
                </div>
              }>
                <PartnersTable 
                  partners={inactivePartners} 
                  accountSlug={accountSlug}
                />
              </If>
            </TabsContent>
          </Tabs>
        </CardContent>
      </Card>
    </div>
  );
}

function PartnersTable({ 
  partners,
  accountSlug 
}: { 
  partners: any[];
  accountSlug: string;
}) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Partner</TableHead>
          <TableHead>Code</TableHead>
          <TableHead>Services</TableHead>
          <TableHead>Markup</TableHead>
          <TableHead>Performance</TableHead>
          <TableHead>Status</TableHead>
          <TableHead></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {partners.map((partner) => (
          <TableRow key={partner.id}>
            <TableCell>
              <div>
                <div className="font-medium">
                  {partner.partner_name}
                </div>
                <div className="text-sm text-muted-foreground">
                  {partner.primary_contact_email}
                </div>
              </div>
            </TableCell>
            <TableCell>
              <code className="text-sm">{partner.partner_code}</code>
            </TableCell>
            <TableCell>
              <div className="flex flex-wrap gap-1">
                {partner.partner_freight_modes?.slice(0, 2).map((mode: any) => (
                  <Badge key={mode} variant="secondary" className="text-xs">
                    {mode}
                  </Badge>
                ))}
                {partner.partner_freight_modes && 
                 partner.partner_freight_modes.length > 2 && (
                  <Badge variant="secondary" className="text-xs">
                    +{partner.partner_freight_modes.length - 2}
                  </Badge>
                )}
              </div>
            </TableCell>
            <TableCell>
              <div className="flex items-center gap-1">
                <span className="font-medium">
                  {formatPercent(partner.markup_percentage * 100)}
                </span>
                <span className="text-xs text-muted-foreground">
                  {partner.markup_type}
                </span>
              </div>
            </TableCell>
            <TableCell>
              <div className="space-y-1">
                <If condition={partner.performance_score !== null}>
                  <div className="flex items-center gap-2">
                    <div className="w-16 bg-secondary rounded-full h-2">
                      <div 
                        className="bg-primary h-2 rounded-full"
                        style={{ width: `${partner.performance_score}%` }}
                      />
                    </div>
                    <span className="text-xs text-muted-foreground">
                      {partner.performance_score}%
                    </span>
                  </div>
                </If>
              </div>
            </TableCell>
            <TableCell>
              <Badge 
                variant={partner.status === 'active' ? 'default' : 'secondary'}
              >
                {partner.status}
              </Badge>
            </TableCell>
            <TableCell>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon">
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuLabel>Actions</DropdownMenuLabel>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem asChild>
                    <Link href={`/home/${accountSlug}/partners/${partner.id}`}>
                      View Details
                    </Link>
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    Edit Markup
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    View Rate Cards
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem className="text-destructive">
                    {partner.status === 'active' ? 'Deactivate' : 'Activate'}
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function InvitationsTable({ invitations, accountId }: { invitations: any[], accountId: string }) {
  const [isPending, startTransition] = useTransition();

  const handleResendInvitation = (invitationId: string) => {
    startTransition(async () => {
      const result = await resendPartnerInvitationAction({
        invitationId,
        accountId,
      });

      if (result.success) {
        toast.success(result.message || 'Invitation resent successfully');
      } else {
        toast.error(result.error || 'Failed to resend invitation');
      }
    });
  };

  const handleCancelInvitation = (invitationId: string) => {
    startTransition(async () => {
      const result = await cancelPartnerInvitationAction({
        invitationId,
        accountId,
      });

      if (result.success) {
        toast.success(result.message || 'Invitation cancelled successfully');
      } else {
        toast.error(result.error || 'Failed to cancel invitation');
      }
    });
  };

  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Partner</TableHead>
          <TableHead>Email</TableHead>
          <TableHead>Invited</TableHead>
          <TableHead>Expires</TableHead>
          <TableHead>Status</TableHead>
          <TableHead></TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {invitations.map((invitation) => (
          <TableRow key={invitation.id}>
            <TableCell className="font-medium">
              {invitation.partner_name}
            </TableCell>
            <TableCell>{invitation.partner_email}</TableCell>
            <TableCell>
              {new Date(invitation.created_at).toLocaleDateString()}
            </TableCell>
            <TableCell>
              {new Date(invitation.expires_at).toLocaleDateString()}
            </TableCell>
            <TableCell>
              <Badge variant="secondary">
                {invitation.status}
              </Badge>
            </TableCell>
            <TableCell>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button variant="ghost" size="icon" disabled={isPending}>
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem 
                    onClick={() => handleResendInvitation(invitation.id)}
                    disabled={isPending}
                  >
                    Resend Invitation
                  </DropdownMenuItem>
                  <DropdownMenuItem 
                    className="text-destructive"
                    onClick={() => handleCancelInvitation(invitation.id)}
                    disabled={isPending}
                  >
                    Cancel Invitation
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}