'use client';

import { useState } from 'react';
import Link from 'next/link';
import { 
  Bell,
  CheckCircle,
  Clock,
  FileText,
  Users,
  AlertCircle,
  ChevronRight,
  ExternalLink,
  Activity,
  Briefcase,
  CheckSquare,
  XCircle,
  Timer
} from 'lucide-react';
import { formatDistanceToNow } from 'date-fns';
import { formatDate, formatDateTime } from '~/lib/utils/date-format';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { ScrollArea } from '@kit/ui/scroll-area';
import { Avatar, AvatarFallback, AvatarImage } from '@kit/ui/avatar';
import { toast } from '@kit/ui/sonner';
import { cn } from '@kit/ui/utils';
import { Separator } from '@kit/ui/separator';
import featureFlagsConfig from '~/config/feature-flags.config';

interface DashboardData {
  user: {
    id: string;
    email: string;
    name: string;
  };
  isVendor: boolean;
  hasLSPAccount: boolean;
  lspAccount: {
    id: string;
    name: string;
    slug: string;
  } | null;
  pendingApprovals: {
    id: string;
    approval_type: string;
    requested_at: string;
    account?: {
      slug: string;
      name: string;
      picture_url?: string;
    };
    invoice?: {
      id: string;
      invoice_number: string;
      total_amount: number;
      currency?: {
        code: string;
      };
      carrier?: {
        carrier_name: string;
      };
      due_date?: string;
    };
    message?: string;
  }[];
  notifications: {
    id: string;
    body: string;
    title?: string;
    description?: string;
    type?: string;
    created_at: string;
    link_url?: string;
  }[];
  teams: {
    account_id: string;
    slug: string;
    name: string;
    picture_url?: string;
    account_role: string;
    pendingApprovalCount: number;
  }[];
  recentActivity: {
    id: string;
    action: string;
    timestamp: string;
    invoice?: {
      invoice_number: string;
      account?: {
        name: string;
      };
    };
  }[];
  stats: {
    total_invoices_processed: number;
    total_approvals_given: number;
    total_teams: number;
    average_response_time_hours: number;
  };
}

