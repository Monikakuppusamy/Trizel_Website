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

interface SubscriptionRequestApprovedProps {
  recipientName?: string;
  planName: string;
  planPrice: number;
  billingInterval: 'month' | 'year';
  accountName: string;
  approvalNotes?: string;
  billingPageUrl: string;
  language?: string;
}

export async function renderSubscriptionRequestApprovedEmail(
  props: SubscriptionRequestApprovedProps,
) {
  const namespace = 'subscription_request_approved';

  const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = t(`${namespace}:subject`);

  const previewText = t(`${namespace}:previewText`, {
    planName: props.planName,
  });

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
                      d="M5 13l4 4L19 7"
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
                {t(`${namespace}:approved`, {
                  accountName: props.accountName,
                  planName: props.planName,
                })}
              </Text>

              <Section className="my-6 rounded-lg border border-green-200 bg-green-50 p-6">
                <Text className="mt-0 text-base font-semibold text-green-900">
                  {t(`${namespace}:approvedPlan`)}
                </Text>
                
                <Text className="mb-2 text-lg font-bold text-green-900">
                  {props.planName}
                </Text>
                
                <Text className="mb-0 text-sm text-green-800">
                  ${props.planPrice.toLocaleString()}{intervalText}
                </Text>
              </Section>

              {props.approvalNotes && (
                <Section className="my-6 rounded-lg bg-gray-100 p-4">
                  <Text className="mt-0 text-sm font-medium text-gray-700">
                    {t(`${namespace}:adminNotes`)}
                  </Text>
                  <Text className="mb-0 text-sm text-gray-600">
                    {props.approvalNotes}
                  </Text>
                </Section>
              )}

              <Section className="my-6 rounded-lg bg-blue-50 p-4">
                <Text className="mt-0 text-sm font-medium text-blue-900">
                  {t(`${namespace}:nextSteps`)}
                </Text>
                <Text className="mb-0 text-sm text-blue-800">
                  {t(`${namespace}:activationInfo`)}
                </Text>
              </Section>

              <Container className="text-center">
                <CtaButton href={props.billingPageUrl}>
                  {t(`${namespace}:viewBilling`)}
                </CtaButton>
              </Container>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:questions`)}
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