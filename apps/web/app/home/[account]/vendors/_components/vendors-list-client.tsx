'use client';

import React, { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Search,
  Filter,
  MoreVertical,
  Building2,
  Mail,
  Phone,
  Calendar,
  Star,
  TrendingUp,
  AlertCircle,
  CheckCircle,
  Clock,
  ChevronDown,
  ChevronRight,
  Users,
} from 'lucide-react';

import type { VendorMember } from './vendors-list';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Input } from '@kit/ui/input';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuSeparator,
  DropdownMenuTrigger 
} from '@kit/ui/dropdown-menu';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { EmptyState } from '@kit/ui/empty-state';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { toast } from '@kit/ui/sonner';

import { InviteVendorDialog } from './invite-vendor-dialog';
import { ReceivedCustomerInvitationsTab } from '../../customers/_components/received-customer-invitations-tab';
import { formatDate, formatRelativeTime } from '~/lib/utils/date-format';
import { resendInvitationAction, cancelInvitationAction } from '../_lib/server/vendor-actions';
import type { ReceivedCustomerInvitation } from '../../customers/_lib/server/received-customer-invitation-actions';

interface Vendor {
  id: string;
  vendor_account_id: string;
  vendor_name: string;
  vendor_code: string | null;
  vendor_status: 'active' | 'inactive' | 'pending' | 'suspended';
  vendor_category: string | null;
  vendor_tier: string | null;
  primary_contact_name: string | null;
  primary_contact_email: string | null;
  primary_contact_phone: string | null;
  performance_score: number | null;
  on_time_delivery_rate: number | null;
  billing_accuracy_rate: number | null;
  created_at: string;
  connection_type?: 'vendor' | 'customer';
  members: VendorMember[];
  vendor_account: {
    id: string;
    name: string;
    picture_url: string | null;
    email: string | null;
  };
}

interface Invitation {
  id: string;
  vendor_email: string;
  vendor_name: string | null;
  status: string;
  created_at: string;
  expires_at: string;
}

interface VendorsListClientProps {
  vendors: Vendor[];
  invitations: Invitation[];
  receivedInvitations: ReceivedCustomerInvitation[];
  accountSlug: string;
  accountId: string;
}

// Helper function to get status badge
function getStatusBadge(status: string) {
  const statusConfig = {
    active: { label: 'Active', variant: 'success' as const, icon: CheckCircle },
    inactive: { label: 'Inactive', variant: 'secondary' as const, icon: AlertCircle },
    pending: { label: 'Pending', variant: 'outline' as const, icon: Clock },
    suspended: { label: 'Suspended', variant: 'destructive' as const, icon: AlertCircle }
  };

  const config = statusConfig[status as keyof typeof statusConfig] || statusConfig.pending;
  const Icon = config.icon;

  return (
    <Badge variant={config.variant} className="gap-1">
      <Icon className="h-3 w-3" />
      {config.label}
    </Badge>
  );
}

