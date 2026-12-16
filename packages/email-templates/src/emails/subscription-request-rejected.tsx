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

interface SubscriptionRequestRejectedProps {
  recipientName?: string;
  planName: string;
  accountName: string;
  rejectionReason?: string;
  contactEmail: string;
  language?: string;
}

export async function renderSubscriptionRequestRejectedEmail(
  props: SubscriptionRequestRejectedProps,
) {
  const namespace = 'subscription_request_rejected';

  const productName = process.env.NEXT_PUBLIC_PRODUCT_NAME || 'Trizel AI';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = t(`${namespace}:subject`);

  const previewText = t(`${namespace}:previewText`);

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
                <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-red-100">
                  <svg
                    className="h-8 w-8 text-red-600"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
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
                {t(`${namespace}:rejected`, {
                  accountName: props.accountName,
                  planName: props.planName,
                })}
              </Text>

              {props.rejectionReason && (
                <Section className="my-6 rounded-lg bg-red-50 p-4">
                  <Text className="mt-0 text-sm font-medium text-red-900">
                    {t(`${namespace}:reason`)}
                  </Text>
                  <Text className="mb-0 text-sm text-red-800">
                    {props.rejectionReason}
                  </Text>
                </Section>
              )}

              <Section className="my-6 rounded-lg bg-gray-100 p-4">
                <Text className="mt-0 text-sm font-medium text-gray-700">
                  {t(`${namespace}:whatNext`)}
                </Text>
                <Text className="mb-2 text-sm text-gray-600">
                  {t(`${namespace}:nextSteps`)}
                </Text>
                <ul className="mb-0 text-sm text-gray-600">
                  <li>{t(`${namespace}:step1`)}</li>
                  <li>{t(`${namespace}:step2`)}</li>
                  <li>{t(`${namespace}:step3`)}</li>
                </ul>
              </Section>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:contactSupport`, {
                  email: props.contactEmail,
                })}
              </Text>

              <Text className="text-sm/6 text-gray-600">
                {t(`${namespace}:apology`)}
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