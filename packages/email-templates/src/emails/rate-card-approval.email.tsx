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
  Text,
  render,
} from '@react-email/components';

import { BodyStyle } from '../components/body-style';
import { initializeEmailI18n } from '../lib/i18n';

interface Props {
  approverEmail: string;
  approverName?: string;
  rateCardName: string;
  vendorName: string;
  effectiveDates?: {
    from: string;
    to: string;
  };
  message?: string;
  magicLink: string;
  expiresAt: string;
  requesterName: string;
  requesterEmail: string;
  accountName: string;
  productName: string;
  language?: string;
}

export async function renderRateCardApprovalEmail(props: Props) {
  const namespace = 'rate-card-approval-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const subject = t(`${namespace}:subject`, {
    rateCardName: props.rateCardName,
    vendorName: props.vendorName,
  });

  const previewText = `Approval required for rate card "${props.rateCardName}" from ${props.vendorName}`;

  const formatDate = (dateString: string) => {
    return new Date(dateString).toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
  };

  const formatDateTime = (dateString: string) => {
    return new Date(dateString).toLocaleString('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
  };

  const html = await render(
    <Html>
      <Head>
        <BodyStyle />
      </Head>

      <Preview>{previewText}</Preview>

      <Body style={{
        fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
        fontSize: '16px',
        lineHeight: '1.5',
        color: '#333333',
        margin: 0,
        padding: 0,
        backgroundColor: '#f4f4f4',
      }}>
        <Container style={{
          width: '100%',
          maxWidth: '600px',
          margin: '0 auto',
          backgroundColor: '#ffffff',
          padding: '0',
        }}>
          <Container style={{
            backgroundColor: '#1e3a8a',
            color: '#ffffff',
            padding: '30px',
            textAlign: 'center' as const,
          }}>
            <img
              src={`${props.magicLink.split('/approve')[0]}/images/trizel-logo-lite.svg`}
              alt="Trizel"
              width="140"
              height="40"
              style={{ display: 'block', margin: '0 auto 16px auto' }}
            />
            <Heading style={{
              margin: 0,
              fontSize: '24px',
              fontWeight: 'bold',
              color: '#ffffff',
            }}>
              {t(`${namespace}:heading`)}
            </Heading>
          </Container>

          <Container style={{
            padding: '30px',
          }}>
              <Text style={{
                fontSize: '16px',
                lineHeight: '24px',
                color: '#333333',
                margin: '0 0 20px 0',
              }}>
                {props.approverName 
                  ? t(`${namespace}:hello`, { approverName: props.approverName })
                  : t(`${namespace}:helloNoName`)
                }
              </Text>

              <Text style={{
                fontSize: '16px',
                lineHeight: '26px',
                color: '#333333',
                margin: '0 0 30px 0',
              }}>
                <strong>{props.vendorName}</strong> {t(`${namespace}:hasSubmitted`)} {' '}
                {t(`${namespace}:forApproval`)} <strong>{props.accountName}</strong>.
              </Text>

              <Container style={{
                backgroundColor: '#f0f9ff',
                border: '1px solid #93c5fd',
                borderRadius: '8px',
                padding: '24px',
                margin: '0 0 30px 0',
              }}>
                <Heading as="h3" style={{
                  color: '#1e3a8a',
                  fontSize: '20px',
                  fontWeight: '600',
                  margin: '0 0 20px 0',
                }}>
                  {t(`${namespace}:rateCardDetails`)}
                </Heading>

                <table style={{width: '100%', borderSpacing: 0}}>
                  <tbody>
                    <tr>
                      <td style={{paddingBottom: '16px'}}>
                        <Text style={{
                          fontSize: '14px',
                          fontWeight: '600',
                          color: '#6b7280',
                          margin: '0 0 4px 0',
                          display: 'block',
                        }}>
                          {t(`${namespace}:rateCardName`)}
                        </Text>
                        <Text style={{
                          fontSize: '18px',
                          fontWeight: '500',
                          color: '#111827',
                          margin: 0,
                          display: 'block',
                        }}>
                          {props.rateCardName}
                        </Text>
                      </td>
                    </tr>
                    <tr>
                      <td style={{paddingBottom: '16px'}}>
                        <Text style={{
                          fontSize: '14px',
                          fontWeight: '600',
                          color: '#6b7280',
                          margin: '0 0 4px 0',
                          display: 'block',
                        }}>
                          {t(`${namespace}:vendor`)}
                        </Text>
                        <Text style={{
                          fontSize: '18px',
                          fontWeight: '500',
                          color: '#111827',
                          margin: 0,
                          display: 'block',
                        }}>
                          {props.vendorName}
                        </Text>
                      </td>
                    </tr>
                    {props.effectiveDates && (
                      <tr>
                        <td>
                          <Text style={{
                            fontSize: '14px',
                            fontWeight: '600',
                            color: '#6b7280',
                            margin: '0 0 4px 0',
                            display: 'block',
                          }}>
                            {t(`${namespace}:effectivePeriod`)}
                          </Text>
                          <Text style={{
                            fontSize: '16px',
                            fontWeight: '500',
                            color: '#111827',
                            margin: 0,
                            display: 'block',
                          }}>
                            {formatDate(props.effectiveDates.from)} - {formatDate(props.effectiveDates.to)}
                          </Text>
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </Container>

              {props.message && (
                <Container style={{
                  backgroundColor: '#f3f4f6',
                  borderRadius: '8px',
                  padding: '20px',
                  margin: '0 0 30px 0',
                }}>
                  <Text style={{
                    fontSize: '14px',
                    fontWeight: '600',
                    color: '#374151',
                    margin: '0 0 8px 0',
                    display: 'block',
                  }}>
                    {t(`${namespace}:messageFromVendor`)}
                  </Text>
                  <Text style={{
                    fontSize: '15px',
                    color: '#1f2937',
                    lineHeight: '24px',
                    margin: 0,
                  }}>
                    {props.message}
                  </Text>
                </Container>
              )}

              <Section style={{
                margin: '30px 0',
                textAlign: 'center' as const,
              }}>
                <Link
                  href={props.magicLink}
                  style={{
                    display: 'inline-block',
                    backgroundColor: '#2563eb',
                    color: '#ffffff',
                    fontSize: '16px',
                    fontWeight: 'bold',
                    padding: '14px 28px',
                    borderRadius: '6px',
                    textDecoration: 'none',
                    textAlign: 'center' as const,
                  }}
                >
                  {t(`${namespace}:reviewRateCard`)}
                </Link>
              </Section>

              <Container style={{
                backgroundColor: '#fef9c3',
                border: '1px solid #fde68a',
                borderRadius: '8px',
                padding: '16px',
                textAlign: 'center' as const,
                margin: '0 0 30px 0',
              }}>
                <Text style={{
                  fontSize: '14px',
                  color: '#78350f',
                  margin: 0,
                }}>
                  ⏰ {t(`${namespace}:expiresOn`, {
                    expiryDate: formatDateTime(props.expiresAt),
                  })}
                </Text>
              </Container>

              <Hr style={{
                margin: '26px 0',
                border: 'none',
                borderTop: '1px solid #eaeaea',
              }} />

              <Text style={{
                fontSize: '14px',
                color: '#4b5563',
                lineHeight: '20px',
                margin: 0,
              }}>
                {t(`${namespace}:questions`)}{' '}
                <Link href={`mailto:${props.requesterEmail}`} style={{
                  color: '#2563eb',
                  textDecoration: 'underline',
                }}>
                  {props.requesterEmail}
                </Link>
              </Text>
            </Container>

            <Container style={{
              padding: '20px 30px',
              textAlign: 'center' as const,
              backgroundColor: '#f9fafb',
            }}>
              <Text style={{
                fontSize: '12px',
                color: '#6b7280',
                margin: 0,
              }}>
                © {new Date().getFullYear()} {props.productName}. All rights reserved.
              </Text>
            </Container>
          </Container>
        </Body>
    </Html>,
  );

  return {
    html,
    subject,
  };
}