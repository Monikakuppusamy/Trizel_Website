'use client';

import { CheckCircle, Clock, FileText, Truck } from 'lucide-react';

import { StatCard } from '@kit/ui/stat-card';

import type { PoListStats } from '../_lib/server/po-queries';

interface PoStatsCardsProps {
  /**
   * Account-wide status counts from the server. Counted in Postgres rather than
   * derived from the rendered rows, which are only the current page.
   */
  stats: PoListStats;
}

export function PoStatsCards({ stats }: PoStatsCardsProps) {
  const { total, active, draft, shipped } = stats;

  return (
    <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        titleI18nKey="purchase-orders:list.stats.total"
        value={total}
        icon={<FileText className="text-muted-foreground h-4 w-4" />}
        descriptionI18nKey="purchase-orders:list.stats.totalDescription"
        dataTest="po-stat-total"
      />
      <StatCard
        titleI18nKey="purchase-orders:list.stats.active"
        value={active}
        valueClassName="text-green-600"
        icon={<CheckCircle className="h-4 w-4 text-green-600" />}
        descriptionI18nKey="purchase-orders:list.stats.activeDescription"
        dataTest="po-stat-active"
      />
      <StatCard
        titleI18nKey="purchase-orders:list.stats.draft"
        value={draft}
        valueClassName="text-yellow-600"
        icon={<Clock className="h-4 w-4 text-yellow-600" />}
        descriptionI18nKey="purchase-orders:list.stats.draftDescription"
        dataTest="po-stat-draft"
      />
      <StatCard
        titleI18nKey="purchase-orders:list.stats.shipped"
        value={shipped}
        valueClassName="text-blue-600"
        icon={<Truck className="h-4 w-4 text-blue-600" />}
        descriptionI18nKey="purchase-orders:list.stats.shippedDescription"
        dataTest="po-stat-shipped"
      />
    </div>
  );
}
