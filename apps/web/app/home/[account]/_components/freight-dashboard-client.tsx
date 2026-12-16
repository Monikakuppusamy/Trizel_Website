'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { 
  Upload, 
  FileText, 
  Clock, 
  AlertTriangle, 
  CheckCircle,
  DollarSign,
  Activity,
  Eye,
  FileCheck,
  Download,
  Settings,
  Zap,
  AlertCircle,
  ChevronRight,
  RefreshCw,
  XCircle
} from 'lucide-react';
import { formatDate, formatDateTime, formatRelativeTime } from '~/lib/utils/date-format';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { Separator } from '@kit/ui/separator';
import { ScrollArea } from '@kit/ui/scroll-area';
import { If } from '@kit/ui/if';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';

import type { QueryResult } from '~/lib/query-result';
import type { InvoiceActivityEntry } from '../_lib/server/dashboard-queries';

import { DashboardViewSwitcher, type DashboardViewType } from './dashboard-view-switcher';
import { DashboardWidgetGrid } from './dashboard-widget-grid';

interface DashboardData {
  summary: {
    total_invoices: number;
    pending_invoices: number;
    processed_invoices: number;
    disputed_invoices: number;
    approved_invoices: number;
    total_amount: number;
    discrepancy_count: number;
    discrepancy_amount: number;
  };
  recentActivity: QueryResult<InvoiceActivityEntry[]>;
  urgentInvoices: {
    id: string;
    invoice_number: string;
    due_date: string;
    total_amount: number;
    carrier?: {
      carrier_name: string;
    };
  }[];
  recentInvoices: {
    id: string;
    invoice_number: string;
    status: string;
    total_amount: number;
    due_date: string;
    discrepancy_count: number;
    carrier?: {
      carrier_name: string;
    };
  }[];
  accountId: string;
}

interface UserWidget {
  id: string;
  widget_id: string;
  position: number;
  size: 'small' | 'medium' | 'large' | 'full';
  is_visible: boolean;
  config: any;
  widget: {
    widget_code: string;
    widget_name: string;
    widget_description: string | null;
    widget_type: 'chart' | 'stat' | 'list' | 'calendar' | 'table' | 'map';
  };
}

interface FreightDashboardClientProps {
  data: DashboardData;
  accountSlug: string;
  initialView?: DashboardViewType;
  userWidgets?: UserWidget[];
}