export function VendorsListClient({
  vendors,
  invitations,
  receivedInvitations,
  accountSlug,
  accountId
}: VendorsListClientProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showInviteDialog, setShowInviteDialog] = useState(false);
  const [selectedTab, setSelectedTab] = useState('all');
  const [isPending, startTransition] = useTransition();
  const router = useRouter();

  // Filter vendors based on search and tab
  const filteredVendors = vendors.filter(vendor => {
    const matchesSearch = 
      vendor.vendor_name.toLowerCase().includes(searchQuery.toLowerCase()) ||
      vendor.vendor_code?.toLowerCase().includes(searchQuery.toLowerCase()) ||
      vendor.vendor_account.email?.toLowerCase().includes(searchQuery.toLowerCase());

    const matchesTab = 
      selectedTab === 'all' ||
      (selectedTab === 'active' && vendor.vendor_status === 'active') ||
      (selectedTab === 'inactive' && vendor.vendor_status === 'inactive');

    return matchesSearch && matchesTab;
  });

  const getStatusBadge = (status: string) => {
    switch (status) {
      case 'active':
        return <Badge variant="default" className="bg-green-600"><CheckCircle className="w-3 h-3 mr-1" />Active</Badge>;
      case 'inactive':
        return <Badge variant="secondary"><AlertCircle className="w-3 h-3 mr-1" />Inactive</Badge>;
      case 'pending':
        return <Badge variant="outline"><Clock className="w-3 h-3 mr-1" />Pending</Badge>;
      case 'suspended':
        return <Badge variant="destructive">Suspended</Badge>;
      default:
        return <Badge>{status}</Badge>;
    }
  };

  const getPerformanceColor = (score: number | null) => {
    if (!score) return 'text-muted-foreground';
    if (score >= 4.5) return 'text-green-600';
    if (score >= 3.5) return 'text-yellow-600';
    return 'text-red-600';
  };

  const handleResendInvitation = (invitationId: string) => {
    startTransition(async () => {
      try {
        const result = await resendInvitationAction({
          invitation_id: invitationId,
          shipper_account_id: accountId,
        });

        if (result.success) {
          toast.success('Invitation resent successfully', {
            description: 'The vendor will receive a new invitation email.',
          });
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to resend invitation');
        }
      } catch (error) {
        toast.error('An unexpected error occurred');
      }
    });
  };

  const handleCancelInvitation = (invitationId: string) => {
    startTransition(async () => {
      try {
        const result = await cancelInvitationAction({
          invitation_id: invitationId,
          shipper_account_id: accountId,
        });

        if (result.success) {
          toast.success('Invitation cancelled successfully');
          router.refresh();
        } else {
          toast.error(result.error || 'Failed to cancel invitation');
        }
      } catch (error) {
        toast.error('An unexpected error occurred');
      }
    });
  };

  return (
    <div className="space-y-6">
      {/* Connection Type Info */}
      {/* {vendors.some(v => v.connection_type === 'customer') && (
        <div className="bg-blue-50 dark:bg-blue-950/20 border border-blue-200 dark:border-blue-800 rounded-lg p-4">
          <div className="flex items-start gap-2">
            <AlertCircle className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5" />
            <div className="flex-1">
              <p className="text-sm font-medium text-blue-900 dark:text-blue-100">
                Multiple Connection Types
              </p>
              <p className="text-sm text-blue-700 dark:text-blue-300 mt-1">
                This page shows all your LSP connections, including:
              </p>
              <ul className="text-sm text-blue-700 dark:text-blue-300 mt-2 space-y-1">
                <li className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-blue-600 rounded-full"></span>
                  <strong>Vendor Relationships:</strong> LSPs you've added as vendors
                </li>
                <li className="flex items-center gap-2">
                  <span className="w-2 h-2 bg-blue-600 rounded-full"></span>
                  <strong>Customer Connections:</strong> LSPs that have added you as a customer
                </li>
              </ul>
            </div>
          </div>
        </div>
      )} */}

      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row gap-4 justify-between">
        <div className="flex-1 max-w-sm">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              placeholder="Search vendors..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="pl-10"
            />
          </div>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm">
            <Filter className="h-4 w-4 mr-2" />
            Filter
          </Button>
          <Button onClick={() => setShowInviteDialog(true)}>
            <Plus className="h-4 w-4 mr-2" />
            Invite Vendor
          </Button>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Total Vendors</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{vendors.length}</div>
            <p className="text-xs text-muted-foreground">
              {vendors.filter(v => v.vendor_status === 'active').length} active
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Avg Performance</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {vendors.length > 0 
                ? (vendors.reduce((acc, v) => acc + (v.performance_score || 0), 0) / vendors.length).toFixed(1)
                : '0.0'}
            </div>
            <p className="text-xs text-muted-foreground">Out of 5.0</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">On-Time Delivery</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {vendors.length > 0
                ? Math.round(vendors.reduce((acc, v) => acc + (v.on_time_delivery_rate || 0), 0) / vendors.length)
                : 0}%
            </div>
            <p className="text-xs text-muted-foreground">Average rate</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium">Pending Invites</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{invitations.length}</div>
            <p className="text-xs text-muted-foreground">Awaiting response</p>
          </CardContent>
        </Card>
      </div>

      {/* Tabs */}
      <Tabs value={selectedTab} onValueChange={setSelectedTab}>
        <TabsList>
          <TabsTrigger value="all">All Vendors</TabsTrigger>
          <TabsTrigger value="active">Active</TabsTrigger>
          <TabsTrigger value="inactive">Inactive</TabsTrigger>
          <TabsTrigger value="invitations">Invitations</TabsTrigger>
          <TabsTrigger value="received">
            Received
            {receivedInvitations.length > 0 && (
              <Badge variant="secondary" className="ml-2">
                {receivedInvitations.length}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="all" className="mt-6">
          <VendorsTable vendors={filteredVendors} accountSlug={accountSlug} />
        </TabsContent>

        <TabsContent value="active" className="mt-6">
          <VendorsTable vendors={filteredVendors} accountSlug={accountSlug} />
        </TabsContent>

        <TabsContent value="inactive" className="mt-6">
          <VendorsTable vendors={filteredVendors} accountSlug={accountSlug} />
        </TabsContent>

        <TabsContent value="invitations" className="mt-6">
          <InvitationsTable
            invitations={invitations}
            onResend={handleResendInvitation}
            onCancel={handleCancelInvitation}
            isPending={isPending}
          />
        </TabsContent>

        <TabsContent value="received" className="mt-6">
          <ReceivedCustomerInvitationsTab
            invitations={receivedInvitations}
            accountId={accountId}
            accountSlug={accountSlug}
          />
        </TabsContent>
      </Tabs>

      {/* Invite Vendor Dialog */}
      <InviteVendorDialog
        open={showInviteDialog}
        onOpenChange={setShowInviteDialog}
        accountId={accountId}
      />
    </div>
  );
}

