import Image from 'next/image';
import Link from 'next/link';

import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight,
  Building2,
  CalendarDays,
  Check,
  FileCheck2,
  History,
  KeyRound,
  Layers,
  Lock,
  Moon,
  Plane,
  ShieldCheck,
  Ship,
  Truck,
  Users,
  Warehouse,
} from 'lucide-react';

import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import { Trans } from '@kit/ui/trans';

import pathsConfig from '~/config/paths.config';
import { withI18n } from '~/lib/i18n/with-i18n';

import { ModuleTour } from './_components/landing/module-tour';
import {
  DashboardScreen,
  ProductWindow,
} from './_components/landing/product-mockups';

/**
 * The public landing page.
 *
 * Its layout, headings and buttons follow the Trizel front door (the domestic demo's landing page): a centred hero
 * with the product rising under it in an app window, the modules as cards, a module-by-module showcase, the two sides,
 * the steps on one line, and the "why" grid. It leaves out every domestic flow (the control tower, the desks, lorry
 * receipts, the driver app, GST finance). The pictures are the web app's own screens, drawn as examples.
 *
 * Every sentence is something the repository can evidence (TRZ-369): where the front door's words describe something
 * the web app does not do, this page says what it does instead. The copy is in public/locales/en/marketing.json under
 * `landing`, and app/(marketing)/CLAIMS.md records where each statement comes from.
 *
 * The buttons keep the earlier landing page's links: "Get started" to sign-up, "Schedule a demo" and "Get a demo" to
 * the contact page. The header and footer come from the marketing layout and are unchanged.
 */
const ICON = { strokeWidth: 1.75, 'aria-hidden': true } as const;

const MODULES: { id: string; icon: LucideIcon; chips: string[] }[] = [
  {
    id: 'rateCards',
    icon: Layers,
    chips: ['versions', 'approval', 'comparison'],
  },
  {
    id: 'invoices',
    icon: FileCheck2,
    chips: ['email', 'upload', 'lineByLine'],
  },
  { id: 'shipments', icon: Ship, chips: ['mbl', 'hbl', 'container', 'po'] },
];

/** The four modes on the hero's note (road, ocean, air, warehouse), drawn as the front door draws them. */
const MODES: { id: string; icon: LucideIcon }[] = [
  { id: 'road', icon: Truck },
  { id: 'ocean', icon: Ship },
  { id: 'air', icon: Plane },
  { id: 'warehouse', icon: Warehouse },
];

const SIDES: { id: string; icon: LucideIcon }[] = [
  { id: 'shippers', icon: Building2 },
  { id: 'lsps', icon: Truck },
];

const STEPS = ['step1', 'step2', 'step3', 'step4'];

const WHY: { id: string; icon: LucideIcon }[] = [
  { id: 'roles', icon: ShieldCheck },
  { id: 'separate', icon: Users },
  { id: 'mfa', icon: KeyRound },
  { id: 'tls', icon: Lock },
  { id: 'audit', icon: History },
  { id: 'theme', icon: Moon },
];

function Home() {
  return (
    <div className="bg-background flex flex-col overflow-x-clip">
      <Hero />
      <Modules />
      <Platform />
      <BothSides />
      <HowItWorks />
      <Why />
      <ClosingCallToAction />
      {/* last, so the maker line sits right above the footer */}
      <Maker />
    </div>
  );
}

export default withI18n(Home);

/* ── the hero: centred words, and the product itself rising underneath ───────────────────────────────────────────── */

