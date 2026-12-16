'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import {
  Building2,
  Users,
  UserCheck,
  UserX,
  Clock,
  Mail,
  MoreVertical,
  Eye,
  Send,
  X
} from 'lucide-react';

import { Button } from '@kit/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@kit/ui/dropdown-menu';
import { Badge } from '@kit/ui/badge';
import { Trans } from '@kit/ui/trans';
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

import { InviteCustomerDialog } from './invite-customer-dialog';
import { ReceivedVendorInvitationsTab } from '../../vendors/_components/received-vendor-invitations-tab';
import { resendCustomerInvitationAction, cancelCustomerInvitationAction } from '../_lib/server/customer-actions';
import type { ReceivedVendorInvitation } from '../../vendors/_lib/server/received-vendor-invitation-actions';

interface Customer {
  id: string;
  customer_name: string;
  customer_code: string;
  customer_status: string;
  customer_category: string | null;
  customer_tier: string | null;
  primary_contact_name: string | null;
  primary_contact_email: string | null;
  source_type?: 'customer_relationship' | 'vendor_relationship';
  primary_contact_phone: string | null;
  account_name: string;
  account_slug: string;
  account_picture_url: string | null;
  active_rate_cards_count: number;
  created_at: string;
}

interface Invitation {
  id: string;
  customer_email: string;
  customer_name: string;
  status: string;
  created_at: string;
  expires_at: string;
}

interface Statistics {
  total: number;
  active: number;
  pending: number;
  inactive: number;
}

interface CustomersListClientProps {
  accountSlug: string;
  accountId: string;
  customers: Customer[];
  invitations: Invitation[];
  receivedInvitations: ReceivedVendorInvitation[];
  statistics: Statistics;
}