function getPerformanceColor(score: number | null) {
  if (!score) return 'text-muted-foreground';
  if (score >= 4.5) return 'text-green-600';
  if (score >= 3.5) return 'text-yellow-600';
  return 'text-red-600';
}

function VendorsTable({ vendors, accountSlug }: { vendors: Vendor[]; accountSlug: string }) {
  const [expandedVendors, setExpandedVendors] = useState<Set<string>>(new Set());

  const toggleExpand = (vendorId: string) => {
    setExpandedVendors(prev => {
      const next = new Set(prev);
      if (next.has(vendorId)) {
        next.delete(vendorId);
      } else {
        next.add(vendorId);
      }
      return next;
    });
  };

  if (vendors.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          {React.createElement(EmptyState as any, {
            icon: <Building2 className="h-8 w-8" />,
            title: "No vendors found",
            description: "Invite vendors to start managing your supply chain",
          })}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Vendor</TableHead>
            <TableHead>Code</TableHead>
            <TableHead>Category</TableHead>
            <TableHead>Contact</TableHead>
            <TableHead>Performance</TableHead>
            <TableHead>Status</TableHead>
            <TableHead>Added</TableHead>
            <TableHead className="w-[50px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {vendors.map((vendor) => {
            const isExpanded = expandedVendors.has(vendor.id);
            const memberCount = vendor.members.length;

            return (
              <React.Fragment key={vendor.id}>
                <TableRow
                  className={memberCount > 0 ? 'cursor-pointer' : undefined}
                  onClick={memberCount > 0 ? () => toggleExpand(vendor.id) : undefined}
                  data-test={`vendor-row-${vendor.vendor_account_id}`}
                >
                  <TableCell>
                    <div className="flex items-center gap-3">
                      {memberCount > 0 ? (
                        isExpanded ? (
                          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground" />
                        ) : (
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                        )
                      ) : (
                        <span className="w-4 shrink-0" />
                      )}
                      {vendor.vendor_account?.picture_url ? (
                        <img
                          src={vendor.vendor_account.picture_url}
                          alt={vendor.vendor_name}
                          className="h-8 w-8 rounded-full"
                        />
                      ) : (
                        <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center">
                          <Building2 className="h-4 w-4" />
                        </div>
                      )}
                      <div>
                        <div className="flex items-center gap-2">
                          <p className="font-medium">{vendor.vendor_name}</p>
                          {memberCount > 0 && (
                            <Badge variant="secondary" className="text-xs gap-1">
                              <Users className="h-3 w-3" />
                              {memberCount} {memberCount === 1 ? 'user' : 'users'}
                            </Badge>
                          )}
                          {vendor.connection_type === 'customer' && (
                            <Badge variant="secondary" className="text-xs">
                              Customer Connection
                            </Badge>
                          )}
                        </div>
                        <p className="text-sm text-muted-foreground">{vendor.vendor_account?.email || '-'}</p>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell>
                    <span className="font-mono text-sm">{vendor.vendor_code || '-'}</span>
                  </TableCell>
                  <TableCell>
                    {vendor.vendor_category ? (
                      <Badge variant="outline">{vendor.vendor_category}</Badge>
                    ) : (
                      '-'
                    )}
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <p className="text-sm">{vendor.primary_contact_name || '-'}</p>
                      {vendor.primary_contact_email && (
                        <p className="text-xs text-muted-foreground">{vendor.primary_contact_email}</p>
                      )}
                    </div>
                  </TableCell>
                  <TableCell>
                    {vendor.performance_score ? (
                      <div className="flex items-center gap-2">
                        <Star className={`h-4 w-4 ${getPerformanceColor(vendor.performance_score)}`} />
                        <span className={`font-medium ${getPerformanceColor(vendor.performance_score)}`}>
                          {vendor.performance_score.toFixed(1)}
                        </span>
                      </div>
                    ) : (
                      <span className="text-muted-foreground">-</span>
                    )}
                  </TableCell>
                  <TableCell>{getStatusBadge(vendor.vendor_status)}</TableCell>
                  <TableCell>
                    <span className="text-sm text-muted-foreground">
                      {formatRelativeTime(vendor.created_at)}
                    </span>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          variant="ghost"
                          size="icon"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <MoreVertical className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem>View Details</DropdownMenuItem>
                        <DropdownMenuItem>Edit Vendor</DropdownMenuItem>
                        <DropdownMenuItem>View Rate Cards</DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive">
                          Deactivate Vendor
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>

                {/* Expandable member sub-rows */}
                {isExpanded && vendor.members.map((member) => (
                  <TableRow
                    key={`${vendor.id}-${member.user_id}`}
                    className="bg-muted/30"
                    data-test={`vendor-member-${member.user_id}`}
                  >
                    <TableCell colSpan={8}>
                      <div className="flex items-center gap-3 pl-12">
                        {member.picture_url ? (
                          <img
                            src={member.picture_url}
                            alt={member.display_name}
                            className="h-7 w-7 rounded-full"
                          />
                        ) : (
                          <div className="h-7 w-7 rounded-full bg-muted flex items-center justify-center text-xs font-medium">
                            {member.display_name
                              .split(' ')
                              .map(n => n[0])
                              .join('')
                              .toUpperCase()
                              .slice(0, 2)}
                          </div>
                        )}
                        <div className="flex items-center gap-4 flex-1 min-w-0">
                          <span className="text-sm font-medium">{member.display_name}</span>
                          <Badge variant="outline" className="text-xs capitalize">
                            {member.account_role}
                          </Badge>
                          {member.email && (
                            <span className="text-xs text-muted-foreground truncate">
                              {member.email}
                            </span>
                          )}
                        </div>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </React.Fragment>
            );
          })}
        </TableBody>
      </Table>
    </Card>
  );
}

