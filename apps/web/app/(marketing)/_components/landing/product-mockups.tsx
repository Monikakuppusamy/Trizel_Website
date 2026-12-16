import type { LucideIcon } from 'lucide-react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  CircleAlert,
  ClipboardList,
  FileCheck2,
  Layers,
  LayoutDashboard,
  ListChecks,
  Plane,
  Ship,
  Truck,
  Upload,
  Users,
} from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import { Trans } from '@kit/ui/trans';

/**
 * Pictures of the Trizel web app, drawn for the landing page: an app window with the shipper menu as the app shows it
 * (team-account-navigation-enhanced.config.tsx), and the screens of the three modules.
 *
 * They are examples and say so. Every company, reference, date and amount on them is invented: the references use a
 * TRZ prefix that belongs to no carrier, and the companies (Bluewave Logistics, Asterly Home) are made up. Nothing inside
 * is a control.
 */
const ICON = { strokeWidth: 1.75, 'aria-hidden': true } as const;

export type MockScreen =
  | 'dashboard'
  | 'rateCards'
  | 'comparison'
  | 'invoices'
  | 'purchaseOrders'
  | 'shipments';

const MENU: { id: string; icon: LucideIcon; screen?: MockScreen }[] = [
  { id: 'dashboard', icon: LayoutDashboard, screen: 'dashboard' },
  { id: 'vendors', icon: Users },
  { id: 'rateCards', icon: Layers, screen: 'rateCards' },
  { id: 'invoices', icon: FileCheck2, screen: 'invoices' },
  { id: 'purchaseOrders', icon: ClipboardList, screen: 'purchaseOrders' },
  { id: 'shipments', icon: Ship, screen: 'shipments' },
  { id: 'tasks', icon: ListChecks },
];

/** An app window: the bar with the screen's name, the menu down the side, and the screen. */
export function ProductWindow({
  screen,
  children,
  className,
  bodyClassName,
}: {
  screen: MockScreen;
  children: React.ReactNode;
  className?: string;
  /** For the screen area, e.g. a fixed height so several windows line up. */
  bodyClassName?: string;
}) {
  return (
    <div
      className={cn(
        'border-border overflow-hidden rounded-[16px] border bg-[var(--surface)] text-left',
        className,
      )}
    >
      <div className="border-border bg-muted flex items-center gap-3 border-b px-4 py-3">
        <span className="flex gap-2" aria-hidden>
          <span className="bg-border h-2.5 w-2.5 rounded-full" />
          <span className="bg-border h-2.5 w-2.5 rounded-full" />
          <span className="bg-border h-2.5 w-2.5 rounded-full" />
        </span>
        <span className="border-border text-muted-foreground mx-auto rounded-full border bg-[var(--surface)] px-4 py-1 text-xs">
          Trizel · <Trans i18nKey={`marketing:landing.mock.menu.${screen}`} />
        </span>
        <span className="w-[42px]" aria-hidden />
      </div>

      <div
        className="pointer-events-none flex select-none"
        role="img"
        aria-label="Example screen"
      >
        <aside className="border-border hidden w-[180px] flex-none flex-col border-r bg-[var(--surface)] p-3 md:flex">
          <div className="border-border mb-3 flex items-center gap-2 rounded-lg border p-2">
            <span className="grid h-7 w-7 flex-none place-items-center rounded-md bg-[var(--primary-solid)] text-[11px] font-bold text-[var(--primary-solid-foreground)]">
              AH
            </span>
            <span className="min-w-0 leading-tight">
              <span className="text-foreground block truncate text-xs font-semibold">
                Asterly Home
              </span>
              <span className="text-muted-foreground block text-[11px]">
                <Trans i18nKey="marketing:landing.mock.menu.workspace" />
              </span>
            </span>
          </div>

          <div className="flex flex-col gap-1">
            {MENU.map(({ id, icon: Icon, screen: target }) => (
              <span
                key={id}
                className={cn(
                  'flex items-center gap-2 truncate rounded-lg px-2 py-2 text-[11px]',
                  target === screen ||
                    (screen === 'comparison' && target === 'rateCards')
                    ? 'text-primary bg-[var(--primary-wash)] font-semibold'
                    : 'text-muted-foreground',
                )}
              >
                <Icon className="h-3.5 w-3.5 flex-none" {...ICON} />
                <Trans i18nKey={`marketing:landing.mock.menu.${id}`} />
              </span>
            ))}
          </div>
        </aside>

        <div
          className={cn(
            'bg-background min-w-0 flex-1 p-4 md:p-6',
            bodyClassName,
          )}
        >
          {children}
        </div>
      </div>
    </div>
  );
}

/* ── shared pieces ───────────────────────────────────────────────────────────────────────────────────────────────── */