export function CustomersListClient({
  accountSlug,
  accountId,
  customers,
  invitations,
  receivedInvitations,
  statistics,
}: CustomersListClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isInviteDialogOpen, setIsInviteDialogOpen] = useState(false);
  const [selectedTab, setSelectedTab] = useState('customers');

  const handleResendInvitation = (invitationId: string) => {
    startTransition(async () => {
      const { toast } = await import('@kit/ui/sonner');
      
      try {
        const result = await resendCustomerInvitationAction({ invitationId });
        
        if ('error' in result) {
          toast.error(result.error);
          return;
        }
        
        toast.success('Invitation resent successfully');
        router.refresh();
      } catch (error) {
        toast.error('Failed to resend invitation');
      }
    });
  };

  const handleCancelInvitation = (invitationId: string) => {
    startTransition(async () => {
      const { toast } = await import('@kit/ui/sonner');
      
      try {
        const result = await cancelCustomerInvitationAction({ invitationId });
        
        if ('error' in result) {
          toast.error(result.error);
          return;
        }
        
        toast.success('Invitation cancelled');
        router.refresh();
      } catch (error) {
        toast.error('Failed to cancel invitation');
      }
    });
  };

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'default' | 'success' | 'warning' | 'destructive'> = {
      active: 'success',
      pending: 'warning',
      inactive: 'destructive',
      suspended: 'destructive',
    };

    return (
      <Badge variant={variants[status] || 'default'}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    );
  };

  return (
    <div className="space-y-6">
      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="teams:customers.totalCustomers" />
            </CardTitle>
            <Building2 className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics.total}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="teams:customers.activeCustomers" />
            </CardTitle>
            <UserCheck className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics.active}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="teams:customers.pendingInvitations" />
            </CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics.pending}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              <Trans i18nKey="teams:customers.inactiveCustomers" />
            </CardTitle>
            <UserX className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics.inactive}</div>
          </CardContent>
        </Card>
      </div>

      {/* Actions */}
      <div className="flex justify-between items-center">
        <h2 className="text-xl font-semibold">
          <Trans i18nKey="teams:customers.customersList" />
        </h2>
        <Button onClick={() => setIsInviteDialogOpen(true)}>
          <Users className="h-4 w-4 mr-2" />
          <Trans i18nKey="teams:customers.inviteCustomer" />
        </Button>
      </div>

      {/* Tabs */}
      <Tabs value={selectedTab} onValueChange={setSelectedTab}>
        <TabsList>
          <TabsTrigger value="customers">All Customers</TabsTrigger>
          <TabsTrigger value="invitations">
            Pending Invitations
            {invitations.length > 0 && (
              <Badge variant="secondary" className="ml-2">
                {invitations.length}
              </Badge>
            )}
          </TabsTrigger>
          <TabsTrigger value="received">
            Received
            {receivedInvitations.length > 0 && (
              <Badge variant="secondary" className="ml-2">
                {receivedInvitations.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="customers" className="mt-6">
          {/* Customers Table */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                <Trans i18nKey="teams:customers.activeCustomersTitle" />
              </CardTitle>
            </CardHeader>
            <CardContent>
              <If condition={customers.length === 0} fallback={
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead><Trans i18nKey="teams:customers.customerCode" /></TableHead>
                      <TableHead><Trans i18nKey="teams:customers.customerName" /></TableHead>
                      <TableHead><Trans i18nKey="teams:customers.primaryContact" /></TableHead>
                      <TableHead><Trans i18nKey="teams:customers.rateCards" /></TableHead>
                      <TableHead><Trans i18nKey="teams:customers.status" /></TableHead>
                      <TableHead className="text-right"><Trans i18nKey="teams:customers.actions" /></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {customers.map((customer) => (
                      <TableRow key={customer.id}>
                        <TableCell className="font-medium">{customer.customer_code}</TableCell>
                        <TableCell>
                          <div className="flex items-center gap-2">
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="font-medium">{customer.customer_name}</span>
                                <If condition={customer.source_type === 'vendor_relationship'}>
                                  <Badge variant="secondary" className="text-xs">
                                    Vendor
                                  </Badge>
                                </If>
                              </div>
                              <div className="text-sm text-muted-foreground">{customer.account_name}</div>
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <If condition={customer.primary_contact_email}>
                            <div className="text-sm">
                              <div>{customer.primary_contact_name}</div>
                              <div className="text-muted-foreground">{customer.primary_contact_email}</div>
                            </div>
                          </If>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline">
                            {customer.active_rate_cards_count} active
                          </Badge>
                        </TableCell>
                        <TableCell>{getStatusBadge(customer.customer_status)}</TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon">
                                <MoreVertical className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem asChild>
                                <Link href={`/home/${accountSlug}/customers/${(customer as any).relationship_id || customer.id}`}>
                                  <Eye className="h-4 w-4 mr-2" />
                                  <Trans i18nKey="teams:customers.viewDetails" />
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem asChild>
                                <Link href={`/home/${accountSlug}/rate-cards?customer=${customer.id}`}>
                                  <Trans i18nKey="teams:customers.manageRateCards" />
                                </Link>
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              }>
                <div className="text-center py-8 text-muted-foreground">
                  <Trans i18nKey="teams:customers.noCustomersFound" />
                </div>
              </If>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="invitations" className="mt-6">
          {/* Pending Invitations */}
          <If condition={invitations.length > 0} fallback={
            <Card>
              <CardContent className="pt-6">
                <div className="text-center py-8 text-muted-foreground">
                  <Mail className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p>No pending invitations</p>
                  <p className="text-sm">All customer invitations have been accepted or expired</p>
                </div>
              </CardContent>
            </Card>
          }>
            <Card>
              <CardHeader>
                <CardTitle className="text-lg">
                  <Trans i18nKey="teams:customers.pendingInvitationsTitle" />
                </CardTitle>
              </CardHeader>
              <CardContent>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead><Trans i18nKey="teams:customers.customerName" /></TableHead>
                      <TableHead><Trans i18nKey="teams:customers.email" /></TableHead>
                      <TableHead><Trans i18nKey="teams:customers.sentDate" /></TableHead>
                      <TableHead><Trans i18nKey="teams:customers.expiresIn" /></TableHead>
                      <TableHead className="text-right"><Trans i18nKey="teams:customers.actions" /></TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {invitations.map((invitation) => {
                      const daysUntilExpiry = Math.ceil(
                        (new Date(invitation.expires_at).getTime() - Date.now()) / (1000 * 60 * 60 * 24)
                      );

                      return (
                        <TableRow key={invitation.id}>
                          <TableCell className="font-medium">{invitation.customer_name}</TableCell>
                          <TableCell>{invitation.customer_email}</TableCell>
                          <TableCell>{new Date(invitation.created_at).toLocaleDateString()}</TableCell>
                          <TableCell>
                            {/* The link lasts 7 days (#429), so only the last day is flagged, and a passed date says Expired. */}
                            <Badge
                              variant={daysUntilExpiry <= 1 ? 'destructive' : 'default'}
                              data-test="customer-invitation-expires-in"
                            >
                              {daysUntilExpiry <= 0 ? (
                                <Trans i18nKey="teams:expired" />
                              ) : (
                                <Trans
                                  i18nKey="teams:customers.expiresInDays"
                                  values={{ count: daysUntilExpiry }}
                                />
                              )}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button variant="ghost" size="icon">
                                  <MoreVertical className="h-4 w-4" />
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() => handleResendInvitation(invitation.id)}
                                  disabled={isPending}
                                >
                                  <Send className="h-4 w-4 mr-2" />
                                  <Trans i18nKey="teams:customers.resendInvitation" />
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  className="text-destructive"
                                  onClick={() => handleCancelInvitation(invitation.id)}
                                  disabled={isPending}
                                >
                                  <X className="h-4 w-4 mr-2" />
                                  <Trans i18nKey="teams:customers.cancelInvitation" />
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </CardContent>
            </Card>
          </If>
        </TabsContent>

        <TabsContent value="received" className="mt-6">
          <ReceivedVendorInvitationsTab
            invitations={receivedInvitations}
            accountId={accountId}
            accountSlug={accountSlug}
          />
        </TabsContent>
      </Tabs>

      {/* Invite Customer Dialog */}
      <InviteCustomerDialog
        open={isInviteDialogOpen}
        onOpenChange={setIsInviteDialogOpen}
        accountSlug={accountSlug}
      />
    </div>
  );
}