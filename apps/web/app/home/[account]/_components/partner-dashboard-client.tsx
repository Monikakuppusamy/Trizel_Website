'use client';

import { useState } from 'react';
import Link from 'next/link';
import { 
  FileText, 
  Bell, 
  Plus, 
  ChevronRight,
  Calendar,
  AlertCircle,
  CheckCircle,
  Clock
} from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Button } from '@kit/ui/button';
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
import { Alert, AlertDescription } from '@kit/ui/alert';

import { PartnerDashboardStats } from './partner-dashboard-stats';

interface PartnerDashboardClientProps {
  account: any;
  partnerRelationship: any;
  rateCards: any[];
  recentNotifications: any[];
  unreadNotificationsCount: number;
}

export function PartnerDashboardClient({
  account,
  partnerRelationship,
  rateCards,
  recentNotifications,
  unreadNotificationsCount
}: PartnerDashboardClientProps) {
  const [selectedTab, setSelectedTab] = useState<'overview' | 'rate-cards' | 'notifications'>('overview');

  // Helper function to get status badge
  const getStatusBadge = (status: string) => {
    const statusConfig = {
      draft: { label: 'Draft', variant: 'secondary' as const },
      pending_approval: { label: 'Pending Approval', variant: 'warning' as const },
      approved: { label: 'Approved', variant: 'success' as const },
      rejected: { label: 'Rejected', variant: 'destructive' as const },
      expired: { label: 'Expired', variant: 'outline' as const }
    };

    const config = statusConfig[status as keyof typeof statusConfig] || { label: status, variant: 'default' as const };
    return <Badge variant={config.variant}>{config.label}</Badge>;
  };

  // Helper function to check if rate card is expiring soon
  const isExpiringSoon = (validityTo: string) => {
    if (!validityTo) return false;
    const daysUntilExpiry = Math.floor(
      (new Date(validityTo).getTime() - new Date().getTime()) / (1000 * 60 * 60 * 24)
    );
    return daysUntilExpiry <= 30 && daysUntilExpiry >= 0;
  };

  // Helper function to format date
  const formatDate = (date: string) => {
    if (!date) return '-';
    return new Date(date).toLocaleDateString();
  };

  // Get notification icon based on type
  const getNotificationIcon = (type: string) => {
    switch (type) {
      case 'rate_update':
        return <FileText className="h-4 w-4" />;
      case 'validity_expiring':
        return <Clock className="h-4 w-4 text-orange-600" />;
      case 'validity_expired':
        return <AlertCircle className="h-4 w-4 text-red-600" />;
      case 'partner_approval':
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      default:
        return <Bell className="h-4 w-4" />;
    }
  };

  return (
    <div className="space-y-6">
      {/* Welcome Section */}
      <Card>
        <CardHeader>
          <CardTitle className="text-2xl">
            <Trans 
              i18nKey="partner:dashboard.welcome" 
              defaults="Partner Dashboard - {{lspName}}"
              values={{ lspName: account.name }}
            />
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div>
              <p className="text-muted-foreground">
                <Trans 
                  i18nKey="partner:dashboard.partnerCode" 
                  defaults="Partner Code: {{code}}"
                  values={{ code: partnerRelationship.partner_code }}
                />
              </p>
              <p className="text-sm text-muted-foreground mt-1">
                <Trans 
                  i18nKey="partner:dashboard.relationshipStatus" 
                  defaults="Status: {{status}}"
                  values={{ status: partnerRelationship.status }}
                />
              </p>
            </div>
            <Link href={`/home/${account.slug}/partners/rate-cards`}>
              <Button>
                <Plus className="h-4 w-4 mr-2" />
                <Trans i18nKey="partner:dashboard.createRateCard" defaults="Create Rate Card" />
              </Button>
            </Link>
          </div>
        </CardContent>
      </Card>

      {/* Stats Widget */}
      <PartnerDashboardStats accountId={account.id} />

      {/* Tabs Navigation */}
      <div className="flex space-x-1 border-b">
        <button
          onClick={() => setSelectedTab('overview')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            selectedTab === 'overview' 
              ? 'border-primary text-primary' 
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Trans i18nKey="partner:dashboard.tabs.overview" defaults="Overview" />
        </button>
        <button
          onClick={() => setSelectedTab('rate-cards')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
            selectedTab === 'rate-cards' 
              ? 'border-primary text-primary' 
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Trans i18nKey="partner:dashboard.tabs.rateCards" defaults="Rate Cards" />
        </button>
        <button
          onClick={() => setSelectedTab('notifications')}
          className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors relative ${
            selectedTab === 'notifications' 
              ? 'border-primary text-primary' 
              : 'border-transparent text-muted-foreground hover:text-foreground'
          }`}
        >
          <Trans i18nKey="partner:dashboard.tabs.notifications" defaults="Notifications" />
          {unreadNotificationsCount > 0 && (
            <span className="absolute -top-1 -right-1 h-5 w-5 rounded-full bg-red-600 text-white text-xs flex items-center justify-center">
              {unreadNotificationsCount}
            </span>
          )}
        </button>
      </div>

      {/* Tab Content */}
      {selectedTab === 'overview' && (
        <div className="grid gap-6 md:grid-cols-2">
          {/* Recent Rate Cards */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                <Trans i18nKey="partner:dashboard.recentRateCards" defaults="Recent Rate Cards" />
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {rateCards.slice(0, 5).map((rateCard) => (
                  <Link
                    key={rateCard.id}
                    href={`/home/${account.slug}/partners/rate-cards`}
                    className="flex items-center justify-between p-3 rounded-lg hover:bg-muted transition-colors"
                  >
                    <div>
                      <p className="font-medium">{rateCard.name}</p>
                      <div className="flex items-center gap-2 mt-1">
                        {getStatusBadge(rateCard.status)}
                        {isExpiringSoon(rateCard.validity_to) && (
                          <Badge variant="warning" className="text-xs">
                            Expiring Soon
                          </Badge>
                        )}
                      </div>
                    </div>
                    <ChevronRight className="h-4 w-4 text-muted-foreground" />
                  </Link>
                ))}
                {rateCards.length === 0 && (
                  <p className="text-muted-foreground text-sm">
                    <Trans i18nKey="partner:dashboard.noRateCards" defaults="No rate cards yet" />
                  </p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Recent Notifications */}
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">
                <Trans i18nKey="partner:dashboard.recentNotifications" defaults="Recent Notifications" />
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="space-y-3">
                {recentNotifications.map((notification) => (
                  <div
                    key={notification.id}
                    className={`flex items-start gap-3 p-3 rounded-lg ${
                      notification.status === 'unread' ? 'bg-blue-50' : ''
                    }`}
                  >
                    {getNotificationIcon(notification.notification_type)}
                    <div className="flex-1">
                      <p className="text-sm">{notification.message}</p>
                      <p className="text-xs text-muted-foreground mt-1">
                        {formatDate(notification.created_at)}
                      </p>
                    </div>
                  </div>
                ))}
                {recentNotifications.length === 0 && (
                  <p className="text-muted-foreground text-sm">
                    <Trans i18nKey="partner:dashboard.noNotifications" defaults="No notifications" />
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {selectedTab === 'rate-cards' && (
        <Card>
          <CardHeader>
            <CardTitle>
              <Trans i18nKey="partner:dashboard.allRateCards" defaults="All Rate Cards" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Version</TableHead>
                  <TableHead>Valid From</TableHead>
                  <TableHead>Valid To</TableHead>
                  <TableHead>Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rateCards.map((rateCard) => (
                  <TableRow key={rateCard.id}>
                    <TableCell className="font-medium">{rateCard.name}</TableCell>
                    <TableCell>{getStatusBadge(rateCard.status)}</TableCell>
                    <TableCell>{rateCard.version || 'v1'}</TableCell>
                    <TableCell>{formatDate(rateCard.validity_from)}</TableCell>
                    <TableCell>
                      <div className="flex items-center gap-2">
                        {formatDate(rateCard.validity_to)}
                        {isExpiringSoon(rateCard.validity_to) && (
                          <Clock className="h-4 w-4 text-orange-600" />
                        )}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Link href={`/home/${account.slug}/partners/rate-cards`}>
                        <Button variant="ghost" size="sm">
                          View
                        </Button>
                      </Link>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {rateCards.length === 0 && (
              <div className="text-center py-8">
                <p className="text-muted-foreground">
                  <Trans i18nKey="partner:dashboard.noRateCardsYet" defaults="No rate cards created yet" />
                </p>
                <Link href={`/home/${account.slug}/partners/rate-cards`}>
                  <Button className="mt-4">
                    <Plus className="h-4 w-4 mr-2" />
                    <Trans i18nKey="partner:dashboard.createFirstRateCard" defaults="Create Your First Rate Card" />
                  </Button>
                </Link>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {selectedTab === 'notifications' && (
        <Card>
          <CardHeader>
            <CardTitle>
              <Trans i18nKey="partner:dashboard.allNotifications" defaults="All Notifications" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {recentNotifications.map((notification) => (
                <div
                  key={notification.id}
                  className={`flex items-start gap-3 p-4 rounded-lg border ${
                    notification.status === 'unread' 
                      ? 'bg-blue-50 border-blue-200' 
                      : 'border-gray-200'
                  }`}
                >
                  {getNotificationIcon(notification.notification_type)}
                  <div className="flex-1">
                    <div className="flex items-start justify-between">
                      <div>
                        <p className="font-medium">{notification.message}</p>
                        <p className="text-sm text-muted-foreground mt-1">
                          {formatDate(notification.created_at)}
                        </p>
                      </div>
                      {notification.status === 'unread' && (
                        <Badge variant="default" className="ml-2">New</Badge>
                      )}
                    </div>
                    {notification.metadata && notification.metadata.rate_card_name && (
                      <p className="text-sm text-muted-foreground mt-2">
                        Rate Card: {notification.metadata.rate_card_name}
                      </p>
                    )}
                  </div>
                </div>
              ))}
              {recentNotifications.length === 0 && (
                <div className="text-center py-8">
                  <Bell className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
                  <p className="text-muted-foreground">
                    <Trans i18nKey="partner:dashboard.noNotificationsYet" defaults="No notifications yet" />
                  </p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Important Notice for Partners */}
      <Alert>
        <AlertCircle className="h-4 w-4" />
        <AlertDescription>
          <Trans 
            i18nKey="partner:dashboard.privacyNotice" 
            defaults="As a partner, you can create and manage rate cards for {{lspName}}. Your rates are private - the LSP will add their markup separately for customers."
            values={{ lspName: account.name }}
          />
        </AlertDescription>
      </Alert>
    </div>
  );
}