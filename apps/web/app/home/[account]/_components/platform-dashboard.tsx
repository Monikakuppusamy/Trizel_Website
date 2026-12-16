
'use client';

import { useState } from 'react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { Button } from '@kit/ui/button';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@kit/ui/table';
import { GlobalOperationsMap } from './global-operations-map';
import { TokenUsageWidgetWrapper } from './token-usage-widget-wrapper';
import { PendingTasksCard } from './pending-tasks-card';
import type { DashboardData } from '../_lib/server/dashboard-data.loader';
import Link from 'next/link';
import {
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from '@kit/ui/chart';
import { BarChart as ReBarChart, Bar, CartesianGrid, XAxis, YAxis, AreaChart as ReAreaChart, Area } from 'recharts';
import { 
  TrendingUp, 
  TrendingDown, 
  Package, 
  Truck, 
  Ship, 
  Plane,
  MapPin,
  Clock,
  DollarSign,
  Users,
  BarChart3,
  PieChart,
  Activity,
  AlertTriangle,
  CheckCircle,
  Globe,
  Zap,
  FileText,
  Receipt,
  Building2,
  ShoppingCart,
  Search,
  CreditCard,
  Shield,
  Target,
  ArrowUpRight,
  ArrowDownRight,
  LineChart,
  AreaChart,
  TrendingUp as TrendingUpIcon
} from 'lucide-react';

interface PlatformDashboardProps {
  accountSlug: string;
  accountType?: 'lsp' | 'shipper';
  accountId?: string;
  userId?: string;
  dashboardData?: DashboardData;
}

export function PlatformDashboard({ accountSlug, accountType = 'shipper', accountId, userId, dashboardData }: PlatformDashboardProps) {
  // Determine terminology based on account type
  const isShipper = accountType === 'shipper';
  const revenueLabel = isShipper ? 'Spend' : 'Revenue';
  const marginLabel = isShipper ? 'Contribution' : 'Margin';
  const [period, setPeriod] = useState<'monthly' | 'quarterly'>('monthly');

  // Helper to format currency
  const formatCurrency = (amount: number | null, currencyCode?: string | null) => {
    if (amount === null) return '-';
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currencyCode || 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  // Helper to get approval status display
  const getStatusDisplay = (status: string | null) => {
    const statusMap: Record<string, { label: string; variant: 'default' | 'secondary' | 'outline' | 'destructive' }> = {
      approved: { label: 'Approved', variant: 'default' },
      pending: { label: 'Pending', variant: 'secondary' },
      draft: { label: 'Draft', variant: 'outline' },
      in_review: { label: 'Under Review', variant: 'secondary' },
      rejected: { label: 'Rejected', variant: 'destructive' },
    };
    return statusMap[status || 'draft'] || { label: status || 'Unknown', variant: 'outline' as const };
  };

  // Helper to get invoice status display
  const getInvoiceStatusDisplay = (status: string | null) => {
    const statusMap: Record<string, { label: string; variant: 'default' | 'secondary' | 'destructive' }> = {
      validated: { label: 'Validated', variant: 'default' },
      approved: { label: 'Validated', variant: 'default' },
      pending: { label: 'Under Review', variant: 'secondary' },
      processing: { label: 'Under Review', variant: 'secondary' },
      disputed: { label: 'Flagged', variant: 'destructive' },
      flagged: { label: 'Flagged', variant: 'destructive' },
    };
    return statusMap[status || 'pending'] || { label: status || 'Unknown', variant: 'secondary' as const };
  };
  return (
    <div className="space-y-6">
      {/* Main KPIs + Mode Switcher */}
      <div className="flex items-start justify-between gap-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6 flex-1">
        <Card className="border-l-4 border-l-blue-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Shipments</CardTitle>
            <Package className="h-4 w-4 text-blue-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">3,247</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-green-600 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                +18.3% from last month
              </span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-green-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{revenueLabel}</CardTitle>
            <DollarSign className="h-4 w-4 text-green-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">$247,890</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-green-600 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                +12.7% from last month
              </span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-orange-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Vendors</CardTitle>
            <Building2 className="h-4 w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">47</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-blue-600 flex items-center">
                <Activity className="h-3 w-3 mr-1" />
                3 new this week
              </span>
            </p>
          </CardContent>
        </Card>

        <Card className="border-l-4 border-l-purple-500">
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">On-Time Delivery</CardTitle>
            <Clock className="h-4 w-4 text-purple-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">96.8%</div>
            <p className="text-xs text-muted-foreground">
              <span className="text-green-600 flex items-center">
                <TrendingUp className="h-3 w-3 mr-1" />
                +3.2% from last month
              </span>
            </p>
          </CardContent>
        </Card>
        </div>

        {/* DILO / WILO / MILO toggle */}
        <div className="shrink-0">
          <div className="inline-flex rounded-md border p-1 bg-background">
            {['DILO','WILO','MILO'].map((label) => (
              <button
                key={label}
                className="text-xs px-3 py-1 rounded hover:bg-muted data-[active=true]:bg-primary data-[active=true]:text-primary-foreground"
                data-active={label === 'DILO'}
                title={label === 'DILO' ? 'Day in the Life of Operations' : label === 'WILO' ? 'Week in the Life of Operations' : 'Month in the Life of Operations'}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Platform Features Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <Link href={`/home/${accountSlug}/rate-cards`}>
          <Card className="hover:shadow-lg transition-shadow cursor-pointer">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center">
                <CreditCard className="h-5 w-5 mr-2 text-blue-500" />
                Rate Cards
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-center">
                <div className="text-3xl font-bold text-blue-600 mb-2">
                  {dashboardData?.rateCardStats.active || 0}
                </div>
                <p className="text-sm text-muted-foreground">Active rate cards</p>
                <div className="mt-3 flex justify-center space-x-2">
                  <Badge variant="secondary" className="text-xs">
                    {dashboardData?.rateCardStats.total || 0} total
                  </Badge>
                  {(dashboardData?.rateCardStats.pending || 0) > 0 && (
                    <Badge variant="outline" className="text-xs">
                      {dashboardData?.rateCardStats.pending} pending
                    </Badge>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Link href={`/home/${accountSlug}/invoices`}>
          <Card className="hover:shadow-lg transition-shadow cursor-pointer">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center">
                <Shield className="h-5 w-5 mr-2 text-green-500" />
                Invoice Validation
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-center">
                <div className="text-3xl font-bold text-green-600 mb-2">
                  {dashboardData?.invoiceStats.approved_invoices || 0}
                </div>
                <p className="text-sm text-muted-foreground">Validated invoices</p>
                <div className="mt-3 flex justify-center space-x-2">
                  <Badge variant="secondary" className="text-xs">
                    {dashboardData?.invoiceStats.total_invoices || 0} total
                  </Badge>
                  {(dashboardData?.invoiceStats.disputed_invoices || 0) > 0 && (
                    <Badge variant="outline" className="text-xs">
                      {dashboardData?.invoiceStats.disputed_invoices} flagged
                    </Badge>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </Link>

        <Card className="hover:shadow-lg transition-shadow cursor-pointer">
          <CardHeader className="pb-3">
            <CardTitle className="text-lg flex items-center">
              <Search className="h-5 w-5 mr-2 text-orange-500" />
              RFQs
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-center">
              <div className="text-3xl font-bold text-orange-600 mb-2">89</div>
              <p className="text-sm text-muted-foreground">Active RFQs</p>
              <div className="mt-3 flex justify-center space-x-2">
                <Badge variant="secondary" className="text-xs">23 responses</Badge>
                <Badge variant="outline" className="text-xs">5 expiring</Badge>
              </div>
            </div>
          </CardContent>
        </Card>

        <Link href={`/home/${accountSlug}/${isShipper ? 'vendors' : 'customers'}`}>
          <Card className="hover:shadow-lg transition-shadow cursor-pointer">
            <CardHeader className="pb-3">
              <CardTitle className="text-lg flex items-center">
                <Users className="h-5 w-5 mr-2 text-purple-500" />
                {isShipper ? 'Vendors' : 'Customers'}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-center">
                <div className="text-3xl font-bold text-purple-600 mb-2">
                  {dashboardData?.vendorStats.active || 0}
                </div>
                <p className="text-sm text-muted-foreground">
                  Active {isShipper ? 'vendors' : 'customers'}
                </p>
                <div className="mt-3 flex justify-center space-x-2">
                  <Badge variant="secondary" className="text-xs">
                    {dashboardData?.vendorStats.total || 0} total
                  </Badge>
                  {(dashboardData?.vendorStats.pending || 0) > 0 && (
                    <Badge variant="outline" className="text-xs">
                      {dashboardData?.vendorStats.pending} pending
                    </Badge>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Revenue/Spend & Shipment Trends - Grouped Bars */}
        <Card className="lg:col-span-2">
          <CardHeader className="flex items-center justify-between">
            <CardTitle className="flex items-center">
              <BarChart3 className="h-5 w-5 mr-2" />
              {revenueLabel} & Shipment Trends
            </CardTitle>
            <div className="flex items-center gap-2">
              <button
                className={`text-xs px-2 py-1 rounded border ${period === 'monthly' ? 'bg-primary text-primary-foreground' : 'bg-background'}`}
                onClick={() => setPeriod('monthly')}
              >
                Monthly
              </button>
              <button
                className={`text-xs px-2 py-1 rounded border ${period === 'quarterly' ? 'bg-primary text-primary-foreground' : 'bg-background'}`}
                onClick={() => setPeriod('quarterly')}
              >
                Quarterly
              </button>
            </div>
            <CardDescription>Performance over time</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer
              className={'h-64 w-full'}
              config={{
                revenue: { label: revenueLabel, color: 'var(--chart-1)' },
                shipments: { label: 'Shipments', color: 'var(--chart-2)' },
              }}
            >
              <ReBarChart
                accessibilityLayer
                data={period === 'monthly'
                  ? [
                      { month: 'Jan', revenue: 42000, shipments: 680 },
                      { month: 'Feb', revenue: 44000, shipments: 720 },
                      { month: 'Mar', revenue: 47000, shipments: 700 },
                      { month: 'Apr', revenue: 49000, shipments: 740 },
                      { month: 'May', revenue: 53000, shipments: 790 },
                      { month: 'Jun', revenue: 55000, shipments: 820 },
                      { month: 'Jul', revenue: 57000, shipments: 840 },
                      { month: 'Aug', revenue: 60000, shipments: 880 },
                      { month: 'Sep', revenue: 63000, shipments: 900 },
                      { month: 'Oct', revenue: 61000, shipments: 870 },
                      { month: 'Nov', revenue: 66000, shipments: 920 },
                      { month: 'Dec', revenue: 69000, shipments: 950 },
                    ]
                  : [
                      { month: 'Q1', revenue: 133000, shipments: 2120 },
                      { month: 'Q2', revenue: 157000, shipments: 2350 },
                      { month: 'Q3', revenue: 180000, shipments: 2620 },
                      { month: 'Q4', revenue: 196000, shipments: 2740 },
                    ]}
                barGap={4}
                barCategoryGap={16}
              >
                <CartesianGrid vertical={false} />
                <XAxis
                  dataKey="month"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                />
                <YAxis
                  tickLine={false}
                  axisLine={false}
                  tickFormatter={(v: number) => (v >= 1000 ? `$${Math.round(v/1000)}k` : `${v}`)}
                />
                <ChartTooltip
                  cursor={{ fill: 'transparent' }}
                  content={<ChartTooltipContent indicator="dot" labelFormatter={(v) => `${v}`} />}
                />
                <Bar dataKey="revenue" fill={'var(--color-revenue)'} radius={[4, 4, 0, 0]} isAnimationActive animationDuration={600} />
                <Bar dataKey="shipments" fill={'var(--color-shipments)'} radius={[4, 4, 0, 0]} isAnimationActive animationDuration={600} />
              </ReBarChart>
            </ChartContainer>
            <div className="flex items-center justify-center space-x-6 mt-4">
              <div className="flex items-center space-x-2">
                <div className="w-3 h-3 bg-green-500 rounded"></div>
                <span className="text-sm text-muted-foreground">{revenueLabel}</span>
              </div>
              <div className="flex items-center space-x-2">
                <div className="w-3 h-3 bg-blue-500 rounded"></div>
                <span className="text-sm text-muted-foreground">Shipments</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Platform Activity */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Activity className="h-5 w-5 mr-2" />
              Platform Activity
            </CardTitle>
            <CardDescription>Recent platform activities</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {[
                { action: 'New rate card approved', time: '2 min ago', type: 'success' },
                { action: 'Invoice validation completed', time: '5 min ago', type: 'info' },
                { action: 'RFQ response received', time: '12 min ago', type: 'warning' },
                { action: 'Supplier onboarded', time: '1 hour ago', type: 'success' },
                { action: 'Shipment status updated', time: '2 hours ago', type: 'info' }
              ].map((activity, index) => (
                <div key={index} className="flex items-center space-x-3 p-2 border rounded-lg">
                  <div className={`w-2 h-2 rounded-full ${
                    activity.type === 'success' ? 'bg-green-500' :
                    activity.type === 'warning' ? 'bg-yellow-500' : 'bg-blue-500'
                  }`} />
                  <div className="flex-1">
                    <p className="text-sm font-medium">{activity.action}</p>
                    <p className="text-xs text-muted-foreground">{activity.time}</p>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Pending Tasks Section */}
      {accountId && userId && (
        <div className="grid grid-cols-1 gap-6">
          <PendingTasksCard
            accountSlug={accountSlug}
            accountId={accountId}
            accountType={accountType}
            userId={userId}
          />
        </div>
      )}

      {/* Recent Activities Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recent Rate Cards */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <CreditCard className="h-5 w-5 mr-2" />
              Recent Rate Cards
            </CardTitle>
            <CardDescription>Latest rate card activities</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {(dashboardData?.recentRateCards || []).length === 0 ? (
                <div className="text-center py-6 text-muted-foreground">
                  <CreditCard className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No rate cards yet</p>
                </div>
              ) : (
                dashboardData?.recentRateCards.map((rateCard) => {
                  const statusInfo = getStatusDisplay(rateCard.approval_status);
                  const route = rateCard.origin_location && rateCard.destination_location
                    ? `${rateCard.origin_location} → ${rateCard.destination_location}`
                    : `${rateCard.lane_pair_count} lane pairs`;
                  // Format transport mode for display (capitalize first letter)
                  const transportModeDisplay = rateCard.transport_mode_name
                    ? rateCard.transport_mode_name.charAt(0).toUpperCase() + rateCard.transport_mode_name.slice(1)
                    : null;
                  return (
                    <Link
                      key={rateCard.id}
                      href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}
                      className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-center space-x-3">
                        <div className="w-2 h-2 bg-blue-500 rounded-full" />
                        <div>
                          <p className="text-sm font-medium">
                            {rateCard.rate_card_name || 'Unnamed Rate Card'}
                          </p>
                          <p className="text-xs text-muted-foreground">
                            {route} {transportModeDisplay ? `• ${transportModeDisplay}` : ''}
                          </p>
                        </div>
                      </div>
                      <div className="text-right">
                        <Badge variant={statusInfo.variant}>
                          {statusInfo.label}
                        </Badge>
                        {rateCard.base_currency && (
                          <p className="text-xs text-muted-foreground mt-1">{rateCard.base_currency}</p>
                        )}
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>

        {/* Invoice Validation Status */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Shield className="h-5 w-5 mr-2" />
              Invoice Validation Status
            </CardTitle>
            <CardDescription>Recent invoice validation results</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {(dashboardData?.recentInvoices || []).length === 0 ? (
                <div className="text-center py-6 text-muted-foreground">
                  <Shield className="h-8 w-8 mx-auto mb-2 opacity-50" />
                  <p className="text-sm">No invoices yet</p>
                </div>
              ) : (
                dashboardData?.recentInvoices.map((invoice) => {
                  const statusInfo = getInvoiceStatusDisplay(invoice.status);
                  const statusColor = statusInfo.variant === 'default' ? 'bg-green-500' :
                    statusInfo.variant === 'destructive' ? 'bg-red-500' : 'bg-yellow-500';
                  return (
                    <Link
                      key={invoice.id}
                      href={`/home/${accountSlug}/invoices/${invoice.id}`}
                      className="flex items-center justify-between p-3 border rounded-lg hover:bg-muted/50 transition-colors"
                    >
                      <div className="flex items-center space-x-3">
                        <div className={`w-2 h-2 rounded-full ${statusColor}`} />
                        <div>
                          <p className="text-sm font-medium">{invoice.invoice_number || 'Unnamed Invoice'}</p>
                          <p className="text-xs text-muted-foreground">{invoice.vendor_name || 'Unknown Vendor'}</p>
                        </div>
                      </div>
                      <div className="text-right">
                        <Badge variant={statusInfo.variant}>
                          {statusInfo.label}
                        </Badge>
                        <p className="text-sm font-medium mt-1">
                          {formatCurrency(invoice.total_amount, invoice.currency_code)}
                        </p>
                        {invoice.validation_confidence !== null && (
                          <p className="text-xs text-muted-foreground">
                            {Math.round(invoice.validation_confidence)}% confidence
                          </p>
                        )}
                      </div>
                    </Link>
                  );
                })
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Mixed Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Transportation Mode Distribution - Pie Chart */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <PieChart className="h-5 w-5 mr-2" />
              Transportation Mode Distribution
            </CardTitle>
            <CardDescription>Shipment volume by transportation mode</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="h-[300px] flex items-center justify-center">
              <div className="relative w-48 h-48">
                {/* Pie Chart using CSS */}
                <div className="absolute inset-0 rounded-full border-8 border-blue-500" style={{
                  background: `conic-gradient(
                    #3b82f6 0deg 144deg,
                    #10b981 144deg 216deg,
                    #f59e0b 216deg 288deg,
                    #ef4444 288deg 360deg
                  )`
                }} />
                <div className="absolute inset-4 bg-card rounded-full flex items-center justify-center">
                  <div className="text-center">
                    <div className="text-2xl font-bold">1,247</div>
                    <div className="text-sm text-muted-foreground">Total</div>
                  </div>
                </div>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 mt-4">
              <div className="flex items-center space-x-2">
                <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
                <span className="text-sm">Ocean (40%)</span>
              </div>
              <div className="flex items-center space-x-2">
                <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                <span className="text-sm">Air (20%)</span>
              </div>
              <div className="flex items-center space-x-2">
                <div className="w-3 h-3 bg-yellow-500 rounded-full"></div>
                <span className="text-sm">Truck (20%)</span>
              </div>
              <div className="flex items-center space-x-2">
                <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                <span className="text-sm">Rail (20%)</span>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Cost Trends - Area Chart (Recharts) */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <LineChart className="h-5 w-5 mr-2" />
              Cost Trends Analysis
            </CardTitle>
            <CardDescription>Average shipping costs over time</CardDescription>
          </CardHeader>
          <CardContent>
            <ChartContainer
              className={'h-64 w-full'}
              config={{
                ocean: { label: 'Ocean Freight', color: 'var(--chart-1)' },
                air: { label: 'Air Freight', color: 'var(--chart-2)' },
              }}
            >
              <ReAreaChart
                accessibilityLayer
                data={[
                  { month: 'Jan', ocean: 3500, air: 8500 },
                  { month: 'Feb', ocean: 3800, air: 8800 },
                  { month: 'Mar', ocean: 3600, air: 8200 },
                  { month: 'Apr', ocean: 4000, air: 9000 },
                  { month: 'May', ocean: 4200, air: 9200 },
                  { month: 'Jun', ocean: 4500, air: 9500 },
                ]}
              >
                <defs>
                  <linearGradient id="fillOcean" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-ocean)" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="var(--color-ocean)" stopOpacity={0.05} />
                  </linearGradient>
                  <linearGradient id="fillAir" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="var(--color-air)" stopOpacity={0.4} />
                    <stop offset="95%" stopColor="var(--color-air)" stopOpacity={0.05} />
                  </linearGradient>
                </defs>
                <CartesianGrid vertical={false} />
                <XAxis dataKey="month" tickLine={false} axisLine={false} tickMargin={8} />
                <YAxis tickLine={false} axisLine={false} tickFormatter={(v: number) => `$${Math.round(v/1000)}k`} />
                <ChartTooltip cursor={false} content={<ChartTooltipContent indicator="dot" />} />
                <Area dataKey="ocean" type="natural" fill="url(#fillOcean)" stroke="var(--color-ocean)" />
                <Area dataKey="air" type="natural" fill="url(#fillAir)" stroke="var(--color-air)" />
              </ReAreaChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </div>

      {/* Data Tables Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Top Performing Routes Table */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <MapPin className="h-5 w-5 mr-2" />
              Top Performing Routes
            </CardTitle>
            <CardDescription>Most profitable shipping routes this month</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Route</TableHead>
                  <TableHead>Shipments</TableHead>
                  <TableHead>{revenueLabel}</TableHead>
                  <TableHead>{marginLabel}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[
                  { route: 'Shanghai → Melbourne', shipments: 247, revenue: '$89,450', margin: '23.5%' },
                  { route: 'Singapore → Brisbane', shipments: 189, revenue: '$67,890', margin: '21.8%' },
                  { route: 'Hamburg → Shanghai', shipments: 156, revenue: '$54,230', margin: '19.2%' },
                  { route: 'Tokyo → Los Angeles', shipments: 134, revenue: '$48,760', margin: '18.7%' },
                  { route: 'Rotterdam → Chennai', shipments: 98, revenue: '$35,420', margin: '17.3%' }
                ].map((route, index) => (
                  <TableRow key={index}>
                    <TableCell className="font-medium">{route.route}</TableCell>
                    <TableCell>{route.shipments}</TableCell>
                    <TableCell>{route.revenue}</TableCell>
                    <TableCell>
                      <Badge variant="default" className="bg-green-100 text-green-800">
                        {route.margin}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>

        {/* Vendor Performance Table */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Building2 className="h-5 w-5 mr-2" />
              Vendor Performance
            </CardTitle>
            <CardDescription>Top performing vendors this quarter</CardDescription>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Vendor</TableHead>
                  <TableHead>Rating</TableHead>
                  <TableHead>On-Time</TableHead>
                  <TableHead>Volume</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[
                  { vendor: 'Ocean Freight Co.', rating: '4.9', onTime: '98.5%', volume: '1,247' },
                  { vendor: 'Global Shipping Ltd.', rating: '4.8', onTime: '97.2%', volume: '1,089' },
                  { vendor: 'Premium Logistics', rating: '4.7', onTime: '96.8%', volume: '892' },
                  { vendor: 'Fast Cargo Inc.', rating: '4.6', onTime: '95.4%', volume: '756' },
                  { vendor: 'Air Logistics Ltd.', rating: '4.5', onTime: '94.1%', volume: '634' }
                ].map((vendor, index) => (
                  <TableRow key={index}>
                    <TableCell className="font-medium">{vendor.vendor}</TableCell>
                    <TableCell>
                      <div className="flex items-center space-x-1">
                        <span className="text-sm font-medium">{vendor.rating}</span>
                        <div className="flex">
                          {[1, 2, 3, 4, 5].map((star) => (
                            <div key={star} className="w-3 h-3 bg-yellow-400 rounded-full mx-0.5" />
                          ))}
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant="default" className="bg-green-100 text-green-800">
                        {vendor.onTime}
                      </Badge>
                    </TableCell>
                    <TableCell>{vendor.volume}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      </div>

      {/* Global Operations Map & Key Metrics */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Global Operations Overview */}
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center">
              <Globe className="h-5 w-5 mr-2" />
              Global Overview
            </CardTitle>
            {/* AT-CRIT-014: the map below plots a fixed reference list of
                ports, not this account's operations. The caption said
                otherwise. */}
            <CardDescription>Reference port map</CardDescription>
          </CardHeader>
          <CardContent>
            <GlobalOperationsMap className="h-[500px] w-[500px]" />
          </CardContent>
        </Card>

        {/* Key Performance Indicators */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center">
              <Target className="h-5 w-5 mr-2" />
              Key Performance Indicators
            </CardTitle>
            <CardDescription>Critical metrics at a glance</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              <div className="text-center">
                <div className="text-3xl font-bold text-green-600 mb-1">97.2%</div>
                <div className="text-sm text-muted-foreground">Rate Card Accuracy</div>
                <div className="text-xs text-muted-foreground mt-1">156 rate cards validated</div>
              </div>

              <div className="text-center">
                <div className="text-3xl font-bold text-blue-600 mb-1">$28,450</div>
                <div className="text-sm text-muted-foreground">Cost Savings</div>
                <div className="text-xs text-muted-foreground mt-1">This month</div>
              </div>

              <div className="text-center">
                <div className="text-3xl font-bold text-purple-600 mb-1">4.7/5</div>
                <div className="text-sm text-muted-foreground">Vendor Satisfaction</div>
                <div className="text-xs text-muted-foreground mt-1">Based on 89 reviews</div>
              </div>

              <div className="text-center">
                <div className="text-3xl font-bold text-orange-600 mb-1">89%</div>
                <div className="text-sm text-muted-foreground">Process Efficiency</div>
                <div className="text-xs text-muted-foreground mt-1">Automation rate</div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* AI Token Usage Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <TokenUsageWidgetWrapper accountSlug={accountSlug} />
      </div>
    </div>
  );
}
