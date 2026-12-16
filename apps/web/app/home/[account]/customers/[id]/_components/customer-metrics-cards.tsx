'use client';

import { Package, FileText } from 'lucide-react';

import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';

import { CustomerDetails } from '../../_lib/server/get-customer-details';

interface CustomerMetricsCardsProps {
  customer: CustomerDetails;
}

export function CustomerMetricsCards({ customer }: CustomerMetricsCardsProps) {
  const metrics = [
    {
      title: 'Active Rate Cards',
      value: customer.active_rate_cards_count,
      icon: Package,
      color: 'text-blue-600',
      bgColor: 'bg-blue-100 dark:bg-blue-900',
    },
    {
      title: 'Total Invoices',
      value: customer.total_invoices,
      icon: FileText,
      color: 'text-green-600',
      bgColor: 'bg-green-100 dark:bg-green-900',
    },
  ];

  return (
    <div className="grid gap-4 md:grid-cols-2">
      {metrics.map((metric) => (
        <Card key={metric.title}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{metric.title}</CardTitle>
            <div className={`${metric.bgColor} p-2 rounded-lg`}>
              <metric.icon className={`h-4 w-4 ${metric.color}`} />
            </div>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{metric.value}</div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}