export function UserDashboardClient({ data }: { data: DashboardData }) {
  const [activeTab, setActiveTab] = useState('overview');
  
  const formatCurrency = (amount: number, currency = 'USD') => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
    }).format(amount);
  };
  
  const getApprovalTypeIcon = (type: string) => {
    switch (type) {
      case 'invoice_approval':
        return <FileText className="h-4 w-4" />;
      case 'discrepancy_resolution':
        return <AlertCircle className="h-4 w-4" />;
      case 'status_change':
        return <Activity className="h-4 w-4" />;
      default:
        return <CheckSquare className="h-4 w-4" />;
    }
  };
  
  const getApprovalTypeLabel = (type: string) => {
    switch (type) {
      case 'invoice_approval':
        return 'Invoice Approval';
      case 'discrepancy_resolution':
        return 'Discrepancy Resolution';
      case 'status_change':
        return 'Status Change';
      default:
        return type;
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/20 dark:to-indigo-950/20 rounded-lg p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-gray-900 dark:text-gray-100">
              Welcome back, {data.user.name}!
            </h2>
            <p className="text-gray-600 dark:text-gray-400 mt-1">
              Here&apos;s what&apos;s happening across your teams today
            </p>
          </div>
          <div className="text-right">
            <p className="text-sm text-gray-500 dark:text-gray-400">
              {formatDate(new Date())}
            </p>
          </div>
        </div>
      </div>
      
      {/* LSP Account Creation Card — gated behind feature flag.
          Disabled in prod because uploading rate cards while the LSP is in
          pending_approval silently drops them (vendor_relationship still
          points to personal account; upload code falls into the 'lsp-upload'
          sentinel path with vendor_relationship_id=NULL, hidden from vendor
          list view). LSP accounts are created by superadmin only until that
          flow is fixed. Re-enable via NEXT_PUBLIC_ENABLE_SELF_LSP_CREATION. */}
      {featureFlagsConfig.enableSelfLspCreation && data.isVendor && !data.hasLSPAccount && (
        <Card className="border-2 border-blue-200 dark:border-blue-800 bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/30 dark:to-indigo-950/30">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div className="flex-1">
                <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  Become a Logistics Service Provider
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400 mb-4">
                  As a vendor, you can create an LSP account to expand your services and manage freight operations directly.
                </p>
                <ul className="text-sm text-gray-600 dark:text-gray-400 space-y-1 mb-4">
                  <li>• Manage shipments and freight operations</li>
                  <li>• Transfer existing rate cards from vendor account</li>
                  <li>• Access advanced freight management tools</li>
                </ul>
              </div>
              <div className="ml-6">
                <Button asChild variant="default" size="lg">
                  <Link href="/teams/new-lsp">
                    <Briefcase className="mr-2 h-5 w-5" />
                    Create LSP Account
                  </Link>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      )}
      
      {/* Show existing LSP account if user has one */}
      {data.hasLSPAccount && data.lspAccount && (
        <Card className="border-2 border-green-200 dark:border-green-800 bg-gradient-to-r from-green-50 to-emerald-50 dark:from-green-950/30 dark:to-emerald-950/30">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-semibold text-gray-900 dark:text-gray-100 mb-2">
                  Your LSP Account
                </h3>
                <p className="text-sm text-gray-600 dark:text-gray-400">
                  {data.lspAccount.name}
                </p>
              </div>
              <Button asChild variant="default">
                <Link href={`/home/${data.lspAccount.slug}`}>
                  <ExternalLink className="mr-2 h-4 w-4" />
                  Go to LSP Dashboard
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
      
      {/* Quick Stats */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-0 shadow-sm bg-gradient-to-br from-blue-50 to-blue-100/50 dark:from-blue-950/30 dark:to-blue-900/20">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-blue-600 dark:text-blue-400">
                  Pending Approvals
                </p>
                <p className="text-3xl font-bold text-blue-900 dark:text-blue-100">
                  {data.pendingApprovals.length}
                </p>
              </div>
              <div className="p-3 bg-blue-200 dark:bg-blue-800 rounded-lg">
                <Clock className="h-6 w-6 text-blue-700 dark:text-blue-300" />
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card className="border-0 shadow-sm bg-gradient-to-br from-green-50 to-green-100/50 dark:from-green-950/30 dark:to-green-900/20">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-green-600 dark:text-green-400">
                  Total Approvals
                </p>
                <p className="text-3xl font-bold text-green-900 dark:text-green-100">
                  {data.stats.total_approvals_given}
                </p>
              </div>
              <div className="p-3 bg-green-200 dark:bg-green-800 rounded-lg">
                <CheckCircle className="h-6 w-6 text-green-700 dark:text-green-300" />
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card className="border-0 shadow-sm bg-gradient-to-br from-purple-50 to-purple-100/50 dark:from-purple-950/30 dark:to-purple-900/20">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-purple-600 dark:text-purple-400">
                  Active Teams
                </p>
                <p className="text-3xl font-bold text-purple-900 dark:text-purple-100">
                  {data.stats.total_teams}
                </p>
              </div>
              <div className="p-3 bg-purple-200 dark:bg-purple-800 rounded-lg">
                <Users className="h-6 w-6 text-purple-700 dark:text-purple-300" />
              </div>
            </div>
          </CardContent>
        </Card>
        
        <Card className="border-0 shadow-sm bg-gradient-to-br from-amber-50 to-amber-100/50 dark:from-amber-950/30 dark:to-amber-900/20">
          <CardContent className="p-6">
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm font-medium text-amber-600 dark:text-amber-400">
                  Avg Response Time
                </p>
                <p className="text-3xl font-bold text-amber-900 dark:text-amber-100">
                  {data.stats.average_response_time_hours.toFixed(1)}h
                </p>
              </div>
              <div className="p-3 bg-amber-200 dark:bg-amber-800 rounded-lg">
                <Timer className="h-6 w-6 text-amber-700 dark:text-amber-300" />
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
      
      {/* Main Content Tabs */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full grid-cols-4 lg:w-[400px]">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="approvals">Approvals</TabsTrigger>
          <TabsTrigger value="teams">Teams</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>
        
        <TabsContent value="overview" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Pending Approvals */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">Pending Approvals</CardTitle>
                  <Badge variant="secondary">{data.pendingApprovals.length}</Badge>
                </div>
                <CardDescription>
                  Invoices waiting for your approval
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[300px] pr-4">
                  {data.pendingApprovals.length === 0 ? (
                    <div className="text-center py-8">
                      <CheckCircle className="h-12 w-12 text-gray-300 dark:text-gray-700 mx-auto mb-3" />
                      <p className="text-sm text-muted-foreground">
                        No pending approvals
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {data.pendingApprovals.slice(0, 5).map((approval) => (
                        <Link
                          key={approval.id}
                          href={`/home/${approval.account?.slug}/invoices/${approval.invoice?.id}?approval=${approval.id}`}
                          className="block"
                        >
                          <div className="p-3 rounded-lg border hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors">
                            <div className="flex items-start justify-between mb-2">
                              <div className="flex items-center gap-2">
                                {getApprovalTypeIcon(approval.approval_type)}
                                <span className="font-medium text-sm">
                                  {approval.invoice?.invoice_number}
                                </span>
                              </div>
                              <Badge variant="outline" className="text-xs">
                                {getApprovalTypeLabel(approval.approval_type)}
                              </Badge>
                            </div>
                            <div className="space-y-1">
                              <p className="text-sm text-muted-foreground">
                                {approval.account?.name}
                              </p>
                              <div className="flex items-center justify-between">
                                <p className="text-sm font-medium">
                                  {formatCurrency(approval.invoice?.total_amount || 0, approval.invoice?.currency?.code)}
                                </p>
                                <p className="text-xs text-muted-foreground">
                                  {formatDistanceToNow(new Date(approval.requested_at), { addSuffix: true })}
                                </p>
                              </div>
                            </div>
                          </div>
                        </Link>
                      ))}
                    </div>
                  )}
                </ScrollArea>
                {data.pendingApprovals.length > 5 && (
                  <div className="pt-4 border-t">
                    <Button
                      variant="ghost"
                      className="w-full"
                      onClick={() => setActiveTab('approvals')}
                    >
                      View all {data.pendingApprovals.length} approvals
                      <ChevronRight className="h-4 w-4 ml-1" />
                    </Button>
                  </div>
                )}
              </CardContent>
            </Card>
            
            {/* Recent Notifications */}
            <Card>
              <CardHeader>
                <div className="flex items-center justify-between">
                  <CardTitle className="text-lg">Recent Notifications</CardTitle>
                  <Bell className="h-5 w-5 text-muted-foreground" />
                </div>
                <CardDescription>
                  Your latest updates and alerts
                </CardDescription>
              </CardHeader>
              <CardContent>
                <ScrollArea className="h-[300px] pr-4">
                  {data.notifications.length === 0 ? (
                    <div className="text-center py-8">
                      <Bell className="h-12 w-12 text-gray-300 dark:text-gray-700 mx-auto mb-3" />
                      <p className="text-sm text-muted-foreground">
                        No new notifications
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {data.notifications.map((notification) => {
                        // Parse notification link from body or metadata
                        const getNotificationLink = () => {
                          // Check if notification has a link in metadata
                          if (notification.link_url) {
                            return notification.link_url;
                          }
                          // Parse invoice link from notification body
                          const invoiceMatch = notification.body.match(/Invoice #?(\w+)/i);
                          if (invoiceMatch && notification.link_url) {
                            return notification.link_url;
                          }
                          return null;
                        };
                        
                        const link = getNotificationLink();
                        
                        if (link) {
                          return (
                            <Link
                              key={notification.id}
                              className="block"
                              href={link}
                            >
                            <div className="p-3 rounded-lg border hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer">
                              <div className="flex items-start gap-3">
                                <div className={cn(
                                  "p-2 rounded-full",
                                  notification.type === 'error' 
                                    ? "bg-red-100 dark:bg-red-900/30" 
                                    : notification.type === 'warning'
                                    ? "bg-amber-100 dark:bg-amber-900/30"
                                    : "bg-blue-100 dark:bg-blue-900/30"
                                )}>
                                  <Bell className={cn(
                                    "h-4 w-4",
                                    notification.type === 'error' 
                                      ? "text-red-600 dark:text-red-400" 
                                      : notification.type === 'warning'
                                      ? "text-amber-600 dark:text-amber-400"
                                      : "text-blue-600 dark:text-blue-400"
                                  )} />
                                </div>
                                <div className="flex-1">
                                  <p className="font-medium text-sm">{notification.title || notification.body}</p>
                                  {notification.description && (
                                    <p className="text-sm text-muted-foreground mt-1">{notification.description}</p>
                                  )}
                                  <p className="text-xs text-muted-foreground mt-1">
                                    {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                                  </p>
                                </div>
                              </div>
                            </div>
                            </Link>
                          );
                        }
                        
                        return (
                          <div
                            key={notification.id}
                            className="block"
                          >
                            <div className="p-3 rounded-lg border hover:bg-gray-50 dark:hover:bg-gray-800/50 transition-colors cursor-pointer">
                              <div className="flex items-start gap-3">
                                <div className={cn(
                                  "p-2 rounded-full",
                                  notification.type === 'error' 
                                    ? "bg-red-100 dark:bg-red-900/30" 
                                    : notification.type === 'warning'
                                    ? "bg-amber-100 dark:bg-amber-900/30"
                                    : "bg-blue-100 dark:bg-blue-900/30"
                                )}>
                                  <Bell className={cn(
                                    "h-4 w-4",
                                    notification.type === 'error' 
                                      ? "text-red-600 dark:text-red-400" 
                                      : notification.type === 'warning'
                                      ? "text-amber-600 dark:text-amber-400"
                                      : "text-blue-600 dark:text-blue-400"
                                  )} />
                                </div>
                                <div className="flex-1">
                                  <p className="font-medium text-sm">{notification.title || notification.body}</p>
                                  {notification.description && (
                                    <p className="text-sm text-muted-foreground mt-1">{notification.description}</p>
                                  )}
                                  <p className="text-xs text-muted-foreground mt-1">
                                    {formatDistanceToNow(new Date(notification.created_at), { addSuffix: true })}
                                  </p>
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </ScrollArea>
              </CardContent>
            </Card>
          </div>
          
          {/* Teams Overview */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Your Teams</CardTitle>
              <CardDescription>
                Quick access to your team workspaces
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {data.teams.map((team) => (
                  <Link
                    key={team.account_id}
                    href={`/home/${team.slug}`}
                    className="block"
                  >
                    <Card className="hover:shadow-md transition-shadow cursor-pointer">
                      <CardContent className="p-4">
                        <div className="flex items-center gap-3">
                          <Avatar className="h-10 w-10">
                            <AvatarImage src={team.picture_url} alt={team.name} />
                            <AvatarFallback>
                              {team.name.slice(0, 2).toUpperCase()}
                            </AvatarFallback>
                          </Avatar>
                          <div className="flex-1">
                            <h3 className="font-medium">{team.name}</h3>
                            <div className="flex items-center gap-2 mt-1">
                              <Badge variant="outline" className="text-xs">
                                {team.account_role}
                              </Badge>
                              {team.pendingApprovalCount > 0 && (
                                <Badge variant="secondary" className="text-xs">
                                  {team.pendingApprovalCount} pending
                                </Badge>
                              )}
                            </div>
                          </div>
                          <ChevronRight className="h-4 w-4 text-muted-foreground" />
                        </div>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>
            </CardContent>
          </Card>
        </TabsContent>
        
        <TabsContent value="approvals" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>All Pending Approvals</CardTitle>
              <CardDescription>
                Review and respond to approval requests across all teams
              </CardDescription>
            </CardHeader>
            <CardContent>
              {data.pendingApprovals.length === 0 ? (
                <div className="text-center py-12">
                  <CheckCircle className="h-16 w-16 text-gray-300 dark:text-gray-700 mx-auto mb-4" />
                  <h3 className="text-lg font-medium mb-2">All caught up!</h3>
                  <p className="text-sm text-muted-foreground">
                    You have no pending approval requests
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {data.pendingApprovals.map((approval) => (
                    <Card key={approval.id} className="overflow-hidden">
                      <CardContent className="p-0">
                        <div className="p-4">
                          <div className="flex items-start justify-between mb-3">
                            <div className="flex items-center gap-3">
                              <Avatar className="h-8 w-8">
                                <AvatarImage src={approval.account?.picture_url} />
                                <AvatarFallback>
                                  {approval.account?.name.slice(0, 2).toUpperCase()}
                                </AvatarFallback>
                              </Avatar>
                              <div>
                                <p className="font-medium">{approval.account?.name}</p>
                                <p className="text-sm text-muted-foreground">
                                  Invoice {approval.invoice?.invoice_number}
                                </p>
                              </div>
                            </div>
                            <Badge>{getApprovalTypeLabel(approval.approval_type)}</Badge>
                          </div>
                          
                          <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-4">
                            <div>
                              <p className="text-xs text-muted-foreground">Amount</p>
                              <p className="font-medium">
                                {formatCurrency(approval.invoice?.total_amount || 0, approval.invoice?.currency?.code)}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">Carrier</p>
                              <p className="font-medium">
                                {approval.invoice?.carrier?.carrier_name || 'N/A'}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">Due Date</p>
                              <p className="font-medium">
                                {approval.invoice?.due_date ? formatDate(approval.invoice.due_date) : 'N/A'}
                              </p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">Requested</p>
                              <p className="font-medium">
                                {formatDistanceToNow(new Date(approval.requested_at), { addSuffix: true })}
                              </p>
                            </div>
                          </div>
                          
                          {approval.message && (
                            <div className="p-3 bg-gray-50 dark:bg-gray-800/50 rounded-lg mb-4">
                              <p className="text-sm italic">&quot;{approval.message}&quot;</p>
                            </div>
                          )}
                          
                          <div className="flex gap-2">
                            <Button
                              asChild
                              className="flex-1"
                            >
                              <Link href={`/home/${approval.account?.slug}/invoices/${approval.invoice?.id}?approval=${approval.id}`}>
                                Review & Respond
                                <ExternalLink className="h-4 w-4 ml-2" />
                              </Link>
                            </Button>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
        
        <TabsContent value="teams" className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.teams.map((team) => (
              <Card key={team.account_id} className="overflow-hidden">
                <CardHeader className="pb-3">
                  <div className="flex items-center gap-3">
                    <Avatar className="h-12 w-12">
                      <AvatarImage src={team.picture_url} alt={team.name} />
                      <AvatarFallback>
                        {team.name.slice(0, 2).toUpperCase()}
                      </AvatarFallback>
                    </Avatar>
                    <div className="flex-1">
                      <CardTitle className="text-lg">{team.name}</CardTitle>
                      <Badge variant="outline" className="mt-1">
                        {team.account_role}
                      </Badge>
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="pb-3">
                  {team.pendingApprovalCount > 0 && (
                    <div className="flex items-center gap-2 p-3 bg-amber-50 dark:bg-amber-950/30 rounded-lg mb-3">
                      <Clock className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                      <span className="text-sm font-medium text-amber-900 dark:text-amber-100">
                        {team.pendingApprovalCount} pending approval{team.pendingApprovalCount > 1 ? 's' : ''}
                      </span>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Button asChild variant="outline" className="flex-1">
                      <Link href={`/home/${team.slug}`}>
                        <Briefcase className="h-4 w-4 mr-2" />
                        Workspace
                      </Link>
                    </Button>
                    <Button asChild variant="outline" className="flex-1">
                      <Link href={`/home/${team.slug}/invoices`}>
                        <FileText className="h-4 w-4 mr-2" />
                        Invoices
                      </Link>
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </TabsContent>
        
        <TabsContent value="activity" className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>
                Your actions across all team workspaces
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ScrollArea className="h-[600px] pr-4">
                {data.recentActivity.length === 0 ? (
                  <div className="text-center py-12">
                    <Activity className="h-16 w-16 text-gray-300 dark:text-gray-700 mx-auto mb-4" />
                    <h3 className="text-lg font-medium mb-2">No recent activity</h3>
                    <p className="text-sm text-muted-foreground">
                      Your activity will appear here
                    </p>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {data.recentActivity.map((activity) => (
                      <div key={activity.id} className="flex items-start gap-3 pb-4 border-b last:border-0">
                        <div className={cn(
                          "p-2 rounded-full",
                          activity.action.includes('Approval') 
                            ? "bg-green-100 dark:bg-green-900/30"
                            : activity.action.includes('Update')
                            ? "bg-blue-100 dark:bg-blue-900/30"
                            : "bg-gray-100 dark:bg-gray-800"
                        )}>
                          {activity.action.includes('Approval') ? (
                            <CheckCircle className="h-4 w-4 text-green-600 dark:text-green-400" />
                          ) : activity.action.includes('Update') ? (
                            <Activity className="h-4 w-4 text-blue-600 dark:text-blue-400" />
                          ) : (
                            <FileText className="h-4 w-4 text-gray-600 dark:text-gray-400" />
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium">{activity.action}</p>
                          <p className="text-sm text-muted-foreground">
                            Invoice {activity.invoice?.invoice_number} • {activity.invoice?.account?.name}
                          </p>
                          <p className="text-xs text-muted-foreground mt-1">
                            {formatDistanceToNow(new Date(activity.timestamp), { addSuffix: true })}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </ScrollArea>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}