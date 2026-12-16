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

interface SubscriptionActivatedProps {
  recipientName?: string;
  planName: string;
  planPrice: number;
  billingInterval: 'month' | 'year';
  accountName: string;
  subscriptionId: string;
  nextBillingDate: string;
  billingPageUrl: string;
  language?: string;
}

export async function renderSubscriptionActivatedEmail(
  props: SubscriptionActivatedProps,
) {
  const namespace = 'subscription_activated';

  const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = t(`${namespace}:subject`, {
    productName,
  });

  const previewText = t(`${namespace}:previewText`);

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
              <Section className="text-center">
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-green-100">
                  <svg
                    className="h-8 w-8 text-green-600"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                    />
                  </svg>
                </div>
                <EmailHeading>
                  {t(`${namespace}:heading`)}
                </EmailHeading>
              </Section>

              <Text className="text-sm/6 text-gray-600">
                {props.recipientName ? (
                  <>{t(`${namespace}:hello`, { name: props.recipientName })}</>
                ) : (
                  <>{t(`${namespace}:helloGeneric`)}</>
                )}
              </Text>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:activated`, {
                  accountName: props.accountName,
                  productName,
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
                    <strong>{t(`${namespace}:subscriptionId`)}:</strong> <code className="text-xs">{props.subscriptionId}</code>
                  </Text>
                </Row>
                
                <Row className="pt-2">
                  <Text className="text-sm text-gray-600">
                    <strong>{t(`${namespace}:nextBilling`)}:</strong> {new Date(props.nextBillingDate).toLocaleDateString()}
                  </Text>
                </Row>
              </Section>

              <Section className="my-6 rounded-lg bg-green-50 p-4">
                <Text className="mt-0 text-base font-semibold text-green-900">
                  {t(`${namespace}:featuresUnlocked`)}
                </Text>
                <Text className="mb-0 text-sm text-green-800">
                  {t(`${namespace}:accessInfo`, { planName: props.planName })}
                </Text>
              </Section>

              <Container className="text-center">
                <CtaButton href={props.billingPageUrl}>
                  {t(`${namespace}:manageBilling`)}
                </CtaButton>
              </Container>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:billingInfo`)}
              </Text>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:support`)}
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