function ScreenHead({
  crumbKey,
  title,
  subtitle,
  right,
}: {
  crumbKey: string;
  title: string;
  subtitle?: React.ReactNode;
  right?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-muted-foreground text-[11px]">
          <Trans i18nKey={crumbKey} />
        </p>
        <p className="font-heading text-foreground mt-1 text-base leading-tight font-bold">
          {title}
        </p>
        {subtitle ? (
          <p className="text-muted-foreground mt-1 text-xs">{subtitle}</p>
        ) : null}
      </div>
      <div className="flex items-center gap-2">
        {right}
        <Badge variant="outline" className="text-[11px] uppercase">
          <Trans i18nKey="marketing:landing.example.label" />
        </Badge>
      </div>
    </div>
  );
}

function Stat({
  labelKey,
  value,
  unit,
  tone,
}: {
  labelKey: string;
  value: string;
  unit?: string;
  tone?: 'primary';
}) {
  return (
    <div className="border-border rounded-xl border bg-[var(--surface)] px-4 py-2">
      <p className="text-muted-foreground text-[11px]">
        <Trans i18nKey={labelKey} />
      </p>
      <p
        className={cn(
          'font-heading mt-1 text-sm leading-none font-bold sm:text-base',
          tone === 'primary' ? 'text-primary' : 'text-foreground',
        )}
      >
        <span className="font-mono">{value}</span>
        {unit ? (
          <span className="text-muted-foreground ml-1 hidden text-[11px] font-medium sm:inline">
            {unit}
          </span>
        ) : null}
      </p>
    </div>
  );
}

function FakeButton({
  children,
  primary,
}: {
  children: React.ReactNode;
  primary?: boolean;
}) {
  return (
    <span
      className={cn(
        'inline-flex h-8 items-center rounded-lg px-4 text-xs font-semibold',
        primary
          ? 'bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]'
          : 'border-border text-foreground border bg-[var(--surface)]',
      )}
    >
      {children}
    </span>
  );
}

/* ── Invoice Validation: an invoice checked line by line ─────────────────────────────────────────────────────────── */

type Outcome = 'matched' | 'overcharge' | 'unapproved' | 'fxMarkup';

const INVOICE_LINES: {
  id: string;
  agreed: string;
  billed: string;
  outcome: Outcome;
}[] = [
  {
    id: 'oceanFreight',
    agreed: '2,400.00',
    billed: '2,400.00',
    outcome: 'matched',
  },
  {
    id: 'terminalHandling',
    agreed: '300.00',
    billed: '350.00',
    outcome: 'overcharge',
  },
  { id: 'documentation', agreed: '', billed: '75.00', outcome: 'unapproved' },
  { id: 'exchangeRate', agreed: '1.50', billed: '1.56', outcome: 'fxMarkup' },
];

