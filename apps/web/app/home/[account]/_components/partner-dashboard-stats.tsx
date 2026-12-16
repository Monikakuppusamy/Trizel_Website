'use client';

import { useEffect, useState } from 'react';
import { 
  FileText, 
  Clock, 
  CheckCircle, 
  AlertCircle,
  Building2,
  Bell
} from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { Skeleton } from '@kit/ui/skeleton';
import { Trans } from '@kit/ui/trans';
import { useSupabase } from '@kit/supabase/hooks/use-supabase';

interface PartnerDashboardStats {
  pending_approvals: number;
  expiring_within_30_days: number;
  active_rate_cards: number;
  expired_rate_cards: number;
  total_lsp_partners: number;
  unread_notifications: number;
}

interface PartnerDashboardStatsProps {
  accountId?: string;
}

export function PartnerDashboardStats({ accountId }: PartnerDashboardStatsProps) {
  const supabase = useSupabase();
  const [stats, setStats] = useState<PartnerDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadStats() {
      try {
        const { data, error } = await supabase
          .rpc('get_partner_dashboard_stats' as any, {
            p_lsp_account_id: accountId || null
          });

        if (error) throw error;
        setStats(data as any);
      } catch (error) {
        console.error('Error loading partner stats:', error);
      } finally {
        setLoading(false);
      }
    }

    loadStats();
  }, [supabase, accountId]);

  if (loading) {
    return (
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {[...Array(6)].map((_, i) => (
          <Card key={i}>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
              <Skeleton className="h-4 w-[100px]" />
              <Skeleton className="h-4 w-4" />
            </CardHeader>
            <CardContent>
              <Skeleton className="h-7 w-[60px]" />
              <Skeleton className="h-3 w-[120px] mt-1" />
            </CardContent>
          </Card>
        ))}
      </div>
    );
  }

  if (!stats) {
    return null;
  }

  const statCards = [
    {
      title: 'Pending Approvals',
      value: stats.pending_approvals,
      icon: FileText,
      description: 'Rate cards awaiting LSP approval',
      color: 'text-yellow-600',
      bgColor: 'bg-yellow-50'
    },
    {
      title: 'Expiring Soon',
      value: stats.expiring_within_30_days,
      icon: Clock,
      description: 'Rate cards expiring within 30 days',
      color: 'text-orange-600',
      bgColor: 'bg-orange-50'
    },
    {
      title: 'Active Rate Cards',
      value: stats.active_rate_cards,
      icon: CheckCircle,
      description: 'Currently active rate cards',
      color: 'text-green-600',
      bgColor: 'bg-green-50'
    },
    {
      title: 'Expired Rate Cards',
      value: stats.expired_rate_cards,
      icon: AlertCircle,
      description: 'Rate cards that have expired',
      color: 'text-red-600',
      bgColor: 'bg-red-50'
    },
    {
      title: 'LSP Partners',
      value: stats.total_lsp_partners,
      icon: Building2,
      description: 'Total LSP partnerships',
      color: 'text-blue-600',
      bgColor: 'bg-blue-50'
    },
    {
      title: 'Unread Notifications',
      value: stats.unread_notifications,
      icon: Bell,
      description: 'Notifications requiring attention',
      color: stats.unread_notifications > 0 ? 'text-purple-600' : 'text-gray-600',
      bgColor: stats.unread_notifications > 0 ? 'bg-purple-50' : 'bg-gray-50'
    }
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-2xl font-bold">
          <Trans i18nKey="partner:dashboard.statsTitle" defaults="Partner Dashboard" />
        </h2>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {statCards.map((stat) => {
          const Icon = stat.icon;
          return (
            <Card key={stat.title} className="hover:shadow-md transition-shadow">
              <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                <CardTitle className="text-sm font-medium">
                  {stat.title}
                </CardTitle>
                <div className={`${stat.bgColor} p-2 rounded-lg`}>
                  <Icon className={`h-4 w-4 ${stat.color}`} />
                </div>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stat.value}</div>
                <p className="text-xs text-muted-foreground mt-1">
                  {stat.description}
                </p>
                {stat.title === 'Expiring Soon' && stat.value > 0 && (
                  <p className="text-xs text-orange-600 mt-2 font-medium">
                    Action required
                  </p>
                )}
                {stat.title === 'Pending Approvals' && stat.value > 0 && (
                  <p className="text-xs text-yellow-600 mt-2 font-medium">
                    Awaiting LSP review
                  </p>
                )}
              </CardContent>
            </Card>
          );
        })}
      </div>

      {/* Quick Actions Section */}
      {(stats.expiring_within_30_days > 0 || stats.pending_approvals > 0 || stats.unread_notifications > 0) && (
        <Card className="mt-4 border-yellow-200 bg-yellow-50/50">
          <CardHeader>
            <CardTitle className="text-lg flex items-center gap-2">
              <AlertCircle className="h-5 w-5 text-yellow-600" />
              <Trans i18nKey="partner:dashboard.actionsRequired" defaults="Actions Required" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2">
              {stats.expiring_within_30_days > 0 && (
                <li className="flex items-center gap-2 text-sm">
                  <Clock className="h-4 w-4 text-orange-600" />
                  <span>
                    {stats.expiring_within_30_days} rate card(s) expiring soon - consider creating new versions
                  </span>
                </li>
              )}
              {stats.pending_approvals > 0 && (
                <li className="flex items-center gap-2 text-sm">
                  <FileText className="h-4 w-4 text-yellow-600" />
                  <span>
                    {stats.pending_approvals} rate card(s) pending LSP approval
                  </span>
                </li>
              )}
              {stats.unread_notifications > 0 && (
                <li className="flex items-center gap-2 text-sm">
                  <Bell className="h-4 w-4 text-purple-600" />
                  <span>
                    {stats.unread_notifications} unread notification(s)
                  </span>
                </li>
              )}
            </ul>
          </CardContent>
        </Card>
      )}
    </div>
  );
}