function InvitationsTable({ 
  invitations, 
  onResend, 
  onCancel, 
  isPending 
}: { 
  invitations: Invitation[]; 
  onResend: (id: string) => void;
  onCancel: (id: string) => void;
  isPending: boolean;
}) {
  if (invitations.length === 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          {React.createElement(EmptyState as any, {
            icon: <Mail className="h-8 w-8" />,
            title: "No pending invitations",
            description: "All vendor invitations have been accepted or expired",
          })}
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Email</TableHead>
            <TableHead>Vendor Name</TableHead>
            <TableHead>Sent</TableHead>
            <TableHead>Expires</TableHead>
            <TableHead>Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invitations.map((invitation) => (
            <TableRow key={invitation.id}>
              <TableCell className="font-medium">{invitation.vendor_email}</TableCell>
              <TableCell>{invitation.vendor_name || '-'}</TableCell>
              <TableCell>{formatRelativeTime(invitation.created_at)}</TableCell>
              <TableCell>{formatDate(invitation.expires_at)}</TableCell>
              <TableCell>
                <div className="flex gap-2">
                  <Button 
                    size="sm" 
                    variant="outline"
                    onClick={() => onResend(invitation.id)}
                    disabled={isPending}
                  >
                    Resend
                  </Button>
                  <Button 
                    size="sm" 
                    variant="ghost" 
                    className="text-destructive"
                    onClick={() => onCancel(invitation.id)}
                    disabled={isPending}
                  >
                    Cancel
                  </Button>
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}