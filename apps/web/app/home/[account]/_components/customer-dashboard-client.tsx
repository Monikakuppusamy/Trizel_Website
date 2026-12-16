'use client';

import { useState } from 'react';
import Link from 'next/link';
import { 
  DollarSign, 
  FileText, 
  Clock, 
  CheckCircle,
  Eye,
  Download,
  Calendar,
  Sparkles,
  ArrowRight
} from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@kit/ui/table';
import { Trans } from '@kit/ui/trans';
import { If } from '@kit/ui/if';
import { RateCardStatusBadge } from '../rate-cards/_components/rate-card-status-badge';

interface RateCard {
  id: string;
  rate_card_name: string;
  rate_card_id: string;
  base_currency: string;
  transport_mode_id: string | null;
  agreement_type: string | null;
  effective_from: string | null;
  effective_to: string | null;
  is_active: boolean;
  approval_status: string;
  comments: string | null;
  created_at: string;
  updated_at: string;
}

interface DashboardData {
  customerInfo: {
    name: string;
    accountId: string;
  };
  lspInfo: {
    name: string;
    pictureUrl: string | null;
    accountId: string;
  };
  rateCards: RateCard[];
  statistics: {
    totalRateCards: number;
    activeRateCards: number;
    pendingRateCards: number;
    expiredRateCards: number;
  };
  recentActivity: Array<{
    id: string;
    type: string;
    description: string;
    timestamp: string;
  }>;
  hasShipperAccount: boolean;
  shipperAccounts: Array<{
    id: string;
    name: string;
    slug: string;
    account_type: string;
  }>;
}

interface CustomerDashboardClientProps {
  data: DashboardData;
  accountSlug: string;
}