function Hero() {
  return (
    <section className="relative" data-test="landing-hero">
      <div className="container mx-auto flex flex-col items-center pt-16 text-center lg:pt-24">
        <span className="border-border text-primary inline-flex items-center gap-2 rounded-full border bg-[var(--surface)] px-3 py-1 text-xs font-semibold shadow-[var(--elev-xs)]">
          <span className="bg-primary h-1.5 w-1.5 rounded-full" aria-hidden />
          <Trans i18nKey="marketing:landing.hero.eyebrow" />
        </span>

        <h1 className="font-heading text-foreground mt-8 text-[clamp(34px,4.2vw,76px)] leading-[1.1] font-bold tracking-[-0.035em]">
          <Trans i18nKey="marketing:landing.hero.titleLead" />
          <br />
          <span className="text-primary">
            <Trans i18nKey="marketing:landing.hero.titleAccent" />
          </span>
        </h1>

        <p className="text-muted-foreground mt-8 max-w-[72ch] text-lg leading-[1.75]">
          <Trans i18nKey="marketing:landing.hero.subtitle" />
        </p>

        <div className="mt-8">
          <CallToActionButtons />
        </div>

        <p className="text-muted-foreground mt-4 text-sm">
          <Trans i18nKey="marketing:landing.hero.note" />
        </p>

        {/* the product: the Dashboard in its window, as the front door draws its control tower: a 1180px frame with a
            blue glow above, the window cut off at the bottom and fading into the page (a mask, not a colour), and two
            notes hung off the window's edges, drifting as the front door's do (landing-float, marketing-theme.css). */}
        <div className="relative mt-16 w-full max-w-[1180px] lg:mt-24">
          <div className="border-border mask-b-from-78% rounded-t-[24px] border border-b-0 bg-[var(--surface)] p-2.5 pb-0 shadow-[var(--glow-hero)]">
            <ProductWindow
              screen="dashboard"
              className="rounded-b-none border-b-0"
              bodyClassName="h-[560px] overflow-hidden lg:h-[580px]"
            >
              <DashboardScreen />
            </ProductWindow>
          </div>

          <div className="landing-float absolute top-[440px] -left-8 z-10 hidden lg:block xl:-left-20">
            <HeroNote>
              <span className="flex -space-x-1">
                {MODES.map(({ id, icon: Icon }) => (
                  <span
                    key={id}
                    className="grid h-8 w-8 place-items-center rounded-full border-2 border-[var(--surface)] bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)]"
                  >
                    <Icon className="h-4 w-4" {...ICON} />
                  </span>
                ))}
              </span>
              <NoteText
                titleKey="marketing:landing.hero.noteOneTitle"
                bodyKey="marketing:landing.hero.noteOneBody"
              />
            </HeroNote>
          </div>

          <div className="landing-float landing-float-late absolute -top-7 -right-8 z-10 hidden lg:block">
            <HeroNote>
              <span className="grid h-8 w-8 place-items-center rounded-[10px] bg-[var(--ok-wash)] text-[var(--ok-ink)]">
                <Check className="h-4 w-4" {...ICON} />
              </span>
              <NoteText
                titleKey="marketing:landing.hero.noteTwoTitle"
                bodyKey="marketing:landing.hero.noteTwoBody"
              />
            </HeroNote>
          </div>
        </div>
      </div>
    </section>
  );
}

function HeroNote({ children }: { children: React.ReactNode }) {
  return (
    <div className="border-border flex items-center gap-3 rounded-[14px] border bg-[var(--surface)] py-3 pr-4 pl-3 shadow-[var(--elev-lg)]">
      {children}
    </div>
  );
}

function NoteText({
  titleKey,
  bodyKey,
}: {
  titleKey: string;
  bodyKey: string;
}) {
  return (
    <span className="text-left leading-tight whitespace-nowrap">
      <b className="text-foreground block text-xs font-semibold">
        <Trans i18nKey={titleKey} />
      </b>
      <span className="text-muted-foreground text-[11px]">
        <Trans i18nKey={bodyKey} />
      </span>
    </span>
  );
}

/* ── the modules ──────────────────────────────────────────────────────────────────────────────────────────────────── */

