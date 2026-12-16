import { Trans } from '@kit/ui/trans';

/**
 * TRZ-369 · the strip under the hero states what the platform does today, each item backed by the
 * repository (see ../CLAIMS.md). It used to show customer, shipment, uptime and country counts that
 * nothing could evidence; the four-column layout is unchanged.
 */
type Fact = {
  id: string;
  titleI18nKey: string;
  detailI18nKey: string;
};

const FACTS: Fact[] = [
  { id: 'rateCards', titleI18nKey: 'marketing:stats.rateCards', detailI18nKey: 'marketing:stats.rateCardsDetail' },
  { id: 'invoiceAudit', titleI18nKey: 'marketing:stats.invoiceAudit', detailI18nKey: 'marketing:stats.invoiceAuditDetail' },
  { id: 'shipments', titleI18nKey: 'marketing:stats.shipments', detailI18nKey: 'marketing:stats.shipmentsDetail' },
  { id: 'access', titleI18nKey: 'marketing:stats.access', detailI18nKey: 'marketing:stats.accessDetail' },
];

export function StatsSection() {
  return (
    <div className="border-y border-border bg-background">
      <div className="container mx-auto py-12 md:py-16">
        <div className="text-center mb-8 md:mb-12">
          <h6 className="text-sm md:text-base text-muted-foreground">
            <Trans i18nKey="marketing:stats.subtitle" />
          </h6>
        </div>

        <div className="grid grid-cols-2 md:grid-cols-4 gap-8 md:gap-12">
          {FACTS.map((f) => (
            <div key={f.id} className="text-center" data-test={`stat-${f.id}`}>
              <div className="text-xl md:text-3xl font-bold text-foreground">
                <Trans i18nKey={f.titleI18nKey} />
              </div>
              <div className="text-sm text-muted-foreground mt-1">
                <Trans i18nKey={f.detailI18nKey} />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default StatsSection;
