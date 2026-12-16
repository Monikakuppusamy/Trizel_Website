import {
  Body,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Row,
  Section,
  Tailwind,
  Text,
  render,
} from '@react-email/components';

import { BodyStyle } from '../components/body-style';
import { CtaButton } from '../components/cta-button';
import { EmailContent } from '../components/content';
import { EmailFooter } from '../components/footer';
import { EmailHeader } from '../components/header';
import { EmailHeading } from '../components/heading';
import { EmailWrapper } from '../components/wrapper';
import { initializeEmailI18n } from '../lib/i18n';

interface SubscriptionRequestAdminNotificationProps {
  accountName: string;
  accountType: 'shipper' | 'lsp';
  planName: string;
  planPrice: number;
  billingInterval: 'month' | 'year';
  requestedBy: string;
  requestedByEmail: string;
  requestDate: string;
  adminDashboardUrl: string;
  language?: string;
}

export async function renderSubscriptionRequestAdminNotificationEmail(
  props: SubscriptionRequestAdminNotificationProps,
) {
  const namespace = 'subscription_request_admin';

  const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = t(`${namespace}:subject`, {
    accountName: props.accountName,
  });

  const previewText = t(`${namespace}:previewText`, {
    accountName: props.accountName,
    planName: props.planName,
  });

  const intervalText = props.billingInterval === 'month' ? '/month' : '/year';
  const accountTypeDisplay = props.accountType === 'lsp' ? 'LSP' : 'Shipper';

  const html = await render(
    <Html>
      <Head>
        <BodyStyle />
      </Head>

      <Preview>{previewText}</Preview>

      <Tailwind>
        <Body className="mx-auto my-auto bg-gray-50 font-sans antialiased">
          <EmailWrapper>
            <EmailHeader />

            <EmailContent>
              <EmailHeading>
                {t(`${namespace}:heading`)}
              </EmailHeading>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:newRequest`)}
              </Text>

              <Section className="my-6 rounded-lg border border-gray-200 bg-white p-6">
                <Text className="mt-0 text-base font-semibold text-gray-900">
                  {t(`${namespace}:accountDetails`)}
                </Text>
                
                <Row className="border-b border-gray-100 pb-2">
                  <Text className="text-sm text-gray-600">
                    <strong>{t(`${namespace}:accountName`)}:</strong> {props.accountName}
                  </Text>
                </Row>
                
                <Row className="border-b border-gray-100 pb-2 pt-2">
                  <Text className="text-sm text-gray-600">
                    <strong>{t(`${namespace}:accountType`)}:</strong> {accountTypeDisplay}
                  </Text>
                </Row>
                
                <Row className="pb-2 pt-2">
                  <Text className="text-sm text-gray-600">
                    <strong>{t(`${namespace}:requestedBy`)}:</strong> {props.requestedBy} ({props.requestedByEmail})
                  </Text>
                </Row>
              </Section>

              <Section className="my-6 rounded-lg border border-gray-200 bg-white p-6">
                <Text className="mt-0 text-base font-semibold text-gray-900">
                  {t(`${namespace}:subscriptionDetails`)}
                </Text>
                
                <Row className="border-b border-gray-100 pb-2">
                  <Text className="text-sm text-gray-600">
                    <strong>{t(`${namespace}:plan`)}:</strong> {props.planName}
                  </Text>
                </Row>
                
                <Row className="border-b border-gray-100 pb-2 pt-2">
                  <Text className="text-sm text-gray-600">
                    <strong>{t(`${namespace}:price`)}:</strong> ${props.planPrice.toLocaleString()}{intervalText}
                  </Text>
                </Row>
                
                <Row className="pt-2">
                  <Text className="text-sm text-gray-600">
                    <strong>{t(`${namespace}:submittedOn`)}:</strong> {new Date(props.requestDate).toLocaleString()}
                  </Text>
                </Row>
              </Section>

              <Container className="text-center">
                <CtaButton href={props.adminDashboardUrl}>
                  {t(`${namespace}:reviewRequest`)}
                </CtaButton>
              </Container>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:reminder`)}
              </Text>
            </EmailContent>

            <EmailFooter>{productName}</EmailFooter>
          </EmailWrapper>
        </Body>
      </Tailwind>
    </Html>,
  );

  return {
    html,
    subject,
  };
}