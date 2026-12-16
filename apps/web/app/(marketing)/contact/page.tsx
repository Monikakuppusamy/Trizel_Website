import { Check } from 'lucide-react';

import { Trans } from '@kit/ui/trans';

import { PageCard } from '~/(marketing)/_components/page-card';
import { SitePageHeader } from '~/(marketing)/_components/site-page-header';
import { ContactForm } from '~/(marketing)/contact/_components/contact-form';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

export async function generateMetadata() {
  const { t } = await createI18nServerInstance();

  return {
    title: t('marketing:contact'),
  };
}

const POINTS = [
  'marketing:landing.pages.contactPoint1',
  'marketing:landing.pages.contactPoint2',
  'marketing:landing.pages.contactPoint3',
];

/** The contact page: what happens next on the left, the form in a flat panel on the right. */
async function ContactPage() {
  const { t } = await createI18nServerInstance();

  return (
    <div>
      <SitePageHeader
        eyebrow={t('marketing:landing.pages.contactEyebrow')}
        title={t(`marketing:contact`)}
        subtitle={t(`marketing:contactDescription`)}
      />

      <section className="mx-auto grid w-full max-w-6xl gap-8 px-6 pt-4 pb-16 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)] lg:items-center lg:gap-16">
        <div>
          <h2 className="font-heading text-foreground text-xl font-semibold">
            <Trans i18nKey={'marketing:contactHeading'} />
          </h2>

          <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
            <Trans i18nKey={'marketing:contactSubheading'} />
          </p>

          <ul className="border-border mt-6 flex list-none flex-col border-t">
            {POINTS.map((key) => (
              <li
                key={key}
                className="border-border text-foreground flex items-start gap-3 border-b py-4 text-sm"
              >
                <Check
                  className="text-primary mt-0.5 h-4 w-4 flex-none"
                  strokeWidth={1.75}
                  aria-hidden
                />
                <span>
                  <Trans i18nKey={key} />
                </span>
              </li>
            ))}
          </ul>
        </div>

        <PageCard>
          <ContactForm />
        </PageCard>
      </section>
    </div>
  );
}

export default withI18n(ContactPage);
