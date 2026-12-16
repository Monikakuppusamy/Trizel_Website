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

export async function renderPartnerInviteEmail(props: Props) {
  // Use subcontractor-invite-email namespace as fallback if partner one isn't found
  const namespace = 'partner-invite-email';
  
  let t: any;
  try {
    const result = await initializeEmailI18n({
      language: props.language,
      namespace,
    });
    t = result.t;
  } catch (error) {
    console.warn('Failed to load partner-invite-email translations, using subcontractor fallback');
    const result = await initializeEmailI18n({
      language: props.language,
      namespace: 'subcontractor-invite-email',
    });
    t = result.t;
  }

  const previewText = `${props.lspName} invites you to become their partner on ${props.productName}`;
  
  // Use the namespace that actually loaded
  const activeNamespace = 'subcontractor-invite-email';
  
  const subject = t(`${activeNamespace}:subject`, { lspName: props.lspName });

  const heading = t(`${activeNamespace}:heading`, {
    lspName: props.lspName,
    productName: props.productName,
  });

  const hello = t(`${activeNamespace}:hello`, {
    invitedCompanyEmail: props.invitedCompanyEmail,
  });

  const mainText = t(`${activeNamespace}:mainText`, {
    inviter: props.inviter,
    lspName: props.lspName,
    productName: props.productName,
  });

  const joinAsPartner = t(`${activeNamespace}:joinAsSubcontractor`, {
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
            <EmailHeader logoUrl={`${props.link.split('/join')[0]}/images/trizel-logo-lite.svg`}>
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
                <CtaButton href={props.link}>Accept Partnership Invitation</CtaButton>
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

            <EmailFooter productName={props.productName} />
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