function Modules() {
  return (
    <section
      id="modules"
      className="border-border mx-auto w-full max-w-6xl scroll-mt-24 border-t px-6 pt-16"
      data-test="landing-modules"
    >
      <SectionHead
        eyebrowKey="marketing:landing.modules.eyebrow"
        titleKey="marketing:landing.modules.title"
        bodyKey="marketing:landing.modules.body"
      />

      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {MODULES.map(({ id, icon: Icon, chips }) => (
          <article
            key={id}
            className="group border-border hover:border-primary flex h-full flex-col rounded-[18px] border bg-[var(--surface)] p-6 transition-[color,background-color,border-color,box-shadow] duration-150 ease-out hover:shadow-[var(--elev-lg)]"
            data-test={`landing-module-${id}`}
          >
            <span className="text-primary grid h-12 w-12 place-items-center rounded-[14px] bg-[var(--primary-wash)] transition-colors duration-150 ease-out group-hover:bg-[var(--primary-solid)] group-hover:text-[var(--primary-solid-foreground)]">
              <Icon className="h-6 w-6" {...ICON} />
            </span>

            <h3 className="font-heading text-foreground mt-4 text-[20px] font-bold tracking-[-0.02em]">
              <Trans i18nKey={`marketing:landing.modules.${id}Title`} />
            </h3>

            <div className="mt-2 flex flex-wrap gap-2">
              {chips.map((chip) => (
                <Badge
                  key={chip}
                  variant="outline"
                  className="rounded-full text-[11px] uppercase"
                >
                  <Trans i18nKey={`marketing:landing.modules.chips.${chip}`} />
                </Badge>
              ))}
            </div>

            <p className="text-muted-foreground mt-3 mb-4 text-sm leading-relaxed">
              <Trans i18nKey={`marketing:landing.modules.${id}Body`} />
            </p>

            <CheckList
              className="border-border mt-auto border-t pt-4"
              keys={[1, 2, 3, 4].map(
                (n) => `marketing:landing.modules.${id}${n}`,
              )}
            />
          </article>
        ))}
      </div>
    </section>
  );
}

/* ── the platform, module by module ───────────────────────────────────────────────────────────────────────────────── */

function Platform() {
  return (
    <section
      id="platform"
      className="mx-auto w-full max-w-[1280px] scroll-mt-24 px-6 pt-16 pb-16"
      data-test="landing-tour"
    >
      <SectionHead
        eyebrowKey="marketing:landing.tour.eyebrow"
        titleKey="marketing:landing.tour.title"
        bodyKey="marketing:landing.tour.body"
        wide
      />
      <div className="mt-8">
        <ModuleTour />
      </div>
    </section>
  );
}

/* ── the two sides ────────────────────────────────────────────────────────────────────────────────────────────────── */

