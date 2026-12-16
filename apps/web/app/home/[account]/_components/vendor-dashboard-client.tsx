'use client';

import { useState } from 'react';
import Link from 'next/link';
import { 
  FileText, 
  Upload, 
  Clock, 
  CheckCircle, 
  AlertCircle,
  TrendingUp,
  BarChart3,
  FileUp
} from 'lucide-react';

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
import { Badge } from '@kit/ui/badge';
import { If } from '@kit/ui/if';
import { Trans } from '@kit/ui/trans';

interface VendorDashboardData {
  vendorInfo: {
    name: string;
    code: string;
    status: string;
    onboardingCompleted: boolean;
    hasLspProfile?: boolean;
    lspAccountId?: string;
    lspAccountName?: string;
    lspAccountSlug?: string;
  };
  rateCards: {
    total: number;
    active: number;
    pending: number;
    expired: number;
  };
  pendingApprovals: number;
  recentSubmissions: Array<{
    id: string;
    rate_card_name: string;
    status: string;
    created_at: string;
    effective_from: string;
    effective_to: string;
  }>;
  shipperName: string;
  accountId: string;
  vendorAccountId: string;
}

interface VendorDashboardClientProps {
  data: VendorDashboardData;
  accountSlug: string;
}

export function VendorDashboardClient({ data, accountSlug }: VendorDashboardClientProps) {
  const { vendorInfo, rateCards, recentSubmissions } = data;

  return (
    <div className="space-y-6">
      {/* Welcome Banner */}
      <div className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/20 dark:to-indigo-950/20 rounded-lg p-6">
        <h1 className="text-2xl font-bold mb-2">
          Welcome to {data.shipperName} Vendor Portal
        </h1>
        <p className="text-muted-foreground">
          Manage your rate cards
        </p>
        
        <If condition={!vendorInfo.onboardingCompleted && !vendorInfo.hasLspProfile}>
          <div className="mt-4 p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded-md">
            <div className="flex items-center gap-2 text-yellow-800 dark:text-yellow-200">
              <AlertCircle className="h-5 w-5" />
              <span>Please complete your vendor profile to access all features</span>
            </div>
            <Button size="sm" className="mt-2" asChild>
              <Link href={`/home/${accountSlug}/vendor-profile`}>
                Complete Profile
              </Link>
            </Button>
          </div>
        </If>
        
        <If condition={vendorInfo.hasLspProfile}>
          <div className="mt-4 p-4 bg-blue-50 dark:bg-blue-900/20 rounded-md">
            <div className="flex items-center gap-2 text-blue-800 dark:text-blue-200">
              <CheckCircle className="h-5 w-5" />
              <span>
                You are registered as an LSP: <strong>{vendorInfo.lspAccountName}</strong>
              </span>
            </div>
          </div>
        </If>
      </div>

      {/* Quick Actions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link href={`/home/${accountSlug}/rate-cards/upload`}>
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Upload Rate Card</CardTitle>
              <FileUp className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Submit new rate cards for approval
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href={`/home/${accountSlug}/rate-cards`}>
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">View Rate Cards</CardTitle>
              <FileText className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <p className="text-xs text-muted-foreground">
                Manage existing rate cards
              </p>
            </CardContent>
          </Card>
        </Link>

        <Link href={`/home/${accountSlug}/rate-cards?status=pending`}>
          <Card className="hover:shadow-md transition-shadow cursor-pointer">
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <CardTitle className="text-sm font-medium">Pending Approvals</CardTitle>
              <Clock className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">{data.pendingApprovals}</div>
              <p className="text-xs text-muted-foreground">
                Awaiting review
              </p>
            </CardContent>
          </Card>
        </Link>
      </div>

      {/* Rate Cards Overview */}
      <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Rate Cards</CardTitle>
            <FileText className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{rateCards.total}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">{rateCards.active}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Pending</CardTitle>
            <Clock className="h-4 w-4 text-yellow-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">{rateCards.pending}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Expired</CardTitle>
            <AlertCircle className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{rateCards.expired}</div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Submissions */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Rate Card Submissions</CardTitle>
          <CardDescription>Your latest rate card activities</CardDescription>
        </CardHeader>
        <CardContent>
          <If condition={recentSubmissions.length > 0} fallback={
            <p className="text-sm text-muted-foreground text-center py-4">
              No rate cards submitted yet
            </p>
          }>
            <div className="space-y-3">
              {recentSubmissions.map((submission) => (
                <div key={submission.id} className="flex items-center justify-between p-3 rounded-lg border">
                  <div className="flex-1">
                    <p className="font-medium">{submission.rate_card_name}</p>
                    <p className="text-sm text-muted-foreground">
                      Effective: {new Date(submission.effective_from).toLocaleDateString()} - {new Date(submission.effective_to).toLocaleDateString()}
                    </p>
                  </div>
                  <Badge variant={
                    submission.status === 'approved' ? 'success' :
                    submission.status === 'pending' ? 'warning' :
                    'secondary'
                  }>
                    {submission.status}
                  </Badge>
                </div>
              ))}
            </div>
          </If>
        </CardContent>
      </Card>
    </div>
  );
}