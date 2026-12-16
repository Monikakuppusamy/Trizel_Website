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

interface ValidationSummary {
  totalDiscrepancies: number;
  totalAmountDifference: number;
  rateDiscrepancies: number;
  surchargeDiscrepancies: number;
  taxDiscrepancies: number;
  currency: string;
}

interface Props {
  recipientEmail: string;
  recipientName?: string;
  invoiceNumber: string;
  invoiceAmount: number;
  vendorName: string;
  validationSummary: ValidationSummary;
  validationStatus: 'clean' | 'discrepancies_found';
  invoiceLink: string;
  accountName: string;
  productName: string;
  language?: string;
}

export async function renderValidationSummaryEmail(props: Props) {
  const namespace = 'validation-summary-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = props.validationStatus === 'clean'
    ? t(`${namespace}:subjectClean`, { invoiceNumber: props.invoiceNumber })
    : t(`${namespace}:subjectDiscrepancies`, { 
        invoiceNumber: props.invoiceNumber,
        count: props.validationSummary.totalDiscrepancies 
      });

  const previewText = props.validationStatus === 'clean'
    ? `Invoice ${props.invoiceNumber} validation completed - No issues found`
    : `Invoice ${props.invoiceNumber} validation completed - ${props.validationSummary.totalDiscrepancies} discrepancies found`;

  const formatCurrency = (amount: number, currency: string) => {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: currency,
    }).format(amount);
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
                {t(`${namespace}:validationCompleted`, {
                  invoiceNumber: props.invoiceNumber,
                  vendorName: props.vendorName,
                })}
              </Text>

              {props.validationStatus === 'clean' ? (
                <Container className="bg-green-50 border border-green-300 rounded-lg p-5 my-6">
                  <Text className="text-[24px] text-center mb-3">✅</Text>
                  <Text className="text-[18px] font-semibold text-green-900 text-center mb-2">
                    {t(`${namespace}:noIssuesFound`)}
                  </Text>
                  <Text className="text-[15px] text-green-800 text-center mt-0">
                    {t(`${namespace}:invoiceValidatedSuccessfully`)}
                  </Text>
                </Container>
              ) : (
                <>
                  <Container className="bg-amber-50 border border-amber-300 rounded-lg p-5 my-6">
                    <Text className="text-[24px] text-center mb-3">⚠️</Text>
                    <Text className="text-[18px] font-semibold text-amber-900 text-center mb-2">
                      {t(`${namespace}:discrepanciesFound`, {
                        count: props.validationSummary.totalDiscrepancies,
                      })}
                    </Text>
                    <Text className="text-[15px] text-amber-800 text-center mt-0">
                      {t(`${namespace}:totalDifference`, {
                        amount: formatCurrency(
                          Math.abs(props.validationSummary.totalAmountDifference),
                          props.validationSummary.currency
                        ),
                      })}
                    </Text>
                  </Container>

                  <Container className="bg-gray-50 rounded-lg p-4 my-6">
                    <Text className="text-[16px] font-semibold text-gray-900 mb-3">
                      {t(`${namespace}:discrepancyBreakdown`)}
                    </Text>
                    
                    {props.validationSummary.rateDiscrepancies > 0 && (
                      <Text className="text-[15px] text-gray-700 my-2">
                        • {t(`${namespace}:rateDiscrepancies`, {
                          count: props.validationSummary.rateDiscrepancies,
                        })}
                      </Text>
                    )}
                    
                    {props.validationSummary.surchargeDiscrepancies > 0 && (
                      <Text className="text-[15px] text-gray-700 my-2">
                        • {t(`${namespace}:surchargeDiscrepancies`, {
                          count: props.validationSummary.surchargeDiscrepancies,
                        })}
                      </Text>
                    )}
                    
                    {props.validationSummary.taxDiscrepancies > 0 && (
                      <Text className="text-[15px] text-gray-700 my-2">
                        • {t(`${namespace}:taxDiscrepancies`, {
                          count: props.validationSummary.taxDiscrepancies,
                        })}
                      </Text>
                    )}
                  </Container>
                </>
              )}

              <Container className="bg-blue-50 rounded-lg p-4 my-6">
                <Text className="text-[14px] font-semibold text-blue-900 mb-2">
                  {t(`${namespace}:invoiceInfo`)}
                </Text>
                <Text className="text-[14px] text-blue-800 my-1">
                  <strong>{t(`${namespace}:invoiceNumber`)}:</strong> {props.invoiceNumber}
                </Text>
                <Text className="text-[14px] text-blue-800 my-1">
                  <strong>{t(`${namespace}:amount`)}:</strong> {formatCurrency(props.invoiceAmount, props.validationSummary.currency)}
                </Text>
                <Text className="text-[14px] text-blue-800 my-1">
                  <strong>{t(`${namespace}:vendor`)}:</strong> {props.vendorName}
                </Text>
              </Container>

              <Section className="mb-[32px] mt-[32px] text-center">
                <CtaButton href={props.invoiceLink}>
                  {t(`${namespace}:viewFullDetails`)}
                </CtaButton>
              </Section>

              <Text className="text-[14px] text-gray-600">
                {t(`${namespace}:automatedValidation`, {
                  productName: props.productName,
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