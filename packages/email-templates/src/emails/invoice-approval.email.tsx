import {
  Body,
  Container,
  Head,
  Heading,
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
  approverEmail: string;
  approverName?: string;
  invoiceNumber: string;
  invoiceAmount: number;
  currency: string;
  approvalType: 'discrepancy_resolution' | 'invoice_approval' | 'status_change';
  message?: string;
  magicLink: string;
  expiresAt: string;
  requesterName: string;
  requesterEmail: string;
  accountName: string;
  productName: string;
  language?: string;
}

export async function renderInvoiceApprovalEmail(props: Props) {
  const namespace = 'invoice-approval-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = t(`${namespace}:subject`, {
    invoiceNumber: props.invoiceNumber,
  });

  const previewText = `Approval required for invoice ${props.invoiceNumber} from ${props.accountName}`;

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency,
    }).format(amount);
  };

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  };

  const getApprovalTypeLabel = () => {
    switch (props.approvalType) {
      case 'discrepancy_resolution':
        return t(`${namespace}:approvalType.discrepancyResolution`);
      case 'invoice_approval':
        return t(`${namespace}:approvalType.invoiceApproval`);
      case 'status_change':
        return t(`${namespace}:approvalType.statusChange`);
      default:
        return t(`${namespace}:approvalType.default`);
    }
  };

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
              <EmailHeading>{t(`${namespace}:heading`)}</EmailHeading>
            </EmailHeader>

            <EmailContent>
              <Text className="text-[16px] leading-[24px] text-[#242424] mb-6">
                {props.approverName 
                  ? t(`${namespace}:hello`, { approverName: props.approverName })
                  : t(`${namespace}:helloNoName`)
                }
              </Text>

              <Text className="text-[16px] leading-[26px] text-[#242424] mb-6">
                <strong>{props.requesterName}</strong> {t(`${namespace}:from`)}{' '}
                <strong>{props.accountName}</strong> {t(`${namespace}:hasRequested`)}
              </Text>

              <Container className="bg-amber-50 border border-amber-300 rounded-lg p-6 my-8" style={{backgroundColor: '#fef3c7', borderColor: '#fbbf24'}}>
                <Heading as="h3" className="text-amber-900 text-[20px] font-semibold mt-0 mb-4" style={{color: '#78350f'}}>
                  {getApprovalTypeLabel()}
                </Heading>

                <table style={{width: '100%', borderSpacing: 0}}>
                  <tbody>
                    <tr>
                      <td style={{paddingBottom: '12px'}}>
                        <Text className="text-[14px] font-semibold text-gray-600 m-0" style={{color: '#525252'}}>
                          {t(`${namespace}:invoiceNumber`)}
                        </Text>
                        <Text className="text-[18px] font-medium text-gray-900 mt-1 mb-0" style={{color: '#171717'}}>
                          {props.invoiceNumber}
                        </Text>
                      </td>
                      <td style={{paddingBottom: '12px', textAlign: 'right'}}>
                        <Text className="text-[14px] font-semibold text-gray-600 m-0" style={{color: '#525252'}}>
                          {t(`${namespace}:invoiceAmount`)}
                        </Text>
                        <Text className="text-[18px] font-medium text-gray-900 mt-1 mb-0" style={{color: '#171717'}}>
                          {formatCurrency(props.invoiceAmount, props.currency)}
                        </Text>
                      </td>
                    </tr>
                  </tbody>
                </table>
              </Container>

              {props.message && (
                <Container className="bg-gray-100 rounded-lg p-5 my-8" style={{backgroundColor: '#f3f4f6', borderRadius: '8px'}}>
                  <Text className="text-[14px] font-semibold text-gray-700 mb-2" style={{color: '#374151'}}>
                    {t(`${namespace}:messageFromRequester`)}
                  </Text>
                  <Text className="text-[15px] text-gray-800 mt-0" style={{color: '#1f2937', lineHeight: '24px'}}>
                    {props.message}
                  </Text>
                </Container>
              )}

              <Section className="mb-[32px] mt-[32px] text-center">
                <CtaButton href={props.magicLink}>
                  {t(`${namespace}:reviewAndRespond`)}
                </CtaButton>
              </Section>

              <Container className="bg-red-50 border border-red-200 rounded-lg p-4 text-center my-8" style={{backgroundColor: '#fef2f2', borderColor: '#fecaca', borderRadius: '8px'}}>
                <Text className="text-[14px] text-red-900 m-0" style={{color: '#7f1d1d'}}>
                  ⏰ {t(`${namespace}:expiresOn`, {
                    expiryDate: formatDate(props.expiresAt),
                  })}
                </Text>
              </Container>

              <Hr className="mx-0 my-[26px] w-full border border-solid border-[#eaeaea]" />

              <Text className="text-[14px] text-gray-600" style={{color: '#4b5563', lineHeight: '20px'}}>
                {t(`${namespace}:questions`)}{' '}
                <Link href={`mailto:${props.requesterEmail}`} className="text-blue-600 no-underline" style={{color: '#2563eb', textDecoration: 'none'}}>
                  {props.requesterEmail}
                </Link>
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