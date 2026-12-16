'use client';

import { useState } from 'react';

import Link from 'next/link';

import type { LucideIcon } from 'lucide-react';
import {
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  Layers,
  Scale,
  Ship,
} from 'lucide-react';

import { Tabs, TabsContent, TabsList, TabsTrigger } from '@kit/ui/tabs';
import { Trans } from '@kit/ui/trans';

import {
  ComparisonScreen,
  InvoiceScreen,
  type MockScreen,
  ProductWindow,
  PurchaseOrderScreen,
  RateCardScreen,
  ShipmentScreen,
} from './product-mockups';

/**
 * The platform, module by module: the modules as tabs (the shared Tabs component), a short card for the chosen one, and
 * a picture of its screen in an app window. It changes only when the visitor picks a tab or an arrow: no timer, as the
 * design system allows motion only to show a state change. It shows only the web app's own modules.
 */
const MODULES: {
  id: MockScreen;
  icon: LucideIcon;
  Screen: () => React.ReactNode;
}[] = [
  { id: 'rateCards', icon: Layers, Screen: RateCardScreen },
  { id: 'comparison', icon: Scale, Screen: ComparisonScreen },
  { id: 'invoices', icon: FileCheck2, Screen: InvoiceScreen },
  { id: 'shipments', icon: Ship, Screen: ShipmentScreen },
  { id: 'purchaseOrders', icon: ClipboardList, Screen: PurchaseOrderScreen },
];

const ICON = { strokeWidth: 1.75, 'aria-hidden': true } as const;

export function ModuleTour() {
  const [index, setIndex] = useState(0);
  const current = MODULES[index]!;

  const go = (next: number) =>
    setIndex((next + MODULES.length) % MODULES.length);

  return (
    <Tabs
      value={current.id}
      onValueChange={(value) =>
        setIndex(
          Math.max(
            0,
            MODULES.findIndex((m) => m.id === value),
          ),
        )
      }
      className="border-border overflow-hidden rounded-[24px] border bg-[var(--surface)] shadow-[var(--elev-xl)]"
      data-test="landing-module-tour"
    >
      <div className="border-border flex items-center gap-3 border-b px-4 py-3">
        {/* the tabs scroll sideways on a narrow screen, with no visible scrollbar; the arrows and a swipe still move them */}
        <div className="min-w-0 flex-1 overflow-x-auto [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <TabsList
            aria-label="Trizel modules"
            className="h-auto gap-2 bg-transparent p-0"
          >
            {MODULES.map(({ id, icon: TabIcon }) => (
              <TabsTrigger
                key={id}
                value={id}
                data-test={`landing-tour-tab-${id}`}
                className="data-[state=active]:border-primary data-[state=active]:text-primary bg-muted text-muted-foreground hover:text-foreground gap-2 rounded-full border border-transparent px-4 py-2 text-[13px] transition-colors duration-150 ease-out data-[state=active]:bg-[var(--primary-wash)] data-[state=active]:shadow-none"
              >
                <TabIcon className="h-4 w-4" {...ICON} />
                <Trans i18nKey={`marketing:landing.mock.menu.${id}`} />
              </TabsTrigger>
            ))}
          </TabsList>
        </div>

        <div className="flex flex-none gap-2">
          {[
            { step: -1, label: 'Previous module', Arrow: ChevronLeft },
            { step: 1, label: 'Next module', Arrow: ChevronRight },
          ].map(({ step, label, Arrow }) => (
            <button
              key={label}
              type="button"
              aria-label={label}
              onClick={() => go(index + step)}
              className="border-border text-muted-foreground hover:border-primary hover:text-primary grid h-8 w-8 cursor-pointer place-items-center rounded-full border bg-[var(--surface)] transition-colors duration-150 ease-out"
            >
              <Arrow className="h-4 w-4" {...ICON} />
            </button>
          ))}
        </div>
      </div>

      {MODULES.map(({ id, icon: Icon, Screen }) => (
        <TabsContent key={id} value={id} className="mt-0">
          <div className="grid gap-6 p-4 lg:grid-cols-[300px_minmax(0,1fr)] lg:p-6">
            <div className="border-border flex flex-col rounded-[18px] border bg-[var(--surface)] p-6 shadow-[var(--elev-xs)]">
              <span className="grid h-11 w-11 place-items-center rounded-[12px] bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]">
                <Icon className="h-5 w-5" {...ICON} />
              </span>

              <h3 className="font-heading text-foreground mt-4 text-[22px] leading-tight font-bold tracking-tight">
                <Trans i18nKey={`marketing:landing.modules.${id}Title`} />
              </h3>

              <p className="text-muted-foreground mt-3 text-sm leading-relaxed">
                <Trans i18nKey={`marketing:landing.modules.${id}Body`} />
              </p>

              <div className="mt-auto pt-6">
                <Link
                  href="/contact"
                  data-test="landing-tour-demo"
                  className="inline-flex h-10 items-center gap-2 rounded-full bg-[var(--primary-solid)] px-6 text-sm font-semibold text-[var(--primary-solid-foreground)] transition-colors duration-150 ease-out hover:bg-[var(--primary-solid-hover)]"
                >
                  <Trans i18nKey="marketing:landing.getDemo" />
                </Link>
              </div>
            </div>

            {/* one height for every screen, so the tour does not jump when the tab changes */}
            <ProductWindow
              screen={id}
              className="shadow-[var(--elev-lg)]"
              bodyClassName="lg:h-[440px]"
            >
              <Screen />
            </ProductWindow>
          </div>
        </TabsContent>
      ))}

      <div className="border-border bg-muted text-muted-foreground flex items-center justify-between gap-4 border-t px-6 py-3 text-sm">
        <span>
          <Trans i18nKey="marketing:landing.tour.note" />
        </span>
        <span className="flex-none font-mono">
          {index + 1} / {MODULES.length}
        </span>
      </div>
    </Tabs>
  );
}
