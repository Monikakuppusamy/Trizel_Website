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

import { light } from '@kit/design-tokens/tokens';

import { BodyStyle } from '../components/body-style';
import { EmailContent } from '../components/content';
import { CtaButton } from '../components/cta-button';
import { EmailFooter } from '../components/footer';
import { EmailHeader } from '../components/header';
import { EmailWrapper } from '../components/wrapper';
import { initializeEmailI18n } from '../lib/i18n';

// White heading on the header's dark blue (the shared EmailHeading renders in the header's own colour; see
// shipment-email-outcome.email.tsx). Colours and the font come from the design tokens as literals, because an email
// cannot read a CSS variable (docs/design-system/DESIGN_SYSTEM.md).
function HeaderHeading(props: React.PropsWithChildren) {
  return (
    <Heading
      style={{
        margin: 0,
        padding: 0,
        fontFamily: light['font-email'],
        fontSize: '22px',
        fontWeight: '600',
        color: light['on-accent'],
        textAlign: 'center',
      }}
    >
      {props.children}
    </Heading>
  );
}

interface Props {
  decision: 'approved' | 'rejected';
  applicationType: 'shipper' | 'lsp';
  companyName: string;
  /** The applicant-facing reason on a rejection (never the reviewer's internal notes). */
  reason?: string | null;
  /** Where an approved applicant signs in. */
  signInLink: string;
  productName: string;
  language?: string;
}

/**
 * The email an applicant receives when a super admin approves or rejects their shipper or LSP account application
 * (TRZ-528).
 */
export async function renderAccountApplicationDecisionEmail(props: Props) {
  const namespace = 'account-application-decision-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const approved = props.decision === 'approved';
  // No i18next escaping: the subject is not HTML, and React escapes the body once when it renders. Escaping here as
  // well turned "Smith & Sons" into "Smith &amp; Sons" in the subject and "Smith &amp;amp; Sons" in the body (TRZ-528
  // review).
  const values = {
    companyName: props.companyName,
    productName: props.productName,
    accountType: t(`${namespace}:${props.applicationType === 'lsp' ? 'accountTypeLsp' : 'accountTypeShipper'}`),
    interpolation: { escapeValue: false },
  };

  const subject = t(`${namespace}:${approved ? 'subjectApproved' : 'subjectRejected'}`, values);
  const reason = props.reason?.trim();

  const html = await render(
    <Html>
      <Head>
        <BodyStyle />
      </Head>

      <Preview>{subject}</Preview>

      <Tailwind>
        <Body>
          <EmailWrapper>
            <EmailHeader>
              <HeaderHeading>{t(`${namespace}:${approved ? 'headingApproved' : 'headingRejected'}`)}</HeaderHeading>
            </EmailHeader>

            <EmailContent>
              <Text className="text-[16px] leading-[24px]" style={{ color: light['text-primary'] }}>
                {t(`${namespace}:${approved ? 'introApproved' : 'introRejected'}`, values)}
              </Text>

              {!approved && reason ? (
                <Container
                  className="my-6 rounded-lg border border-solid p-5"
                  style={{ borderColor: light.border, backgroundColor: light['bg-subtle'] }}
                >
                  <Text
                    className="my-0 text-[13px] font-semibold uppercase tracking-wide"
                    style={{ color: light['text-muted'] }}
                  >
                    {t(`${namespace}:reasonHeading`)}
                  </Text>
                  <Text className="my-1 text-[15px] leading-[22px]" style={{ color: light['text-primary'] }}>
                    {reason}
                  </Text>
                </Container>
              ) : null}

              {approved ? (
                <Section className="mt-[32px] mb-[16px] text-center">
                  <CtaButton href={props.signInLink}>{t(`${namespace}:signIn`)}</CtaButton>
                </Section>
              ) : (
                <Text className="text-[16px] leading-[24px]" style={{ color: light['text-primary'] }}>
                  {t(`${namespace}:nextStepsRejected`)}
                </Text>
              )}

              <Hr className="mx-0 my-[26px] w-full border border-solid" style={{ borderColor: light.border }} />

              <Text className="text-[12px] leading-[20px]" style={{ color: light['text-muted'] }}>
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
