import {
  Body,
  Container,
  Head,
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
  recipientEmail: string;
  recipientName?: string;
  invoiceNumber: string;
  invoiceAmount: number;
  currency: string;
  previousStatus: string;
  newStatus: string;
  updatedBy: string;
  updatedByEmail: string;
  comments?: string;
  invoiceLink: string;
  accountName: string;
  productName: string;
  language?: string;
}

export async function renderInvoiceStatusUpdateEmail(props: Props) {
  const namespace = 'invoice-status-update-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = t(`${namespace}:subject`, {
    invoiceNumber: props.invoiceNumber,
    newStatus: props.newStatus,
  });

  const previewText = `Invoice ${props.invoiceNumber} status changed to ${props.newStatus}`;

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency,
    }).format(amount);
  };

  const getStatusColor = (status: string) => {
    const statusColors: { [key: string]: string } = {
      draft: 'gray',
      submitted: 'blue',
      processing: 'yellow',
      validated: 'green',
      approved: 'green',
      rejected: 'red',
      disputed: 'orange',
      paid: 'green',
    };
    return statusColors[status.toLowerCase()] || 'gray';
  };

  const StatusBadge = ({ status }: { status: string }) => {
    const color = getStatusColor(status);
    const colorClasses = {
      gray: 'bg-gray-100 text-gray-800',
      blue: 'bg-blue-100 text-blue-800',
      yellow: 'bg-yellow-100 text-yellow-800',
      green: 'bg-green-100 text-green-800',
      red: 'bg-red-100 text-red-800',
      orange: 'bg-orange-100 text-orange-800',
    };

    return (
      <span className={`px-3 py-1 rounded-full text-sm font-medium ${colorClasses[color as keyof typeof colorClasses]}`}>
        {status.toUpperCase()}
      </span>
    );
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
              <Text className="text-[16px] leading-[24px] text-[#242424]">
                {t(`${namespace}:hello`, {
                  recipientName: props.recipientName || props.recipientEmail,
                })}
              </Text>

              <Text className="text-[16px] leading-[24px] text-[#242424]">
                {t(`${namespace}:statusChanged`, {
                  updatedBy: props.updatedBy,
                  accountName: props.accountName,
                })}
              </Text>

              <Container className="bg-gray-50 border border-gray-200 rounded-lg p-5 my-6">
                <Text className="text-[14px] font-semibold text-gray-600 mb-3">
                  {t(`${namespace}:invoiceDetails`)}
                </Text>
                
                <Container className="space-y-2">
                  <Text className="text-[15px] text-gray-800 my-1">
                    <strong>{t(`${namespace}:invoiceNumber`)}:</strong> {props.invoiceNumber}
                  </Text>
                  <Text className="text-[15px] text-gray-800 my-1">
                    <strong>{t(`${namespace}:amount`)}:</strong> {formatCurrency(props.invoiceAmount, props.currency)}
                  </Text>
                  <Container className="flex items-center my-3">
                    <Text className="text-[15px] text-gray-800 inline mr-3">
                      <strong>{t(`${namespace}:statusChange`)}:</strong>
                    </Text>
                    <StatusBadge status={props.previousStatus} />
                    <Text className="text-gray-600 mx-2">→</Text>
                    <StatusBadge status={props.newStatus} />
                  </Container>
                </Container>
              </Container>

              {props.comments && (
                <Container className="bg-blue-50 border border-blue-200 rounded-lg p-4 my-6">
                  <Text className="text-[14px] font-semibold text-blue-900 mb-2">
                    {t(`${namespace}:comments`)}
                  </Text>
                  <Text className="text-[15px] text-blue-800 mt-0">
                    {props.comments}
                  </Text>
                </Container>
              )}

              <Section className="mb-[32px] mt-[32px] text-center">
                <CtaButton href={props.invoiceLink}>
                  {t(`${namespace}:viewInvoice`)}
                </CtaButton>
              </Section>

              <Text className="text-[14px] text-gray-600">
                {t(`${namespace}:updatedByInfo`, {
                  updatedBy: props.updatedBy,
                  updatedByEmail: props.updatedByEmail,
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