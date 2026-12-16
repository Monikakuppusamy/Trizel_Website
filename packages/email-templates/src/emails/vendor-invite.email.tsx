import {
  Body,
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
import { EmailFooter } from '../components/footer';
import { EmailHeader } from '../components/header';
import { EmailHeading } from '../components/heading';
import { EmailWrapper } from '../components/wrapper';

interface Props {
  shipperName: string;
  vendorName: string;
  vendorEmail: string;
  message?: string | null;
  link: string;
  productName: string;
}

export async function renderVendorInviteEmail(props: Props) {
  const previewText = `${props.shipperName} invites you to become their vendor on ${props.productName}`;
  const subject = `Vendor Invitation from ${props.shipperName}`;

  const heading = `Join ${props.shipperName} as a Vendor`;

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
                Hello {props.vendorName},
              </Text>

              <Text className="text-[16px] leading-[24px] text-[#242424]">
                <strong>{props.shipperName}</strong> has invited you to join their vendor network on {props.productName}.
                As a vendor partner, you&apos;ll be able to:
              </Text>

              <Section className="my-4">
                <Text className="text-[14px] leading-[24px] text-[#525252] m-0">
                  • Submit competitive rate cards for approval
                </Text>
                <Text className="text-[14px] leading-[24px] text-[#525252] m-0">
                  • Receive shipment requests and RFQs
                </Text>
                <Text className="text-[14px] leading-[24px] text-[#525252] m-0">
                  • Track your performance metrics
                </Text>
                <Text className="text-[14px] leading-[24px] text-[#525252] m-0">
                  • Manage your business relationship efficiently
                </Text>
              </Section>

              {props.message && (
                <Section className="bg-gray-50 rounded-lg p-4 my-4">
                  <Text className="text-[14px] leading-[20px] text-[#525252] font-semibold">
                    Message from {props.shipperName}:
                  </Text>
                  <Text className="text-[14px] leading-[20px] text-[#525252] italic">
                    &quot;{props.message}&quot;
                  </Text>
                </Section>
              )}

              <Section className="text-center mt-[32px] mb-[32px]">
                <CtaButton href={props.link}>Accept Vendor Invitation</CtaButton>
              </Section>

              <Text className="text-[14px] leading-[24px] text-[#525252]">
                This invitation will expire in 30 days. If you have any questions,
                please contact {props.shipperName} directly.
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