function BothSides() {
  return (
    <section
      id="sides"
      className="border-border scroll-mt-24 border-t bg-[var(--surface)] py-16"
      data-test="landing-sides"
    >
      <div className="mx-auto max-w-6xl px-6">
        <SectionHead
          eyebrowKey="marketing:landing.sides.eyebrow"
          titleKey="marketing:landing.sides.title"
        />

        <div className="mt-8 grid gap-6 md:grid-cols-2">
          {SIDES.map(({ id, icon: Icon }) => (
            <article
              key={id}
              className="group border-border bg-background hover:border-primary flex h-full flex-col rounded-[18px] border p-6 transition-[color,background-color,border-color,box-shadow] duration-150 ease-out hover:shadow-[var(--elev-lg)]"
              data-test={`landing-side-${id}`}
            >
              <span className="grid h-12 w-12 place-items-center rounded-[14px] bg-[var(--primary-solid)] text-[var(--primary-solid-foreground)] shadow-[var(--glow-tile)]">
                <Icon className="h-6 w-6" {...ICON} />
              </span>

              <p className="text-muted-foreground mt-6 text-[11px] font-semibold tracking-[0.08em] uppercase">
                <Trans i18nKey={`marketing:landing.sides.${id}Label`} />
              </p>
              <h3 className="font-heading text-foreground mt-2 text-[22px] font-bold tracking-[-0.02em]">
                <Trans i18nKey={`marketing:landing.sides.${id}Title`} />
              </h3>
              <p className="text-muted-foreground mt-3 mb-6 text-sm leading-relaxed">
                <Trans i18nKey={`marketing:landing.sides.${id}Body`} />
              </p>

              <CheckList
                className="border-border mt-auto border-t pt-6"
                keys={[1, 2, 3, 4].map(
                  (n) => `marketing:landing.sides.${id}${n}`,
                )}
              />
            </article>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── how it works: the steps on one line ──────────────────────────────────────────────────────────────────────────── */

function HowItWorks() {
  return (
    <section
      id="how"
      className="mx-auto w-full max-w-6xl scroll-mt-24 px-6 py-16"
      data-test="landing-how"
    >
      <SectionHead
        eyebrowKey="marketing:landing.how.eyebrow"
        titleKey="marketing:landing.how.title"
        bodyKey="marketing:landing.how.body"
      />

      <ol className="relative mt-8 grid gap-6 md:grid-cols-4 md:gap-3">
        {/* the line the steps hang on, from the first dot's centre to the last one's (four columns, 0.75rem gaps) */}
        <span
          aria-hidden
          className="bg-primary absolute top-[18px] left-[17px] h-[calc(100%-36px)] w-[3px] rounded-full md:left-[18px] md:h-[3px] md:w-[calc(3*((100%_-_2.25rem)/4_+_0.75rem))] md:-translate-y-1/2"
        />

        {STEPS.map((id, index) => (
          <li key={id} className="relative" data-test={`landing-${id}`}>
            <div className="flex gap-6 md:block">
              <span className="border-primary font-heading relative grid h-9 w-9 flex-none place-items-center rounded-full border-2 bg-[var(--primary-solid)] text-sm font-bold text-[var(--primary-solid-foreground)]">
                {index + 1}
              </span>
              <div className="min-w-0 pt-2 md:pt-0">
                <h3 className="font-heading text-foreground m-0 text-base font-bold md:mt-4">
                  <Trans i18nKey={`marketing:landing.how.${id}Title`} />
                </h3>
                <p className="text-primary mt-1 text-[11px] font-semibold tracking-[0.06em] uppercase">
                  <Trans i18nKey={`marketing:landing.how.${id}Label`} />
                </p>
                <p className="text-muted-foreground mt-2 text-[13px] leading-relaxed">
                  <Trans i18nKey={`marketing:landing.how.${id}Body`} />
                </p>
              </div>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ── why Trizel ───────────────────────────────────────────────────────────────────────────────────────────────────── */

function Why() {
  return (
    <section
      id="why"
      className="border-border scroll-mt-24 border-t py-16"
      data-test="landing-security"
    >
      <div className="mx-auto max-w-6xl px-6">
        <SectionHead
          eyebrowKey="marketing:landing.why.eyebrow"
          titleKey="marketing:landing.why.title"
          bodyKey="marketing:landing.why.body"
        />

        <div className="border-border bg-border mt-8 grid gap-px overflow-hidden rounded-[18px] border sm:grid-cols-2 lg:grid-cols-3">
          {WHY.map(({ id, icon: Icon }) => (
            <div
              key={id}
              className="group hover:bg-muted bg-[var(--surface)] p-6 transition-colors duration-150 ease-out"
            >
              <span className="text-primary grid h-11 w-11 place-items-center rounded-[12px] bg-[var(--primary-wash)] transition-colors duration-150 ease-out group-hover:bg-[var(--primary-solid)] group-hover:text-[var(--primary-solid-foreground)]">
                <Icon className="h-[22px] w-[22px]" {...ICON} />
              </span>
              <h3 className="font-heading text-foreground mt-4 text-lg font-bold">
                <Trans i18nKey={`marketing:landing.why.${id}Title`} />
              </h3>
              <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
                <Trans i18nKey={`marketing:landing.why.${id}Body`} />
              </p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ── who builds it, and the closing call to action ────────────────────────────────────────────────────────────────── */

function Maker() {
  return (
    <section className="border-border border-t" data-test="landing-maker">
      <div className="mx-auto flex max-w-6xl flex-col items-start gap-8 px-6 py-16 md:flex-row md:items-center md:justify-between">
        <div className="flex max-w-xl flex-col gap-2">
          <h2 className="font-heading text-foreground text-[28px] font-bold">
            <Trans i18nKey="marketing:landing.maker.title" />
          </h2>
          <p className="text-muted-foreground text-base">
            <Trans
              i18nKey="marketing:landing.maker.body"
              components={{
                Link: (
                  <a
                    href="https://www.malvinscm.com"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-primary underline-offset-4 hover:underline"
                  />
                ),
              }}
            />
          </p>
        </div>

        <a
          href="https://www.malvinscm.com"
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Malvin SCM"
        >
          <Image
            src="/images/malvin-scm-logo.svg"
            alt="Malvin SCM"
            width={300}
            height={113}
            className="h-auto w-[300px] max-w-full"
          />
        </a>
      </div>
    </section>
  );
}

function ClosingCallToAction() {
  return (
    <section
      className="border-border border-t bg-[var(--surface)]"
      data-test="landing-cta"
    >
      <div className="mx-auto flex max-w-6xl flex-col items-center gap-6 px-6 py-16 text-center md:py-16">
        <h2 className="font-heading text-foreground text-[clamp(28px,3.4vw,40px)] leading-[1.1] font-bold tracking-[-0.03em]">
          <Trans i18nKey="marketing:landing.cta.title" />
        </h2>
        <p className="text-muted-foreground max-w-2xl text-base leading-relaxed">
          <Trans i18nKey="marketing:landing.cta.body" />
        </p>
        <CallToActionButtons />
      </div>
    </section>
  );
}

/* ── small pieces ─────────────────────────────────────────────────────────────────────────────────────────────────── */

function SectionHead({
  eyebrowKey,
  titleKey,
  bodyKey,
  wide,
}: {
  eyebrowKey: string;
  titleKey: string;
  bodyKey?: string;
  wide?: boolean;
}) {
  return (
    <div
      className={cn(
        'mx-auto text-center',
        wide ? 'max-w-[980px]' : 'max-w-[720px]',
      )}
    >
      <p className="text-primary m-0 text-xs font-semibold tracking-[0.1em] uppercase">
        <Trans i18nKey={eyebrowKey} />
      </p>
      <h2 className="font-heading text-foreground mt-3 text-[clamp(28px,3.4vw,40px)] leading-[1.1] font-bold tracking-[-0.03em]">
        <Trans i18nKey={titleKey} />
      </h2>
      {bodyKey ? (
        <p className="text-muted-foreground mt-4 text-base leading-relaxed">
          <Trans i18nKey={bodyKey} />
        </p>
      ) : null}
    </div>
  );
}

function CheckList({
  keys,
  className,
}: {
  keys: string[];
  className?: string;
}) {
  return (
    <ul className={cn('flex list-none flex-col gap-2', className)}>
      {keys.map((key) => (
        <li
          key={key}
          className="text-foreground flex items-start gap-2 text-sm"
        >
          <span className="text-primary grid h-[18px] w-[18px] flex-none place-items-center rounded-full bg-[var(--primary-wash)]">
            <Check className="h-3 w-3" {...ICON} />
          </span>
          <span>
            <Trans i18nKey={key} />
          </span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The front door's two buttons, with the earlier landing page's links: "Get started" goes to sign-up (which says
 * Trizel is by invitation, TRZ-316), and "Schedule a demo" to the contact page.
 */
function CallToActionButtons() {
  return (
    <div className="flex flex-wrap items-center justify-center gap-4">
      <Link
        href={pathsConfig.auth.signUp}
        data-test="landing-get-started"
        className="focus-visible:outline-primary inline-flex h-12 items-center gap-2 rounded-xl bg-[var(--primary-solid)] px-6 text-base font-semibold text-[var(--primary-solid-foreground)] no-underline shadow-[var(--glow-button)] transition-colors duration-150 ease-out hover:bg-[var(--primary-solid-hover)] focus-visible:outline-2 focus-visible:outline-offset-2"
      >
        <Trans i18nKey="marketing:landing.getStarted" />
        <ArrowRight className="h-[18px] w-[18px]" {...ICON} />
      </Link>

      <Link
        href="/contact"
        data-test="landing-schedule-demo"
        className="border-border text-foreground hover:border-muted-foreground inline-flex h-12 items-center gap-2 rounded-xl border bg-[var(--surface)] px-6 text-base font-semibold no-underline shadow-[var(--elev-xs)] transition-colors duration-150 ease-out"
      >
        <CalendarDays className="text-primary h-[18px] w-[18px]" {...ICON} />
        <Trans i18nKey="marketing:landing.scheduleDemo" />
      </Link>
    </div>
  );
}
