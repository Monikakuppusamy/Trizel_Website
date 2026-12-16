import {
  Body,
  Container,
  Head,
  Hr,
  Html,
  Link,
  Preview,
  Section,
  Tailwind,
  Text,
  render,
} from '@react-email/components';

import { BodyStyle } from '../components/body-style';
import { EmailContent } from '../components/content';
import { CtaButton } from '../components/cta-button';
import { TrizelFooter } from '../components/trizel-footer';
import { EmailHeader } from '../components/header';
import { EmailHeading } from '../components/heading';
import { EmailWrapper } from '../components/wrapper';
import { initializeEmailI18n } from '../lib/i18n';

interface Props {
  userEmail: string;
  userName?: string;
  teamName: string;
  role: string;
  dashboardLink: string;
  productName: string;
  language?: string;
}

export async function renderTeamWelcomeEmail(props: Props) {
  const namespace = 'team-welcome-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = t(`${namespace}:subject`, {
    teamName: props.teamName,
    productName: props.productName,
  });

  const previewText = `Welcome to ${props.teamName} on ${props.productName}`;

  const quickTips = [
    {
      icon: '📄',
      title: t(`${namespace}:tips.uploadInvoices.title`),
      description: t(`${namespace}:tips.uploadInvoices.description`),
    },
    {
      icon: '✅',
      title: t(`${namespace}:tips.validateInvoices.title`),
      description: t(`${namespace}:tips.validateInvoices.description`),
    },
    {
      icon: '🔍',
      title: t(`${namespace}:tips.reviewDiscrepancies.title`),
      description: t(`${namespace}:tips.reviewDiscrepancies.description`),
    },
    {
      icon: '📊',
      title: t(`${namespace}:tips.exportReports.title`),
      description: t(`${namespace}:tips.exportReports.description`),
    },
  ];

  const html = await render(
    <Html>
      <Head>
        <BodyStyle />
      </Head>

      <Preview>{previewText}</Preview>

      <Tailwind>
        <Body>
          <EmailWrapper>
            <EmailHeader>
              <EmailHeading>
                {t(`${namespace}:heading`, { productName: props.productName })}
              </EmailHeading>
            </EmailHeader>

            <EmailContent>
              <Text className="text-[16px] leading-[24px] text-[#242424]">
                {t(`${namespace}:hello`, {
                  userName: props.userName || props.userEmail,
                })}
              </Text>

              <Text className="text-[16px] leading-[24px] text-[#242424]">
                {t(`${namespace}:welcome`, {
                  teamName: props.teamName,
                  role: props.role,
                })}
              </Text>

              <Section className="mb-[32px] mt-[32px] text-center">
                <CtaButton href={props.dashboardLink}>
                  {t(`${namespace}:goToDashboard`)}
                </CtaButton>
              </Section>

              <Container className="my-8">
                <Text className="text-[18px] font-semibold text-[#242424] mb-4">
                  {t(`${namespace}:quickTipsTitle`)}
                </Text>

                {quickTips.map((tip, index) => (
                  <Container key={index} className="mb-4 p-4 bg-gray-50 rounded-lg">
                    <Text className="text-[24px] mb-2">{tip.icon}</Text>
                    <Text className="text-[16px] font-semibold text-[#242424] mb-1">
                      {tip.title}
                    </Text>
                    <Text className="text-[14px] text-gray-600 mt-1 mb-0">
                      {tip.description}
                    </Text>
                  </Container>
                ))}
              </Container>

              <Container className="bg-blue-50 border border-blue-200 rounded-lg p-4 my-6">
                <Text className="text-[16px] font-semibold text-blue-900 mb-2">
                  {t(`${namespace}:needHelp.title`)}
                </Text>
                <Text className="text-[14px] text-blue-800 mt-0">
                  {t(`${namespace}:needHelp.description`)}
                </Text>
                <Container className="mt-3">
                  <Link
                    href="https://docs.trizel.ai"
                    className="text-blue-600 no-underline mr-4"
                  >
                    📚 {t(`${namespace}:needHelp.documentation`)}
                  </Link>
                  <Link
                    href="mailto:support@trizel.ai"
                    className="text-blue-600 no-underline"
                  >
                    ✉️ {t(`${namespace}:needHelp.contactSupport`)}
                  </Link>
                </Container>
              </Container>

              <Hr className="mx-0 my-[26px] w-full border border-solid border-[#eaeaea]" />

              <Text className="text-[14px] text-gray-600">
                {t(`${namespace}:footer`, {
                  productName: props.productName,
                  teamName: props.teamName,
                })}
              </Text>
            </EmailContent>

            <TrizelFooter productName={props.productName} />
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