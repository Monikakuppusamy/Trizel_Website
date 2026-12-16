import { Card, CardContent, CardHeader, CardTitle } from '@kit/ui/card';
import { cn } from '@kit/ui/cn';
import type { ShipmentKpis } from '../_lib/server/shipment-queries';

interface ShipmentKpiCardsProps {
  kpis: ShipmentKpis;
}

export function ShipmentKpiCards({ kpis }: ShipmentKpiCardsProps) {
  const cards = [
    {
      title: 'Total Active',
      value: kpis.total_active.toString(),
      description: 'Shipments in progress',
    },
    {
      title: 'At Risk',
      value: kpis.at_risk_count.toString(),
      description: 'ETA exceeds target threshold',
      highlight: kpis.at_risk_count > 0,
      highlightColor: 'red' as const,
    },
    {
      title: 'Delayed In Transit',
      value: kpis.delayed_in_transit.toString(),
      description: 'Past target, not yet delivered',
      highlight: kpis.delayed_in_transit > 0,
      highlightColor: 'amber' as const,
    },
    {
      title: 'On-Time %',
      value: kpis.on_time_pct !== null ? `${kpis.on_time_pct}%` : '—',
      description: 'Delivered on target',
    },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {cards.map((card) => (
        <Card
          key={card.title}
          className={cn(
            card.highlight && card.highlightColor === 'red' && 'border-red-300',
            card.highlight && card.highlightColor === 'amber' && 'border-amber-300',
          )}
        >
          <CardHeader className="pb-2">
            <CardTitle className="text-muted-foreground text-sm font-medium">
              {card.title}
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p
              className={cn(
                'text-2xl font-bold',
                card.highlight && card.highlightColor === 'red' && 'text-red-600',
                card.highlight && card.highlightColor === 'amber' && 'text-amber-600',
              )}
            >
              {card.value}
            </p>
            <p className="text-muted-foreground mt-1 text-xs">{card.description}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  );
}
