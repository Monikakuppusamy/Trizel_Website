import Image from 'next/image';
import Link from 'next/link';

import { Trans } from '@kit/ui/trans';

import appConfig from '~/config/app.config';

/**
 * The public site's footer, laid out as the Trizel front door's: the logo and the name line, the About and Legal
 * links, and the copyright line. It is dark navy in light and in dark alike, with a line above it. The links are the
 * ones this footer has always had. Its colours are the --footer-* variables MarketingTheme sets from the dark brand
 * tokens for both appearances.
 */
const SECTIONS = [
  {
    heading: 'marketing:about',
    links: [
      { href: '/blog', label: 'marketing:blog' },
      { href: '/contact', label: 'marketing:contact' },
    ],
  },
  {
    heading: 'marketing:legal',
    links: [
      { href: '/terms-of-service', label: 'marketing:termsOfService' },
      { href: '/privacy-policy', label: 'marketing:privacyPolicy' },
      { href: '/cookie-policy', label: 'marketing:cookiePolicy' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer
      className="border-t border-[var(--footer-line)] bg-[var(--footer-background)] text-[var(--footer-muted)]"
      data-test="site-footer"
    >
      <div className="mx-auto max-w-6xl px-6 pt-16 pb-8">
        <div className="grid gap-8 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr]">
          <div>
            <Link href="/" aria-label={appConfig.name}>
              <Image
                src="/images/trizel-logo.svg"
                alt={appConfig.name}
                width={130}
                height={35}
                className="h-8 w-auto"
              />
            </Link>
            <p className="mt-4 max-w-[38ch] text-sm leading-relaxed">
              <Trans i18nKey="marketing:footerDescription" />
            </p>
          </div>

          {SECTIONS.map((section) => (
            <nav key={section.heading}>
              <h3 className="text-[13px] font-semibold text-[var(--footer-foreground)]">
                <Trans i18nKey={section.heading} />
              </h3>
              <ul className="mt-4 flex list-none flex-col gap-3">
                {section.links.map((link) => (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      className="text-sm no-underline transition-colors duration-150 ease-out hover:text-[var(--footer-foreground)]"
                    >
                      <Trans i18nKey={link.label} />
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-16 flex flex-wrap items-center justify-between gap-3 border-t border-[var(--footer-line)] pt-6 text-xs">
          <span>
            <Trans
              i18nKey="marketing:copyright"
              values={{
                product: appConfig.name,
                year: new Date().getFullYear(),
              }}
            />
          </span>
          <span>
            A product of{' '}
            <a
              href="https://www.malvinscm.com"
              target="_blank"
              rel="noopener noreferrer"
              className="font-semibold text-[var(--footer-foreground)] no-underline hover:underline"
            >
              Malvin SCM
            </a>
          </span>
        </div>
      </div>
    </footer>
  );
}
