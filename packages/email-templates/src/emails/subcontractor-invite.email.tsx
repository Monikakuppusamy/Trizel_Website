import {
  Body,
  Column,
  Head,
  Hr,
  Html,
  Img,
  Link,
  Preview,
  Row,
  Section,
  Tailwind,
  Text,
  render,
} from '@react-email/components';

import { BodyStyle } from '../components/body-style';
import { EmailContent } from '../components/content';
import { CtaButton } from '../components/cta-button';
import { EmailFooter } from '../components/footer';
import { EmailHeader } from '../components/header';
import { EmailHeading } from '../components/heading';
import { EmailWrapper } from '../components/wrapper';
import { initializeEmailI18n } from '../lib/i18n';

interface Props {
  lspName: string;
  lspLogo?: string;
  inviter: string | undefined;
  invitedCompanyEmail: string;
  message?: string;
  markup?: {
    percentage: number;
    type: 'percentage' | 'fixed';
  };
  link: string;
  productName: string;
  language?: string;
}

export async function renderSubcontractorInviteEmail(props: Props) {
  const namespace = 'subcontractor-invite-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const previewText = `${props.lspName} invites you to become their subcontractor on ${props.productName}`;
  const subject = t(`${namespace}:subject`, { lspName: props.lspName });

  const heading = t(`${namespace}:heading`, {
    lspName: props.lspName,
    productName: props.productName,
  });

  const hello = t(`${namespace}:hello`, {
    invitedCompanyEmail: props.invitedCompanyEmail,
  });

  const mainText = t(`${namespace}:mainText`, {
    inviter: props.inviter,
    lspName: props.lspName,
    productName: props.productName,
  });

  const joinAsSubcontractor = t(`${namespace}:joinAsSubcontractor`, {
    lspName: props.lspName,
  });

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
              <EmailHeading>{heading}</EmailHeading>
            </EmailHeader>

            <EmailContent>
              <Text className="text-[16px] leading-[24px] text-[#242424]">
                {hello}
              </Text>

              <Text
                className="text-[16px] leading-[24px] text-[#242424]"
                dangerouslySetInnerHTML={{ __html: mainText }}
              />

              {props.message && (
                <Section className="bg-gray-50 rounded-lg p-4 my-4">
                  <Text className="text-[14px] leading-[20px] text-[#525252] font-semibold">
                    Personal Message:
                  </Text>
                  <Text className="text-[14px] leading-[20px] text-[#525252] italic">
                    &quot;{props.message}&quot;
                  </Text>
                </Section>
              )}

              {props.markup && (
                <Section className="bg-blue-50 rounded-lg p-4 my-4">
                  <Text className="text-[14px] leading-[20px] text-[#242424] font-semibold">
                    Partnership Terms:
                  </Text>
                  <Text className="text-[14px] leading-[20px] text-[#525252]">
                    Your agreed markup rate: {props.markup.type === 'percentage' 
                      ? `${props.markup.percentage}%`
                      : `$${props.markup.percentage.toFixed(2)} per shipment`
                    }
                  </Text>
                </Section>
              )}

              {props.lspLogo && (
                <Section>
                  <Row>
                    <Column align="center">
                      <Img
                        className="rounded-full"
                        src={props.lspLogo}
                        width="64"
                        height="64"
                      />
                    </Column>
                  </Row>
                </Section>
              )}

              <Section className="text-center mt-[32px] mb-[32px]">
                <CtaButton href={props.link}>{joinAsSubcontractor}</CtaButton>
              </Section>

              <Text className="text-[14px] leading-[24px] text-[#525252]">
                This invitation will expire in 7 days. If you have any questions,
                please contact {props.inviter}.
              </Text>

              <Hr className="border-[#cccccc] my-[26px]" />

              <Text className="text-[12px] leading-[16px] text-[#a8a8a8]">
                If you&apos;re having trouble clicking the button, copy and paste the
                URL below into your web browser:
              </Text>

              <Link
                href={props.link}
                className="text-[12px] leading-[16px] text-[#007bff] no-underline"
              >
                {props.link}
              </Link>
            </EmailContent>

            <EmailFooter />
          </EmailWrapper>
        </Body>
      </Tailwind>
    </Html>
  );

  return {
    html,
    subject,
  };
}