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

interface SubscriptionRequestSubmittedEmailProps {
  recipientName?: string;
  planName: string;
  planPrice: number;
  billingInterval: 'month' | 'year';
  accountName: string;
  requestDate: string;
  language?: string;
}

export async function renderSubscriptionRequestSubmittedEmail(
  props: SubscriptionRequestSubmittedEmailProps,
) {
  const namespace = 'subscription_request_submitted';

  const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = t(`${namespace}:subject`, {
    productName,
  });

  const previewText = t(`${namespace}:previewText`, {
    planName: props.planName,
  });

  const interval = props.billingInterval === 'month' ? 'monthly' : 'annual';
  const intervalText = props.billingInterval === 'month' ? '/month' : '/year';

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
                {props.recipientName ? (
                  <>{t(`${namespace}:hello`, { name: props.recipientName })}</>
                ) : (
                  <>{t(`${namespace}:helloGeneric`)}</>
                )}
              </Text>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:requestReceived`, {
                  accountName: props.accountName,
                })}
              </Text>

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
                
                <Row className="border-b border-gray-100 pb-2 pt-2">
                  <Text className="text-sm text-gray-600">
                    <strong>{t(`${namespace}:billing`)}:</strong> {t(`${namespace}:${interval}`)}
                  </Text>
                </Row>
                
                <Row className="pt-2">
                  <Text className="text-sm text-gray-600">
                    <strong>{t(`${namespace}:submittedOn`)}:</strong> {new Date(props.requestDate).toLocaleDateString()}
                  </Text>
                </Row>
              </Section>

              <Section className="my-6 rounded-lg bg-blue-50 p-4">
                <Text className="mt-0 text-sm font-medium text-blue-900">
                  {t(`${namespace}:whatHappensNext`)}
                </Text>
                <Text className="mb-0 text-sm text-blue-800">
                  {t(`${namespace}:reviewProcess`)}
                </Text>
              </Section>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:questionsContact`)}
              </Text>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:regards`)}
                <br />
                {t(`${namespace}:team`, { productName })}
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