export function CustomerDashboardClient({ data, accountSlug }: CustomerDashboardClientProps) {
  const { customerInfo, lspInfo, rateCards, statistics, recentActivity, hasShipperAccount, shipperAccounts } = data;

  const formatDate = (dateString: string | null) => {
    if (!dateString) return 'N/A';
    return new Date(dateString).toLocaleDateString();
  };

  const getTransportModeLabel = (mode: string | null) => {
    if (!mode) return 'All Modes';
    const modes: Record<string, string> = {
      'ocean': 'Ocean',
      'air': 'Air',
      'road': 'Road',
      'rail': 'Rail',
      'multimodal': 'Multimodal',
    };
    return modes[mode] || mode;
  };

  const getAgreementTypeLabel = (type: string | null) => {
    if (!type) return 'Standard';
    const types: Record<string, string> = {
      'spot': 'Spot',
      'contract': 'Contract',
      'tender': 'Tender',
    };
    return types[type] || type;
  };

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <div className="bg-gradient-to-r from-primary/10 to-primary/5 rounded-lg p-6">
        <h1 className="text-2xl font-bold mb-2">
          Welcome to {lspInfo.name}&apos;s Customer Portal
        </h1>
        <p className="text-muted-foreground">
          View your assigned rate cards, track shipments, and manage your logistics needs.
        </p>
      </div>

      {/* Upgrade Prompt for Customers without Shipper Account */}
      <If condition={!hasShipperAccount}>
        <Card className="border-primary/20 bg-primary/5">
          <CardHeader>
            <div className="flex items-start justify-between">
              <div className="space-y-1">
                <CardTitle className="flex items-center gap-2">
                  <Sparkles className="h-5 w-5 text-primary" />
                  Unlock Full Invoice Validation Features
                </CardTitle>
                <p className="text-sm text-muted-foreground">
                  Create a shipper account to validate invoices, analyze spend, and optimize your logistics costs.
                </p>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="space-y-2">
                  <h4 className="font-medium text-sm">Invoice Validation</h4>
                  <p className="text-sm text-muted-foreground">
                    Automatically validate invoices against contracted rates
                  </p>
                </div>
                <div className="space-y-2">
                  <h4 className="font-medium text-sm">Cost Analytics</h4>
                  <p className="text-sm text-muted-foreground">
                    Track spending patterns and identify savings opportunities
                  </p>
                </div>
                <div className="space-y-2">
                  <h4 className="font-medium text-sm">Multi-LSP Management</h4>
                  <p className="text-sm text-muted-foreground">
                    Manage multiple logistics providers in one platform
                  </p>
                </div>
              </div>
              <div className="flex items-center justify-between pt-2">
                <Button variant="default" size="lg" asChild>
                  <Link href="/home/upgrade-to-shipper">
                    <Sparkles className="mr-2 h-4 w-4" />
                    Create Shipper Account
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
                <Button variant="ghost" asChild>
                  <Link href="/pricing">
                    View Pricing Plans
                  </Link>
                </Button>
              </div>
            </div>
          </CardContent>
        </Card>
      </If>

      {/* Statistics Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Rate Cards
            </CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics.totalRateCards}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Active Rate Cards
            </CardTitle>
            <CheckCircle className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics.activeRateCards}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Pending Approval
            </CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{statistics.pendingRateCards}</div>
          </CardContent>
        </Card>

      </div>

      {/* Rate Cards Table */}
      <Card>
        <CardHeader>
          <div className="flex justify-between items-center">
            <CardTitle>Your Rate Cards</CardTitle>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/home/${accountSlug}/rate-cards`}>
                View All
              </Link>
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <If condition={rateCards.length === 0} fallback={
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Rate Card ID</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Transport Mode</TableHead>
                  <TableHead>Agreement Type</TableHead>
                  <TableHead>Valid From</TableHead>
                  <TableHead>Valid To</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rateCards.map((rateCard) => (
                  <TableRow key={rateCard.id}>
                    <TableCell className="font-mono text-sm">
                      {rateCard.rate_card_id}
                    </TableCell>
                    <TableCell className="font-medium">
                      {rateCard.rate_card_name}
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline">
                        {getTransportModeLabel(rateCard.transport_mode_id)}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      {getAgreementTypeLabel(rateCard.agreement_type)}
                    </TableCell>
                    <TableCell>
                      {formatDate(rateCard.effective_from)}
                    </TableCell>
                    <TableCell>
                      {formatDate(rateCard.effective_to)}
                    </TableCell>
                    <TableCell>
                      <RateCardStatusBadge rateCard={rateCard as any} />
                    </TableCell>
                    <TableCell className="text-right">
                      <Button variant="ghost" size="icon" asChild>
                        <Link href={`/home/${accountSlug}/rate-cards/${rateCard.id}`}>
                          <Eye className="h-4 w-4" />
                        </Link>
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          }>
            <div className="text-center py-8 text-muted-foreground">
              <p>No rate cards have been assigned to your account yet.</p>
              <p className="text-sm mt-2">Contact {lspInfo.name} for rate card access.</p>
            </div>
          </If>
        </CardContent>
      </Card>

      {/* Recent Activity */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Activity</CardTitle>
        </CardHeader>
        <CardContent>
          <If condition={recentActivity.length === 0} fallback={
            <div className="space-y-4">
              {recentActivity.map((activity) => (
                <div key={activity.id} className="flex items-start gap-3 text-sm">
                  <Clock className="h-4 w-4 text-muted-foreground mt-0.5 shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium">{activity.description}</p>
                    <p className="text-muted-foreground text-xs">
                      {formatDate(activity.timestamp)}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          }>
            <p className="text-center py-4 text-muted-foreground text-sm">
              No recent activity yet.
            </p>
          </If>
        </CardContent>
      </Card>

      {/* Quick Actions */}
      <Card>
        <CardHeader>
          <CardTitle>Quick Actions</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Button variant="outline" className="w-full justify-start" asChild>
              <Link href={`/home/${accountSlug}/rate-cards`}>
                <DollarSign className="mr-2 h-4 w-4" />
                View All Rate Cards
              </Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}