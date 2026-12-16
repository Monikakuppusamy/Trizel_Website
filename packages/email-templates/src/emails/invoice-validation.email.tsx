import {
  Body,
  Column,
  Head,
  Hr,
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
import { EmailContent } from '../components/content';
import { CtaButton } from '../components/cta-button';
import { EmailFooter } from '../components/footer';
import { EmailHeader } from '../components/header';
import { EmailHeading } from '../components/heading';
import { EmailWrapper } from '../components/wrapper';
import { initializeEmailI18n } from '../lib/i18n';

interface InvoiceValidationEmailProps {
  recipientName: string;
  invoiceNumber: string;
  discrepancyCount: number;
  totalSavings: number;
  reviewLink: string;
  productName: string;
  accountName: string;
  validationDetails?: {
    matchedItems: number;
    totalItems: number;
    overchargeAmount: number;
    underchargeAmount: number;
  };
  language?: string;
}

export async function renderInvoiceValidationEmail(props: InvoiceValidationEmailProps) {
  const namespace = 'invoice-validation-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = props.discrepancyCount > 0
    ? `Action Required: ${props.discrepancyCount} discrepancies found in Invoice ${props.invoiceNumber}`
    : `Validation Complete: Invoice ${props.invoiceNumber} validated successfully`;

  const previewText = props.discrepancyCount > 0
    ? `We found ${props.discrepancyCount} discrepancies with potential savings of $${props.totalSavings.toFixed(2)}`
    : `Invoice ${props.invoiceNumber} has been validated with no discrepancies`;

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
              <EmailHeading>Invoice Validation Results</EmailHeading>
            </EmailHeader>

            <EmailContent>
              <Text className="text-[16px] leading-[24px] text-[#242424]">
                Hello {props.recipientName},
              </Text>

              {props.discrepancyCount > 0 ? (
                <>
                  <Text className="text-[16px] leading-[24px] text-[#242424]">
                    Our automated validation system has completed the analysis of invoice{' '}
                    <strong>{props.invoiceNumber}</strong> for {props.accountName}.
                  </Text>

                  <Section className="mb-[32px] mt-[32px] p-[24px] bg-[#fef3c7] rounded-lg">
                    <Text className="text-[18px] font-semibold mb-[16px] text-[#92400e]">
                      Validation Summary
                    </Text>
                    
                    <Row className="mb-[12px]">
                      <Column className="w-[50%]">
                        <Text className="text-[14px] text-[#6b7280]">Discrepancies Found:</Text>
                      </Column>
                      <Column className="w-[50%]">
                        <Text className="text-[16px] font-semibold text-[#dc2626]">
                          {props.discrepancyCount}
                        </Text>
                      </Column>
                    </Row>

                    <Row className="mb-[12px]">
                      <Column className="w-[50%]">
                        <Text className="text-[14px] text-[#6b7280]">Potential Savings:</Text>
                      </Column>
                      <Column className="w-[50%]">
                        <Text className="text-[16px] font-semibold text-[#059669]">
                          ${props.totalSavings.toFixed(2)}
                        </Text>
                      </Column>
                    </Row>

                    {props.validationDetails && (
                      <>
                        <Row className="mb-[12px]">
                          <Column className="w-[50%]">
                            <Text className="text-[14px] text-[#6b7280]">Items Validated:</Text>
                          </Column>
                          <Column className="w-[50%]">
                            <Text className="text-[14px]">
                              {props.validationDetails.matchedItems} of {props.validationDetails.totalItems}
                            </Text>
                          </Column>
                        </Row>

                        {props.validationDetails.overchargeAmount > 0 && (
                          <Row className="mb-[12px]">
                            <Column className="w-[50%]">
                              <Text className="text-[14px] text-[#6b7280]">Total Overcharges:</Text>
                            </Column>
                            <Column className="w-[50%]">
                              <Text className="text-[14px] text-[#dc2626]">
                                ${props.validationDetails.overchargeAmount.toFixed(2)}
                              </Text>
                            </Column>
                          </Row>
                        )}

                        {props.validationDetails.underchargeAmount > 0 && (
                          <Row className="mb-[12px]">
                            <Column className="w-[50%]">
                              <Text className="text-[14px] text-[#6b7280]">Total Undercharges:</Text>
                            </Column>
                            <Column className="w-[50%]">
                              <Text className="text-[14px] text-[#2563eb]">
                                ${props.validationDetails.underchargeAmount.toFixed(2)}
                              </Text>
                            </Column>
                          </Row>
                        )}
                      </>
                    )}
                  </Section>

                  <Text className="text-[16px] leading-[24px] text-[#242424] mb-[24px]">
                    Please review and resolve these discrepancies at your earliest convenience. 
                    The identified discrepancies may indicate billing errors that could result in cost savings for your organization.
                  </Text>
                </>
              ) : (
                <>
                  <Text className="text-[16px] leading-[24px] text-[#242424]">
                    Great news! Our automated validation system has completed the analysis of invoice{' '}
                    <strong>{props.invoiceNumber}</strong> for {props.accountName} and found no discrepancies.
                  </Text>

                  {props.validationDetails && (
                    <Section className="mb-[32px] mt-[32px] p-[24px] bg-[#d1fae5] rounded-lg">
                      <Text className="text-[18px] font-semibold mb-[16px] text-[#065f46]">
                        Validation Summary
                      </Text>
                      
                      <Row className="mb-[12px]">
                        <Column className="w-[50%]">
                          <Text className="text-[14px] text-[#6b7280]">Items Validated:</Text>
                        </Column>
                        <Column className="w-[50%]">
                          <Text className="text-[16px] font-semibold text-[#059669]">
                            {props.validationDetails.totalItems}
                          </Text>
                        </Column>
                      </Row>

                      <Row className="mb-[12px]">
                        <Column className="w-[50%]">
                          <Text className="text-[14px] text-[#6b7280]">Status:</Text>
                        </Column>
                        <Column className="w-[50%]">
                          <Text className="text-[16px] font-semibold text-[#059669]">
                            ✓ All Rates Verified
                          </Text>
                        </Column>
                      </Row>
                    </Section>
                  )}

                  <Text className="text-[16px] leading-[24px] text-[#242424] mb-[24px]">
                    All line items have been successfully matched against your rate cards with no discrepancies found.
                  </Text>
                </>
              )}

              <Section className="mb-[32px] mt-[32px] text-center">
                <CtaButton href={props.reviewLink}>
                  {props.discrepancyCount > 0 ? 'Review Discrepancies' : 'View Validation Details'}
                </CtaButton>
              </Section>

              <Hr className="mx-0 my-[26px] w-full border border-solid border-[#eaeaea]" />

              <Text className="text-[12px] leading-[16px] text-[#666666]">
                This is an automated notification from {props.productName}&apos;s invoice validation system. 
                If you have any questions or believe this validation is incorrect, please contact your account manager.
              </Text>

              <Text className="text-[12px] leading-[16px] text-[#666666] mt-[16px]">
                <Link href={props.reviewLink} className="text-blue-600 no-underline">
                  Click here
                </Link>{' '}
                to access the full validation report.
              </Text>
            </EmailContent>

            <EmailFooter>{props.productName}</EmailFooter>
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