export function InvoiceScreen() {
  return (
    <div data-test="landing-audit-example">
      <ScreenHead
        crumbKey="marketing:landing.mock.menu.invoices"
        title="INV-0418 · Bluewave Logistics"
        subtitle={
          <>
            <Trans i18nKey="marketing:landing.mock.invoice.checkedAgainst" />{' '}
            <span className="font-mono">RC-0118</span>
          </>
        }
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        <Stat
          labelKey="marketing:landing.mock.invoice.billed"
          value="2,825.00"
          unit="USD"
        />
        <Stat
          labelKey="marketing:landing.mock.invoice.agreed"
          value="2,700.00"
          unit="USD"
        />
        <Stat
          labelKey="marketing:landing.mock.invoice.difference"
          value="+125.00"
          unit="USD"
        />
      </div>

      <div className="border-border overflow-hidden rounded-xl border bg-[var(--surface)]">
        <div className="border-border bg-muted text-muted-foreground grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 border-b px-4 py-2 text-[11px] font-medium sm:gap-6">
          <span>
            <Trans i18nKey="marketing:landing.example.charge" />
          </span>
          <span className="hidden w-16 text-right sm:block">
            <Trans i18nKey="marketing:landing.example.agreed" />
          </span>
          <span className="hidden w-16 text-right sm:block">
            <Trans i18nKey="marketing:landing.example.billed" />
          </span>
          <span className="w-[120px] text-right">
            <Trans i18nKey="marketing:landing.example.result" />
          </span>
        </div>

        {INVOICE_LINES.map((line) => {
          const matched = line.outcome === 'matched';

          return (
            <div
              key={line.id}
              className={cn(
                'border-border grid grid-cols-[1fr_auto_auto_auto] items-center gap-3 border-b px-4 py-2 text-xs last:border-b-0 sm:gap-6',
              )}
            >
              <span className="text-foreground flex min-w-0 items-center gap-2">
                <span
                  className={cn(
                    'h-1.5 w-1.5 flex-none rounded-full',
                    matched ? 'bg-primary' : 'bg-destructive',
                  )}
                  aria-hidden
                />
                <span className="sm:truncate">
                  <Trans
                    i18nKey={`marketing:landing.mock.invoice.${line.id}`}
                  />
                </span>
              </span>
              <span className="text-muted-foreground hidden w-16 text-right font-mono sm:block">
                {line.agreed || '—'}
              </span>
              <span className="text-foreground hidden w-16 text-right font-mono font-medium sm:block">
                {line.billed}
              </span>
              <span className="flex w-[120px] justify-end">
                {matched ? (
                  <Badge
                    variant="outline"
                    className="gap-1 text-[11px] whitespace-nowrap"
                  >
                    <CheckCircle2 className="h-3 w-3" {...ICON} />
                    <Trans i18nKey="marketing:landing.example.matched" />
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="gap-2 text-[11px] whitespace-nowrap"
                  >
                    <span
                      className="bg-destructive h-1.5 w-1.5 rounded-full"
                      aria-hidden
                    />
                    <Trans
                      i18nKey={`marketing:landing.example.${line.outcome}`}
                    />
                  </Badge>
                )}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
        <span className="text-muted-foreground text-[11px]">
          <Trans i18nKey="marketing:landing.example.summary" />
        </span>
        <span className="flex gap-2">
          <FakeButton>
            <Trans i18nKey="marketing:landing.example.dispute" />
          </FakeButton>
          <FakeButton primary>
            <Trans i18nKey="marketing:landing.example.approve" />
          </FakeButton>
        </span>
      </div>
    </div>
  );
}

/* ── Rate Cards: one card, its versions and its charges ────────────────────────────────────────────────── */

const RATE_LINES = [
  { id: 'oceanFreight', basis: 'perContainer', rate: '2,400.00' },
  { id: 'terminalHandling', basis: 'perContainer', rate: '300.00' },
  { id: 'billOfLading', basis: 'perShipment', rate: '60.00' },
  { id: 'bunker', basis: 'perContainer', rate: '175.00' },
] as const;

const VERSIONS = [
  // the oldest version is left out where the screen is narrow, so the row stays on one line
  { id: 'v1', periodKey: 'period1', wideOnly: true },
  { id: 'v2', periodKey: 'period2' },
  { id: 'v3', periodKey: 'period3', current: true },
] as const;

export function RateCardScreen() {
  return (
    <div data-test="landing-mock-rate-card">
      <ScreenHead
        crumbKey="marketing:landing.mock.menu.rateCards"
        title="RC-0118 · Bluewave Logistics"
        subtitle={
          <>
            <Trans i18nKey="marketing:landing.mock.lane.from" /> →{' '}
            <Trans i18nKey="marketing:landing.mock.lane.to" /> ·{' '}
            <Trans i18nKey="marketing:landing.mock.lane.equipment" />
          </>
        }
        right={
          <Badge variant="outline" className="gap-1 text-[11px] uppercase">
            <Check className="h-3 w-3" {...ICON} />
            <Trans i18nKey="marketing:landing.mock.rateCard.approved" />
          </Badge>
        }
      />

      <div className="mb-4 flex flex-wrap gap-2">
        {VERSIONS.map((version) => (
          <span
            key={version.id}
            className={cn(
              'items-center gap-2 rounded-lg border px-3 py-2 text-[11px] whitespace-nowrap',
              'wideOnly' in version ? 'hidden xl:flex' : 'flex',
              'current' in version
                ? 'border-primary text-primary bg-[var(--primary-wash)] font-semibold'
                : 'border-border text-muted-foreground bg-[var(--surface)]',
            )}
          >
            <span className="font-mono uppercase">{version.id}</span>
            <Trans
              i18nKey={`marketing:landing.mock.rateCard.${version.periodKey}`}
            />
          </span>
        ))}
      </div>

      <div className="border-border overflow-hidden rounded-xl border bg-[var(--surface)]">
        <div className="border-border bg-muted text-muted-foreground grid grid-cols-[1fr_auto_auto] gap-4 border-b px-4 py-2 text-[11px] font-medium">
          <span>
            <Trans i18nKey="marketing:landing.example.charge" />
          </span>
          <span className="hidden sm:block">
            <Trans i18nKey="marketing:landing.mock.rateCard.basis" />
          </span>
          <span className="w-20 text-right">
            <Trans i18nKey="marketing:landing.mock.rateCard.rate" />
          </span>
        </div>
        {RATE_LINES.map((line) => (
          <div
            key={line.id}
            className="border-border grid grid-cols-[1fr_auto_auto] items-center gap-4 border-b px-4 py-2 text-xs last:border-b-0"
          >
            <span className="text-foreground truncate">
              <Trans i18nKey={`marketing:landing.mock.invoice.${line.id}`} />
            </span>
            <span className="text-muted-foreground hidden rounded-md sm:block">
              <Trans
                i18nKey={`marketing:landing.mock.rateCard.${line.basis}`}
              />
            </span>
            <span className="text-foreground w-20 text-right font-mono font-medium">
              {line.rate}
            </span>
          </div>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-3">
        <span className="bg-muted text-foreground grid h-7 w-7 flex-none place-items-center rounded-md text-[11px] font-bold">
          MK
        </span>
        <span className="text-muted-foreground text-[11px]">
          <Trans i18nKey="marketing:landing.mock.rateCard.footer" />
        </span>
      </div>
    </div>
  );
}

/* ── Shipments: one house bill, where it is on its lane, and its milestones ──────────────────────────────────────── */

const MILESTONES = [
  { id: 'booking', date: '04 Nov', state: 'done' },
  { id: 'gateIn', date: '09 Nov', state: 'done' },
  { id: 'atd', date: '12 Nov', state: 'done' },
  { id: 'eta', date: '14 Dec', state: 'next' },
  { id: 'customsClearance', date: '—', state: 'later' },
  { id: 'targetDelivery', date: '20 Dec', state: 'later' },
] as const;

export function ShipmentScreen() {
  return (
    <div data-test="landing-mock-shipment">
      <ScreenHead
        crumbKey="marketing:landing.mock.menu.shipments"
        title="TRZ-HB-1893"
        right={
          <Badge
            variant="outline"
            className="border-primary text-primary gap-2 text-[11px] uppercase"
          >
            <span className="bg-primary h-1.5 w-1.5 rounded-full" aria-hidden />
            <Trans i18nKey="marketing:landing.flow.shipmentStatus" />
          </Badge>
        }
      />

      <Lane
        fromKey="marketing:landing.mock.lane.from"
        toKey="marketing:landing.mock.lane.to"
        progress={62}
        caption={<Trans i18nKey="marketing:landing.mock.shipment.route" />}
      />

      <div className="mb-4 grid grid-cols-3 gap-3">
        {[
          { key: 'mbl', value: 'TRZ-MB-0417' },
          { key: 'container', value: 'TRZU 1002453' },
          { key: 'po', value: 'PO-0042' },
        ].map(({ key, value }) => (
          <div
            key={key}
            className="border-border rounded-xl border bg-[var(--surface)] px-3 py-3"
          >
            <p className="text-muted-foreground text-[11px]">
              <Trans i18nKey={`marketing:landing.hierarchy.${key}`} />
            </p>
            <p className="text-foreground mt-1 truncate font-mono text-xs font-medium">
              {value}
            </p>
          </div>
        ))}
      </div>

      <div className="border-border rounded-xl border bg-[var(--surface)] p-4">
        <p className="text-foreground mb-3 text-xs font-semibold">
          <Trans i18nKey="marketing:landing.mock.shipment.milestones" />
        </p>

        <ol className="relative grid grid-cols-3 gap-y-4 sm:grid-cols-6">
          <span
            aria-hidden
            className="bg-border absolute top-[7px] right-[8%] left-[8%] hidden h-px sm:block"
          />
          {MILESTONES.map((milestone) => (
            <li
              key={milestone.id}
              className="relative flex flex-col items-center gap-2 text-center"
            >
              <span
                className={cn(
                  'grid h-4 w-4 place-items-center rounded-full border-2',
                  milestone.state === 'done' &&
                    'border-primary bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]',
                  milestone.state === 'next' &&
                    'border-primary bg-[var(--surface)]',
                  milestone.state === 'later' &&
                    'border-border bg-[var(--surface)]',
                )}
              >
                {milestone.state === 'done' ? (
                  <Check className="h-2.5 w-2.5" {...ICON} />
                ) : null}
              </span>
              <span
                className={cn(
                  'text-[11px] leading-tight',
                  milestone.state === 'later'
                    ? 'text-muted-foreground'
                    : 'text-foreground font-medium',
                )}
              >
                <Trans
                  i18nKey={`marketing:landing.mock.shipment.${milestone.id}`}
                />
              </span>
              <span className="text-muted-foreground font-mono text-[11px]">
                {milestone.date}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}

/* ── Rate Card Comparison: one lane across the vendors' approved cards, cheapest first ───────────────────────────── */

const C = 'marketing:landing.mock.comparison';

/** Totals in the workspace's base currency; each row's charges add up to its total. */
const COMPARISON_ROWS = [
  {
    vendor: 'Kestrel Freight',
    freight: '2,310.00',
    thc: '480.00',
    docs: '150.00',
    total: '2,940.00',
    share: 87,
  },
  {
    vendor: 'Bluewave Logistics',
    freight: '2,450.00',
    thc: '505.00',
    docs: '160.00',
    total: '3,115.00',
    share: 92,
  },
  {
    vendor: 'Harbourline Cargo',
    freight: '2,700.00',
    thc: '520.00',
    docs: '160.00',
    total: '3,380.00',
    share: 100,
  },
];

const COMPARISON_GRID =
  'grid grid-cols-[minmax(0,1.4fr)_repeat(3,minmax(0,0.8fr))_minmax(0,0.9fr)] gap-3';

export function ComparisonScreen() {
  return (
    <div data-test="landing-mock-comparison">
      <ScreenHead
        crumbKey={`${C}.crumb`}
        title="SHA → MEL · 40' HC · FCL"
        subtitle={<Trans i18nKey={`${C}.subtitle`} />}
      />

      <div className="border-border overflow-hidden rounded-xl border bg-[var(--surface)]">
        <div
          className={cn(
            COMPARISON_GRID,
            'text-muted-foreground border-border border-b px-4 py-2 text-[10px] font-semibold tracking-wide uppercase',
          )}
        >
          <span>
            <Trans i18nKey={`${C}.vendor`} />
          </span>
          <span className="text-right">
            <Trans i18nKey={`${C}.freight`} />
          </span>
          <span className="text-right">
            <Trans i18nKey={`${C}.thc`} />
          </span>
          <span className="text-right">
            <Trans i18nKey={`${C}.docs`} />
          </span>
          <span className="text-right">
            <Trans i18nKey={`${C}.total`} />
          </span>
        </div>

        {COMPARISON_ROWS.map((row, index) => (
          <div
            key={row.vendor}
            className={cn(
              'border-border border-b px-4 py-3 text-xs last:border-b-0',
              index === 0 && 'bg-[var(--primary-wash)]',
            )}
          >
            <div className={cn(COMPARISON_GRID, 'items-center')}>
              <span className="flex min-w-0 items-center gap-2">
                <span className="text-foreground truncate font-medium">
                  {row.vendor}
                </span>
                {index === 0 ? (
                  <span className="text-primary rounded-full border border-current px-2 text-[10px] leading-[18px] font-semibold whitespace-nowrap">
                    <Trans i18nKey={`${C}.cheapest`} />
                  </span>
                ) : null}
              </span>
              <span className="text-muted-foreground text-right font-mono">
                {row.freight}
              </span>
              <span className="text-muted-foreground text-right font-mono">
                {row.thc}
              </span>
              <span className="text-muted-foreground text-right font-mono">
                {row.docs}
              </span>
              <span
                className={cn(
                  'text-right font-mono font-semibold',
                  index === 0 ? 'text-primary' : 'text-foreground',
                )}
              >
                {row.total}
              </span>
            </div>
            {/* each total against the dearest, so the gap reads at a glance */}
            <span className="bg-border mt-2 block h-1 rounded-full" aria-hidden>
              <span
                className={cn(
                  'block h-1 rounded-full',
                  index === 0 ? 'bg-primary' : 'bg-muted-foreground',
                )}
                style={{ width: `${row.share}%` }}
              />
            </span>
          </div>
        ))}
      </div>

      <p className="text-muted-foreground mt-3 text-[11px]">
        <Trans i18nKey={`${C}.footer`} />
      </p>
    </div>
  );
}

/* ── Purchase Orders: the list by status, and the last bulk upload ──────────────────────────────────────────────── */

const P = 'marketing:landing.mock.purchaseOrders';

const PO_COUNTS = [
  { id: 'draft', value: '6' },
  { id: 'active', value: '41' },
  { id: 'shipped', value: '63' },
  { id: 'closed', value: '18' },
];

const PO_ROWS: {
  po: string;
  store: string;
  type: 'exChina' | 'localPick';
  lines: number;
  status: 'draft' | 'active' | 'shipped' | 'closed';
}[] = [
  { po: 'PO-7733', store: 'Sydney CBD', type: 'exChina', lines: 24, status: 'active' },
  { po: 'PO-7731', store: 'Perth', type: 'exChina', lines: 18, status: 'shipped' },
  {
    po: 'PO-7724',
    store: 'Melbourne Central',
    type: 'localPick',
    lines: 9,
    status: 'shipped',
  },
  { po: 'PO-7720', store: 'Brisbane', type: 'exChina', lines: 31, status: 'active' },
  { po: 'PO-7716', store: 'Adelaide', type: 'localPick', lines: 6, status: 'draft' },
];

const PO_GRID =
  'grid grid-cols-[minmax(0,0.9fr)_minmax(0,1.3fr)_minmax(0,0.9fr)_minmax(0,0.5fr)_auto] gap-3';

export function PurchaseOrderScreen() {
  return (
    <div data-test="landing-mock-purchase-orders">
      <ScreenHead
        crumbKey={`${P}.crumb`}
        title="Asterly Home"
        subtitle={<Trans i18nKey={`${P}.subtitle`} />}
        right={
          <FakeButton primary>
            <Trans i18nKey={`${P}.upload`} />
          </FakeButton>
        }
      />

      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {PO_COUNTS.map((count) => (
          <Stat
            key={count.id}
            labelKey={`${P}.${count.id}`}
            value={count.value}
            tone={count.id === 'active' ? 'primary' : undefined}
          />
        ))}
      </div>

      <div className="border-border overflow-hidden rounded-xl border bg-[var(--surface)]">
        <div
          className={cn(
            PO_GRID,
            'text-muted-foreground border-border border-b px-4 py-2 text-[10px] font-semibold tracking-wide uppercase',
          )}
        >
          <span>
            <Trans i18nKey={`${P}.colPo`} />
          </span>
          <span>
            <Trans i18nKey={`${P}.colStore`} />
          </span>
          <span>
            <Trans i18nKey={`${P}.colType`} />
          </span>
          <span className="text-right">
            <Trans i18nKey={`${P}.colLines`} />
          </span>
          <span className="text-right">
            <Trans i18nKey={`${P}.colStatus`} />
          </span>
        </div>

        {PO_ROWS.map((row) => (
          <div
            key={row.po}
            className={cn(
              PO_GRID,
              'border-border items-center border-b px-4 py-2 text-xs last:border-b-0',
            )}
          >
            <span className="text-foreground font-mono font-medium">{row.po}</span>
            <span className="text-muted-foreground truncate">{row.store}</span>
            <span className="text-muted-foreground truncate">
              <Trans i18nKey={`${P}.${row.type}`} />
            </span>
            <span className="text-muted-foreground text-right font-mono">
              {row.lines}
            </span>
            <span
              className={cn(
                'rounded-full px-2 py-0.5 text-right text-[10px] font-semibold whitespace-nowrap',
                row.status === 'active' && 'text-primary bg-[var(--primary-wash)]',
                row.status === 'shipped' && 'bg-[var(--ok-wash)] text-[var(--ok-ink)]',
                (row.status === 'draft' || row.status === 'closed') &&
                  'bg-muted text-muted-foreground',
              )}
            >
              <Trans i18nKey={`${P}.${row.status}`} />
            </span>
          </div>
        ))}
      </div>

      <p className="text-muted-foreground mt-3 flex items-center gap-2 text-[11px]">
        <Upload className="h-3.5 w-3.5 flex-none" {...ICON} />
        <Trans i18nKey={`${P}.uploadNote`} />
      </p>
    </div>
  );
}

/* ── Dashboard: the workspace at a glance, laid out as the front door's control tower ────────────────────────────── */

const D = 'marketing:landing.mock.dashboard';

const DASHBOARD_TILES: {
  id: string;
  value: string;
  accent?: 'primary' | 'warn';
}[] = [
  { id: 'invoicesMonth', value: '46' },
  { id: 'shipments', value: '8' },
  { id: 'review', value: '4', accent: 'primary' },
  { id: 'expiring', value: '2', accent: 'warn' },
];

/** Where every invoice is: the invoice statuses of docs/business/03-invoice-audit.md, in order. */
const INVOICE_STAGES = [
  { id: 'received', value: '6', share: 10 },
  { id: 'reading', value: '4', share: 7 },
  { id: 'clean', value: '18', share: 30 },
  { id: 'discrepancy', value: '3', share: 5 },
  { id: 'closed', value: '30', share: 48 },
];

const MOVING_SHIPMENTS: {
  ref: string;
  mode: 'ocean' | 'air' | 'road';
  from: string;
  to: string;
  po: string;
  status: string;
  done?: boolean;
}[] = [
  {
    ref: 'TRZ-HB-1893',
    mode: 'ocean',
    from: 'SHA',
    to: 'MEL',
    po: 'PO-7720',
    status: 'onWater',
  },
  {
    ref: 'TRZ-HA-2041',
    mode: 'air',
    from: 'HKG',
    to: 'PER',
    po: 'PO-7731',
    status: 'departed',
  },
  {
    ref: 'TRZ-HB-1907',
    mode: 'ocean',
    from: 'NGB',
    to: 'SYD',
    po: 'PO-7724',
    status: 'gateIn',
  },
  {
    ref: 'TRZ-HR-0388',
    mode: 'road',
    from: 'MEL',
    to: 'SYD',
    po: 'PO-7718',
    status: 'delivered',
    done: true,
  },
  {
    ref: 'TRZ-HB-1911',
    mode: 'ocean',
    from: 'PUS',
    to: 'BNE',
    po: 'PO-7733',
    status: 'customs',
  },
];

const MODE_ICON = { ocean: Ship, air: Plane, road: Truck } as const;

const DECISIONS: {
  id: 'One' | 'Two' | 'Three';
  reference: string;
  icon: LucideIcon;
  warn?: boolean;
}[] = [
  {
    id: 'One',
    reference: 'INV-0418 · Bluewave Logistics',
    icon: CircleAlert,
    warn: true,
  },
  { id: 'Two', reference: 'Bluewave Logistics · SHA → MEL', icon: CalendarClock },
  { id: 'Three', reference: 'TRZ-HB-1911 · Kestrel Freight', icon: ClipboardList },
];

const STAGE_GRID =
  'grid grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,0.8fr)_auto] gap-3';

function PanelTitle({ titleKey, count }: { titleKey: string; count: string }) {
  return (
    <p className="text-foreground flex items-center gap-2 text-xs font-semibold">
      <Trans i18nKey={titleKey} />
      <span className="text-primary rounded-full bg-[var(--primary-wash)] px-2 font-mono text-[10px] leading-[18px]">
        {count}
      </span>
    </p>
  );
}

export function DashboardScreen() {
  return (
    <div data-test="landing-mock-dashboard">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-muted-foreground text-[11px]">
            Asterly Home ›{' '}
            <span className="text-foreground font-medium">
              <Trans i18nKey={`${D}.crumb`} />
            </span>
          </p>
          <p className="font-heading text-foreground mt-1 text-lg leading-tight font-bold">
            <Trans i18nKey={`${D}.title`} />
          </p>
          <p className="text-muted-foreground mt-1 text-xs">
            <b className="text-foreground font-semibold">
              <Trans i18nKey={`${D}.needYou`} />
            </b>{' '}
            <Trans i18nKey={`${D}.subtitle`} />
          </p>
        </div>
        <Badge variant="outline" className="text-[11px] uppercase">
          <Trans i18nKey="marketing:landing.example.label" />
        </Badge>
      </div>

      {/* the four tiles; the two that ask for attention carry a coloured top edge, as the control tower's do */}
      <div className="mb-3 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {DASHBOARD_TILES.map((tile) => (
          <div
            key={tile.id}
            className={cn(
              'border-border rounded-xl border bg-[var(--surface)] px-4 py-3',
              tile.accent === 'primary' && 'border-t-primary border-t-2',
              tile.accent === 'warn' && 'border-t-2 border-t-[var(--warn-ink)]',
            )}
          >
            <p className="text-muted-foreground text-[11px]">
              <Trans i18nKey={`${D}.${tile.id}`} />
            </p>
            <p
              className={cn(
                'font-heading mt-1 font-mono text-xl leading-none font-bold',
                tile.accent === 'primary' && 'text-primary',
                tile.accent === 'warn' && 'text-[var(--warn-ink)]',
                !tile.accent && 'text-foreground',
              )}
            >
              {tile.value}
            </p>
          </div>
        ))}
      </div>

      {/* where every invoice is: the statuses in order, and one bar split by their share */}
      <div className="border-border mb-3 rounded-xl border bg-[var(--surface)] p-4">
        <PanelTitle titleKey={`${D}.pipelineTitle`} count="61" />
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {INVOICE_STAGES.map((stage) => (
            <div
              key={stage.id}
              className="border-border rounded-lg border px-3 py-2"
            >
              <p className="text-muted-foreground flex items-center gap-1.5 text-[11px]">
                <span
                  className={cn(
                    'h-1.5 w-1.5 rounded-full',
                    stage.id === 'discrepancy'
                      ? 'bg-[var(--warn-ink)]'
                      : 'bg-primary',
                  )}
                  aria-hidden
                />
                <Trans i18nKey={`${D}.${stage.id}`} />
              </p>
              <p className="font-heading text-foreground mt-1 font-mono text-base leading-none font-bold">
                {stage.value}
              </p>
              <p className="text-muted-foreground mt-1 truncate text-[10px]">
                <Trans i18nKey={`${D}.${stage.id}Note`} />
              </p>
            </div>
          ))}
        </div>
        <div className="mt-3 flex gap-1" aria-hidden>
          {INVOICE_STAGES.map((stage) => (
            <span
              key={stage.id}
              className={cn(
                'h-1 rounded-full',
                stage.id === 'discrepancy'
                  ? 'bg-[var(--warn-ink)]'
                  : 'bg-primary',
              )}
              style={{ width: `${stage.share}%` }}
            />
          ))}
        </div>
      </div>

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_260px]">
        {/* moving now: the shipments in transit, each with its route and the PO it carries */}
        <div className="border-border overflow-hidden rounded-xl border bg-[var(--surface)]">
          <div className="border-border flex items-center justify-between gap-3 border-b px-4 py-2">
            <PanelTitle titleKey={`${D}.movingTitle`} count="8" />
            <span className="hidden gap-1 sm:flex">
              {['all', 'ocean', 'air', 'road'].map((filter) => (
                <span
                  key={filter}
                  className={cn(
                    'rounded-md px-2 py-0.5 text-[10px]',
                    filter === 'all'
                      ? 'text-primary bg-[var(--primary-wash)] font-semibold'
                      : 'text-muted-foreground',
                  )}
                >
                  <Trans i18nKey={`${D}.${filter}`} />
                </span>
              ))}
            </span>
          </div>

          <div
            className={cn(
              STAGE_GRID,
              'text-muted-foreground border-border border-b px-4 py-1.5 text-[10px] font-semibold tracking-wide uppercase',
            )}
          >
            <span>
              <Trans i18nKey={`${D}.colShipment`} />
            </span>
            <span>
              <Trans i18nKey={`${D}.colRoute`} />
            </span>
            <span>
              <Trans i18nKey={`${D}.colPo`} />
            </span>
            <span className="text-right">
              <Trans i18nKey={`${D}.colStatus`} />
            </span>
          </div>

          {MOVING_SHIPMENTS.map((shipment) => {
            const ModeIcon = MODE_ICON[shipment.mode];

            return (
              <div
                key={shipment.ref}
                className={cn(
                  STAGE_GRID,
                  'border-border items-center border-b px-4 py-2 text-xs last:border-b-0',
                )}
              >
                <span className="flex min-w-0 items-center gap-2">
                  <span className="text-primary grid h-6 w-6 flex-none place-items-center rounded-md bg-[var(--primary-wash)]">
                    <ModeIcon className="h-3.5 w-3.5" {...ICON} />
                  </span>
                  <span className="text-foreground truncate font-mono font-medium">
                    {shipment.ref}
                  </span>
                </span>
                <span className="text-muted-foreground font-mono">
                  {shipment.from} → {shipment.to}
                </span>
                <span className="text-muted-foreground font-mono">
                  {shipment.po}
                </span>
                <span
                  className={cn(
                    'rounded-full px-2 py-0.5 text-right text-[10px] font-semibold whitespace-nowrap',
                    shipment.done
                      ? 'bg-[var(--ok-wash)] text-[var(--ok-ink)]'
                      : 'text-primary bg-[var(--primary-wash)]',
                  )}
                >
                  <Trans i18nKey={`${D}.${shipment.status}`} />
                </span>
              </div>
            );
          })}
        </div>

        {/* needs a decision: only the exceptions, each with what to do */}
        <div className="flex flex-col gap-2">
          <PanelTitle titleKey={`${D}.decisionTitle`} count="4" />
          {DECISIONS.map(({ id, reference, icon: Icon, warn }) => (
            <div
              key={id}
              className="border-border rounded-xl border bg-[var(--surface)] px-3 py-2"
            >
              <p
                className={cn(
                  'flex items-center gap-1.5 text-xs font-semibold',
                  warn ? 'text-[var(--warn-ink)]' : 'text-foreground',
                )}
              >
                <Icon className="h-3.5 w-3.5 flex-none" {...ICON} />
                <Trans i18nKey={`${D}.decision${id}Title`} />
              </p>
              <p className="text-foreground mt-1 truncate font-mono text-[11px]">
                {reference}
              </p>
              <p className="text-muted-foreground mt-0.5 text-[11px] leading-snug">
                <Trans i18nKey={`${D}.decision${id}Body`} />
              </p>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

/** A lane drawn as a line between two ports; with `progress`, the shipment's place on it. */
function Lane({
  fromKey,
  toKey,
  progress,
  caption,
}: {
  fromKey: string;
  toKey: string;
  progress?: number;
  caption: React.ReactNode;
}) {
  return (
    <div className="border-border mb-4 rounded-xl border bg-[var(--surface)] px-4 py-4">
      <div className="flex items-center gap-3">
        <span className="text-foreground text-xs font-semibold whitespace-nowrap">
          <Trans i18nKey={fromKey} />
        </span>
        <span className="relative flex-1">
          <span className="bg-border block h-[3px] rounded-md" />
          {progress !== undefined ? (
            <>
              <span
                className="bg-primary absolute top-0 left-0 block h-[3px] rounded-md"
                style={{ width: `${progress}%` }}
              />
              <span
                className="border-primary text-primary absolute top-1/2 grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 bg-[var(--surface)]"
                style={{ left: `${progress}%` }}
              >
                <Ship className="h-3.5 w-3.5" {...ICON} />
              </span>
            </>
          ) : (
            <span className="border-border text-primary absolute top-1/2 left-1/2 grid h-7 w-7 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border bg-[var(--surface)]">
              <Ship className="h-3.5 w-3.5" {...ICON} />
            </span>
          )}
        </span>
        <span className="text-foreground text-xs font-semibold whitespace-nowrap">
          <Trans i18nKey={toKey} />
        </span>
      </div>
      <p className="text-muted-foreground mt-3 text-center text-[11px]">
        {caption}
      </p>
    </div>
  );
}
