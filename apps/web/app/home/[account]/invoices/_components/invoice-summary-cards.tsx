'use client';

import { useMemo } from 'react';
import { ArrowUp, ArrowDown, Menu } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@kit/ui/card';
import { Badge } from '@kit/ui/badge';
import { 
  FileText, 
  Clock, 
  AlertTriangle, 
  CheckCircle 
} from 'lucide-react';

interface InvoiceSummaryCardsProps {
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
}

export function InvoiceSummaryCards({ summary }: InvoiceSummaryCardsProps) {
  const formatCurrency = (amount: number) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    }).format(amount);
  };

  const cards = useMemo(() => [
    {
      title: 'Total Invoices',
      value: summary.total_invoices.toString(),
      description: 'For this month',
      Icon: FileText,
      trend: 'up',
      trendValue: '12%',
    },
    {
      title: 'Pending Review',
      value: summary.pending_invoices.toString(),
      description: 'Awaiting processing',
      Icon: Clock,
      trend: 'up',
      trendValue: '4%',
    },
    {
      title: 'Discrepancies Found',
      value: summary.discrepancy_count.toString(),
      description: `${formatCurrency(summary.discrepancy_amount)} potential savings`,
      Icon: AlertTriangle,
      trend: summary.discrepancy_count > 0 ? 'up' : 'stale',
      trendValue: summary.discrepancy_count > 0 ? '8%' : '0%',
    },
    {
      title: 'Approved Invoices',
      value: summary.approved_invoices.toString(),
      description: 'Ready for payment',
      Icon: CheckCircle,
      trend: 'up',
      trendValue: '15%',
    },
  ], [summary, formatCurrency]);

  return (
    <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => (
        <Card key={card.title}>
          <CardHeader>
            <CardTitle className="flex items-center gap-2.5">
              <span>{card.title}</span>
              <Trend trend={card.trend as 'up' | 'down' | 'stale'}>
                {card.trendValue}
              </Trend>
            </CardTitle>

            <CardDescription>
              <span>{card.description}</span>
            </CardDescription>

            <div>
              <Figure>{card.value}</Figure>
            </div>
          </CardHeader>

          <CardContent className="space-y-4">
            <div className="flex items-center justify-center p-2">
              <card.Icon className="h-8 w-8 text-muted-foreground" />
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}

function Figure(props: React.PropsWithChildren) {
  return (
    <div className="font-heading text-2xl font-semibold">
      {props.children}
    </div>
  );
}

function Trend(
  props: React.PropsWithChildren<{
    trend: 'up' | 'down' | 'stale';
  }>,
) {
  const Icon = useMemo(() => {
    switch (props.trend) {
      case 'up':
        return <ArrowUp className="h-3 w-3 text-green-500" />;
      case 'down':
        return <ArrowDown className="text-destructive h-3 w-3" />;
      case 'stale':
        return <Menu className="h-3 w-3 text-orange-500" />;
    }
  }, [props.trend]);

  const className = useMemo(() => {
    switch (props.trend) {
      case 'up':
        return 'text-green-500';
      case 'down':
        return 'text-destructive';
      case 'stale':
        return 'text-orange-500';
    }
  }, [props.trend]);

  return (
    <div>
      <Badge
        variant="outline"
        className="border-transparent px-1.5 font-normal"
      >
        <span className={className}>
          <span className="flex items-center space-x-1">
            {Icon}
            <span>{props.children}</span>
          </span>
        </span>
      </Badge>
    </div>
  );
}