export function FreightDashboardClient({ data, accountSlug, initialView = 'dilo', userWidgets = [] }: FreightDashboardClientProps) {
  const router = useRouter();
  const [_isPending, _startTransition] = useTransition();
  const [currentView, setCurrentView] = useState<DashboardViewType>(initialView);
  const [editMode, setEditMode] = useState(false);

  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
    }).format(amount);
  };

  const getDaysUntilDue = (dueDate: string) => {
    const due = new Date(dueDate);
    const now = new Date();
    const diffDays = Math.ceil((due.getTime() - now.getTime()) / 86400000);
    return diffDays;
  };

  const getActionIcon = (action: string) => {
    const actionLower = action.toLowerCase();
    if (actionLower.includes('received')) return <FileText className="h-4 w-4" />;
    if (actionLower.includes('approved')) return <CheckCircle className="h-4 w-4" />;
    if (actionLower.includes('discrepancy')) return <AlertTriangle className="h-4 w-4" />;
    if (actionLower.includes('comment')) return <FileCheck className="h-4 w-4" />;
    if (actionLower.includes('update')) return <RefreshCw className="h-4 w-4" />;
    return <Activity className="h-4 w-4" />;
  };

  const getActionColor = (action: string) => {
    const actionLower = action.toLowerCase();
    if (actionLower.includes('approved')) return 'text-green-600 dark:text-green-400';
    if (actionLower.includes('discrepancy')) return 'text-orange-600 dark:text-orange-400';
    if (actionLower.includes('disputed')) return 'text-red-600 dark:text-red-400';
    return 'text-blue-600 dark:text-blue-400';
  };

  return (
    <div className="space-y-6">
      {/* Dashboard Controls */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-lg font-semibold">Dashboard Overview</h2>
          <p className="text-sm text-muted-foreground">
            {currentView === 'dilo' && 'Daily operational metrics and tasks'}
            {currentView === 'wilo' && 'Weekly planning and trends'}
            {currentView === 'milo' && 'Monthly strategic insights'}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <DashboardViewSwitcher
            initialView={currentView}
            onViewChange={setCurrentView}
            variant="toggle"
          />
          {userWidgets.length > 0 && (
            <Button 
              variant={editMode ? "default" : "outline"} 
              size="sm"
              onClick={() => setEditMode(!editMode)}
            >
              <Settings className="h-4 w-4 mr-2" />
              {editMode ? 'Done' : 'Edit'}
            </Button>
          )}
          <Link href={`/home/${accountSlug}/settings/dashboard`}>
            <Button variant="outline" size="sm">
              <Settings className="h-4 w-4 mr-2" />
              Configure
            </Button>
          </Link>
        </div>
      </div>

      {/* Widget Grid or Legacy Dashboard */}
      {userWidgets.length > 0 ? (
        <DashboardWidgetGrid 
          widgets={userWidgets}
          dashboardData={data}
          accountSlug={accountSlug}
          editMode={editMode}
        />
      ) : (
        /* Legacy dashboard content */
        <>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="bg-gradient-to-br from-green-50 to-green-100 border-green-200 dark:from-green-950/30 dark:to-green-900/20 dark:border-green-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2 dark:text-slate-100">
              <DollarSign className="h-5 w-5 text-green-600 dark:text-green-400" />
              Total Savings
            </CardTitle>
            <CardDescription className="dark:text-slate-400">From discrepancy detection</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-700 dark:text-green-300">
              {formatCurrency(data.summary.discrepancy_amount)}
            </div>
            <p className="text-sm text-green-600 dark:text-green-400 mt-1">
              {data.summary.discrepancy_count} discrepancies found
            </p>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200 dark:from-blue-950/30 dark:to-blue-900/20 dark:border-blue-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2 dark:text-slate-100">
              <FileText className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              Processing Volume
            </CardTitle>
            <CardDescription className="dark:text-slate-400">Total invoices this month</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-700 dark:text-blue-300">
              {data.summary.total_invoices}
            </div>
            <p className="text-sm text-blue-600 dark:text-blue-400 mt-1">
              {formatCurrency(data.summary.total_amount)} total value
            </p>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-orange-50 to-orange-100 border-orange-200 dark:from-orange-950/30 dark:to-orange-900/20 dark:border-orange-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2 dark:text-slate-100">
              <Clock className="h-5 w-5 text-orange-600 dark:text-orange-400" />
              Pending Review
            </CardTitle>
            <CardDescription className="dark:text-slate-400">Awaiting processing</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-700 dark:text-orange-300">
              {data.summary.pending_invoices}
            </div>
            <p className="text-sm text-orange-600 dark:text-orange-400 mt-1">
              {data.urgentInvoices.length} urgent items
            </p>
          </CardContent>
        </Card>

        <Card className="bg-gradient-to-br from-purple-50 to-purple-100 border-purple-200 dark:from-purple-950/30 dark:to-purple-900/20 dark:border-purple-800">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center gap-2 dark:text-slate-100">
              <Zap className="h-5 w-5 text-purple-600 dark:text-purple-400" />
              Processing Rate
            </CardTitle>
            <CardDescription className="dark:text-slate-400">Automation efficiency</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-700 dark:text-purple-300">
              {data.summary.processed_invoices > 0 
                ? Math.round((data.summary.approved_invoices / data.summary.processed_invoices) * 100)
                : 0}%
            </div>
            <p className="text-sm text-purple-600 dark:text-purple-400 mt-1">
              Auto-approved rate
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions Panel */}
      <Card className="dark:bg-slate-900/50 dark:border-slate-800">
        <CardHeader>
          <CardTitle className="flex items-center justify-between dark:text-slate-100">
            <span className="flex items-center gap-2">
              <Zap className="h-5 w-5 text-yellow-500 dark:text-yellow-400" />
              Quick Actions
            </span>
          </CardTitle>
          <CardDescription className="dark:text-slate-400">Streamline your workflow with one-click actions</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-3">
            <Button size="sm" asChild>
              <Link href={`/home/${accountSlug}/invoices/upload`}>
                <Upload className="h-4 w-4 mr-2" />
                Upload Invoice
              </Link>
            </Button>

            {/* TRZ-525: no bulk-approve here. It reported success and approved nothing; approve on the invoice. */}

            <Button size="sm" variant="outline" asChild>
              <Link href={`/home/${accountSlug}/rate-cards`}>
                <Settings className="h-4 w-4 mr-2" />
                Manage Rate Cards
              </Link>
            </Button>
            
            <Button size="sm" variant="outline">
              <Download className="h-4 w-4 mr-2" />
              Export Report
            </Button>
            
            <Button size="sm" variant="outline" asChild>
              <Link href={`/home/${accountSlug}/invoices?status=disputed`}>
                <AlertTriangle className="h-4 w-4 mr-2" />
                View Disputes ({data.summary.disputed_invoices})
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Real-time Activity Feed */}
        <Card className="lg:col-span-2 dark:bg-slate-900/50 dark:border-slate-800">
          <CardHeader>
            <CardTitle className="flex items-center justify-between dark:text-slate-100">
              <span className="flex items-center gap-2">
                <Activity className="h-5 w-5 dark:text-slate-400" />
                Recent Activity
              </span>
              <Button 
                size="sm" 
                variant="ghost"
                onClick={() => router.refresh()}
              >
                <RefreshCw className="h-4 w-4" />
              </Button>
            </CardTitle>
            <CardDescription className="dark:text-slate-400">Real-time updates on invoice processing</CardDescription>
          </CardHeader>
          <CardContent>
            <ScrollArea className="h-[400px] pr-4">
              <div className="space-y-4">
                {/*
                  AT-CRIT-014. Three states, three different things on screen.
                  A failed read used to arrive here as fabricated rows and was
                  indistinguishable from a successful one.
                */}
                <If condition={!data.recentActivity.ok}>
                  <div
                    data-test="recent-activity-error"
                    role="alert"
                    className="text-center py-8"
                  >
                    <AlertCircle className="h-12 w-12 mx-auto mb-4 text-destructive opacity-70" />
                    <p className="text-sm font-medium text-destructive">
                      {data.recentActivity.ok
                        ? null
                        : data.recentActivity.error}
                    </p>
                    <p className="text-xs text-muted-foreground dark:text-slate-500 mt-1">
                      This panel is showing nothing rather than something that
                      might be wrong.
                    </p>
                    <Button
                      size="sm"
                      variant="outline"
                      className="mt-4"
                      onClick={() => router.refresh()}
                    >
                      <RefreshCw className="h-4 w-4 mr-2" />
                      Retry
                    </Button>
                  </div>
                </If>

                <If
                  condition={
                    data.recentActivity.ok &&
                    data.recentActivity.data.length === 0
                  }
                >
                  <div
                    data-test="recent-activity-empty"
                    className="text-center py-8 text-muted-foreground dark:text-slate-500"
                  >
                    <Activity className="h-12 w-12 mx-auto mb-4 opacity-20 dark:text-slate-600" />
                    <p>No recent activity</p>
                  </div>
                </If>

                {(data.recentActivity.ok ? data.recentActivity.data : []).map((activity) => (
                  <div key={activity.id} className="flex items-start gap-3 pb-4 border-b last:border-0">
                    <div className={`p-2 rounded-full bg-slate-100 dark:bg-slate-800 ${getActionColor(activity.action)}`}>
                      {getActionIcon(activity.action)}
                    </div>
                    <div className="flex-1 space-y-1">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-medium dark:text-slate-200">
                          {activity.action} on {activity.table_name.replace(/_/g, ' ')}
                        </p>
                        <span className="text-xs text-muted-foreground dark:text-slate-500">
                          {formatRelativeTime(activity.timestamp)}
                        </span>
                      </div>
                      <p className="text-xs text-muted-foreground dark:text-slate-500">
                        {activity.invoice
                          ? [
                              activity.invoice.invoice_number,
                              activity.invoice.carrier?.carrier_name,
                            ]
                              .filter(Boolean)
                              .join(' - ')
                          : `Invoice ${activity.invoice_id}`}
                      </p>
                      <p className="text-xs text-muted-foreground dark:text-slate-500">
                        by{' '}
                        {activity.user?.raw_user_meta_data?.full_name ??
                          activity.user?.email ??
                          (activity.user_id ? 'Unknown user' : 'System')}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </ScrollArea>
          </CardContent>
        </Card>

        {/* Urgent Alerts */}
        <Card className="border-orange-200 bg-orange-50/50 dark:bg-orange-950/20 dark:border-orange-800">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-orange-800 dark:text-orange-300">
              <AlertCircle className="h-5 w-5 dark:text-orange-400" />
              Urgent Attention Required
            </CardTitle>
            <CardDescription className="dark:text-slate-400">Invoices due within 7 days</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <If condition={data.urgentInvoices.length === 0}>
                <div className="text-center py-8 text-muted-foreground dark:text-slate-500">
                  <CheckCircle className="h-12 w-12 mx-auto mb-4 text-green-500 dark:text-green-400 opacity-50" />
                  <p>No urgent invoices</p>
                  <p className="text-xs mt-1">All invoices are on track</p>
                </div>
              </If>
              
              {data.urgentInvoices.map((invoice) => {
                const daysUntilDue = getDaysUntilDue(invoice.due_date);
                return (
                  <Link 
                    key={invoice.id} 
                    href={`/home/${accountSlug}/invoices/${invoice.id}`}
                    className="block"
                  >
                    <div className="p-3 rounded-lg border bg-white dark:bg-slate-800 dark:border-slate-700 hover:shadow-sm transition-shadow cursor-pointer">
                      <div className="flex items-start justify-between">
                        <div className="space-y-1">
                          <p className="font-medium text-sm dark:text-slate-100">{invoice.invoice_number}</p>
                          <p className="text-xs text-muted-foreground dark:text-slate-500">
                            {invoice.carrier?.carrier_name}
                          </p>
                          <p className="text-sm font-semibold dark:text-slate-100">
                            {formatCurrency(invoice.total_amount)}
                          </p>
                        </div>
                        <div className="text-right">
                          <Badge 
                            variant={daysUntilDue <= 3 ? "destructive" : "secondary"}
                            className="text-xs"
                          >
                            Due in {daysUntilDue} days
                          </Badge>
                          <p className="text-xs text-muted-foreground dark:text-slate-500 mt-1">
                            {formatDate(invoice.due_date)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </Link>
                );
              })}
              
              <If condition={data.urgentInvoices.length > 0}>
                <Separator />
                <Button variant="outline" size="sm" className="w-full" asChild>
                  <Link href={`/home/${accountSlug}/invoices?urgent=true`}>
                    View All Urgent Invoices
                    <ChevronRight className="h-4 w-4 ml-2" />
                  </Link>
                </Button>
              </If>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Invoices with Selection */}
      <Card className="dark:bg-slate-900/50 dark:border-slate-800">
        <CardHeader>
          <CardTitle className="dark:text-slate-100">Recent Invoices</CardTitle>
          <CardDescription className="dark:text-slate-400">Latest invoices</CardDescription>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Invoice #</TableHead>
                <TableHead>Carrier</TableHead>
                <TableHead>Amount</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Discrepancies</TableHead>
                <TableHead>Due Date</TableHead>
                <TableHead className="text-right">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.recentInvoices.map((invoice) => (
                <TableRow key={invoice.id}>
                  <TableCell className="font-medium">{invoice.invoice_number}</TableCell>
                  <TableCell>{invoice.carrier?.carrier_name}</TableCell>
                  <TableCell>{formatCurrency(invoice.total_amount)}</TableCell>
                  <TableCell>
                    <Badge variant={
                      invoice.status === 'approved' ? 'default' :
                      invoice.status === 'disputed' ? 'destructive' :
                      'secondary'
                    }>
                      {invoice.status}
                    </Badge>
                  </TableCell>
                  <TableCell>
                    <If condition={invoice.discrepancy_count > 0}>
                      <Badge variant="outline" className="text-orange-600">
                        {invoice.discrepancy_count} issues
                      </Badge>
                    </If>
                    <If condition={invoice.discrepancy_count === 0}>
                      <span className="text-green-600 text-sm">None</span>
                    </If>
                  </TableCell>
                  <TableCell>
                    <span className="text-sm">{formatDate(invoice.due_date)}</span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/home/${accountSlug}/invoices/${invoice.id}`}>
                        <Eye className="h-4 w-4 mr-1" />
                        View
                      </Link>
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      </>
      )}
    </div>
  );
}