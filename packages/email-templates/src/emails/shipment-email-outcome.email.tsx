import {
  Body,
  Container,
  Head,
  Heading,
  Hr,
  Html,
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
import { EmailWrapper } from '../components/wrapper';
import { initializeEmailI18n } from '../lib/i18n';

// NOTE: not using the shared EmailHeading component here — it hardcodes
// #1e3a8a text, which is the exact same color as EmailHeader's background,
// making the heading invisible when nested inside it (a pre-existing issue
// affecting several other templates too — see invite.email.tsx,
// invoice-approval.email.tsx, team-welcome.email.tsx). White text is the
// correct contrast against the header's dark blue.
function HeaderHeading(props: React.PropsWithChildren) {
  return (
    <Heading
      style={{
        margin: 0,
        padding: 0,
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
        fontSize: '22px',
        fontWeight: '600',
        color: '#ffffff',
        textAlign: 'center',
      }}
    >
      {props.children}
    </Heading>
  );
}

type OutcomeStatus = 'processed' | 'rejected' | 'failed';

interface Props {
  fileName: string;
  status: OutcomeStatus;
  /** Human-readable outcome line, e.g. "1 created, 1 updated, 2 row(s) skipped (errors)". */
  detail: string;
  /** Filename of the annotated results file attached to this email, if any. */
  attachmentFileName?: string;
  shipmentsLink: string;
  productName: string;
  language?: string;
}

const STATUS_STYLES: Record<
  OutcomeStatus,
  { badgeBg: string; badgeText: string; label: string }
> = {
  processed: {
    badgeBg: '#dcfce7',
    badgeText: '#166534',
    label: 'Processed',
  },
  rejected: {
    badgeBg: '#fef3c7',
    badgeText: '#92400e',
    label: 'Not Processed',
  },
  failed: {
    badgeBg: '#fee2e2',
    badgeText: '#991b1b',
    label: 'Failed',
  },
};

export async function renderShipmentEmailOutcomeEmail(props: Props) {
  const namespace = 'shipment-email-outcome-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const ok = props.status === 'processed';
  const statusStyle = STATUS_STYLES[props.status];

  const subject = ok
    ? t(`${namespace}:subjectProcessed`, { fileName: props.fileName })
    : t(`${namespace}:subjectNotProcessed`, { fileName: props.fileName });

  const previewText = subject;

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
              <HeaderHeading>
                {ok
                  ? t(`${namespace}:headingProcessed`)
                  : t(`${namespace}:headingNotProcessed`)}
              </HeaderHeading>
            </EmailHeader>

            <EmailContent>
              <Text className="text-[16px] leading-[24px] text-[#242424]">
                {ok
                  ? t(`${namespace}:introProcessed`)
                  : t(`${namespace}:introNotProcessed`)}
              </Text>

              <Container className="my-6 rounded-lg border border-gray-200 bg-gray-50 p-5">
                <Text className="my-0 text-[13px] font-semibold uppercase tracking-wide text-gray-500">
                  {t(`${namespace}:file`)}
                </Text>
                <Text className="my-1 text-[15px] font-medium text-gray-900">
                  {props.fileName}
                </Text>

                <Container className="my-3">
                  <span
                    style={{
                      display: 'inline-block',
                      padding: '4px 12px',
                      borderRadius: '9999px',
                      fontSize: '13px',
                      fontWeight: 600,
                      backgroundColor: statusStyle.badgeBg,
                      color: statusStyle.badgeText,
                    }}
                  >
                    {statusStyle.label}
                  </span>
                </Container>

                <Text className="my-0 text-[15px] leading-[22px] text-gray-800">
                  {props.detail}
                </Text>
              </Container>

              {props.attachmentFileName && (
                <Container className="my-6 rounded-lg border border-blue-200 bg-blue-50 p-4">
                  <Text className="my-0 text-[14px] font-semibold text-blue-900">
                    {t(`${namespace}:attachmentHeading`)}
                  </Text>
                  <Text className="my-1 text-[14px] leading-[22px] text-blue-900">
                    {t(`${namespace}:attachmentBody`, {
                      attachmentFileName: props.attachmentFileName,
                    })}
                  </Text>
                </Container>
              )}

              <Section className="mt-[32px] mb-[16px] text-center">
                <CtaButton href={props.shipmentsLink}>
                  {t(`${namespace}:viewShipments`)}
                </CtaButton>
              </Section>

              <Hr className="mx-0 my-[26px] w-full border border-solid border-[#eaeaea]" />

              <Text className="text-[12px] leading-[20px] text-[#666666]">
                {t(`${namespace}:autoNotice`)}
              </Text>
            </EmailContent>

            <EmailFooter productName={props.productName} />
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
