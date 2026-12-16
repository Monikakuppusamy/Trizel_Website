import { LegalDocument } from '~/(marketing)/(legal)/_components/legal-document';
import { SitePageHeader } from '~/(marketing)/_components/site-page-header';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

export async function generateMetadata() {
  const { t } = await createI18nServerInstance();

  return {
    title: t('marketing:termsOfService'),
  };
}

async function TermsOfServicePage() {
  const { t } = await createI18nServerInstance();

  return (
    <div>
      <SitePageHeader
        eyebrow={t('marketing:landing.pages.legalEyebrow')}
        title={t(`marketing:termsOfService`)}
        subtitle={t(`marketing:termsOfServiceDescription`)}
      />

      <LegalDocument>
        <p>Your terms of service content here</p>
      </LegalDocument>
    </div>
  );
}

export default withI18n(TermsOfServicePage);
