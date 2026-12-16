import {
  Body,
  Container,
  Head,
  Html,
  Img,
  Link,
  Preview,
  Section,
  Text,
  Hr,
  render,
} from '@react-email/components';

import { initializeEmailI18n } from '../lib/i18n';

interface Props {
  invitationUrl: string;
  accountName: string;
  accountType: 'shipper' | 'lsp';
  contactName?: string;
  inviterName?: string;
  expiresAt: string;
  productName: string;
  language?: string;
}

export async function renderBusinessInvitationEmail(props: Props) {
  const namespace = 'business-invitation-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const accountTypeLabel = props.accountType === 'lsp'
    ? t(`${namespace}:lspAccount`)
    : t(`${namespace}:shipperAccount`);

  const subject = t(`${namespace}:subject`, {
    accountName: props.accountName,
    productName: props.productName,
  });

  const previewText = `You've been invited to manage ${props.accountName} on ${props.productName}`;
  const inviterName = props.inviterName || 'Trizel Team';

  // Extract base URL from invitation URL
  const baseUrl = props.invitationUrl.split('/claim-business')[0] || props.invitationUrl.split('/join')[0];

  const html = await render(
    <Html>
      <Head>
        <style>
          {`
            body {
              background-color: #f4f4f4;
              margin: 0;
              padding: 0;
              font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
              color: #333333;
            }
          `}
        </style>
      </Head>
      <Preview>{previewText}</Preview>

      <Body style={{
        backgroundColor: '#f4f4f4',
        margin: 0,
        padding: 0,
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
      }}>
        <Container style={{
          margin: '40px auto',
          maxWidth: '600px',
          backgroundColor: '#ffffff',
          borderRadius: '8px',
          overflow: 'hidden',
          boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
        }}>
          {/* Header with logo */}
          <Section style={{
            backgroundColor: '#1e3a8a',
            padding: '30px',
            textAlign: 'center',
          }}>
            <Img
              src={`${baseUrl}/images/trizel-logo-lite.svg`}
              alt="Trizel"
              width="140"
              height="40"
              style={{ display: 'block', margin: '0 auto' }}
            />
          </Section>

          {/* Content */}
          <Container style={{ padding: '40px' }}>
            {/* Heading */}
            <Text style={{
              fontSize: '24px',
              fontWeight: '600',
              color: '#1e3a8a',
              margin: '0 0 24px 0',
              textAlign: 'center',
            }}>
              {t(`${namespace}:heading`, { productName: props.productName })}
            </Text>

            {/* Greeting */}
            <Text style={{
              fontSize: '16px',
              lineHeight: '26px',
              color: '#333333',
              margin: '0 0 16px 0',
            }}>
              {props.contactName
                ? t(`${namespace}:hello`, { contactName: props.contactName })
                : t(`${namespace}:helloNoName`)
              }
            </Text>

            {/* Main invitation text */}
            <Text style={{
              fontSize: '16px',
              lineHeight: '26px',
              color: '#333333',
              margin: '0 0 24px 0',
            }}>
              {t(`${namespace}:invitedBy`, { inviterName })} <strong>{props.accountName}</strong>,
              a {accountTypeLabel} on {props.productName}&apos;s freight management platform.
            </Text>

            {/* Account details box */}
            <Container style={{
              backgroundColor: '#f0f9ff',
              border: '1px solid #93c5fd',
              borderRadius: '8px',
              padding: '20px',
              margin: '0 0 24px 0',
            }}>
              <Text style={{
                fontSize: '14px',
                fontWeight: '600',
                color: '#1e3a8a',
                margin: '0 0 12px 0',
              }}>
                {t(`${namespace}:accountDetails`)}
              </Text>
              <Text style={{
                fontSize: '14px',
                color: '#333333',
                margin: '0 0 8px 0',
              }}>
                {t(`${namespace}:companyName`)} <strong>{props.accountName}</strong>
              </Text>
              <Text style={{
                fontSize: '14px',
                color: '#333333',
                margin: '0 0 8px 0',
              }}>
                {t(`${namespace}:accountType`)} <strong>{accountTypeLabel}</strong>
              </Text>
              <Text style={{
                fontSize: '14px',
                color: '#333333',
                margin: '0',
              }}>
                {t(`${namespace}:role`)} <strong>{t(`${namespace}:primaryOwner`)}</strong>
              </Text>
            </Container>

            {/* Privileges text */}
            <Text style={{
              fontSize: '16px',
              lineHeight: '26px',
              color: '#333333',
              margin: '0 0 16px 0',
            }}>
              {t(`${namespace}:asOwnerYouCan`)}
            </Text>

            {/* Privileges list */}
            <Container style={{ margin: '0 0 32px 20px' }}>
              <Text style={{ fontSize: '14px', color: '#525252', margin: '0 0 8px 0' }}>
                • {t(`${namespace}:manageTeamMembers`)}
              </Text>
              <Text style={{ fontSize: '14px', color: '#525252', margin: '0 0 8px 0' }}>
                • {t(`${namespace}:configureSettings`)}
              </Text>
              {props.accountType === 'shipper' ? (
                <>
                  <Text style={{ fontSize: '14px', color: '#525252', margin: '0 0 8px 0' }}>
                    • {t(`${namespace}:shipperPrivileges.createShipments`)}
                  </Text>
                  <Text style={{ fontSize: '14px', color: '#525252', margin: '0 0 8px 0' }}>
                    • {t(`${namespace}:shipperPrivileges.inviteVendors`)}
                  </Text>
                  <Text style={{ fontSize: '14px', color: '#525252', margin: '0' }}>
                    • {t(`${namespace}:shipperPrivileges.accessAnalytics`)}
                  </Text>
                </>
              ) : (
                <>
                  <Text style={{ fontSize: '14px', color: '#525252', margin: '0 0 8px 0' }}>
                    • {t(`${namespace}:lspPrivileges.manageRates`)}
                  </Text>
                  <Text style={{ fontSize: '14px', color: '#525252', margin: '0 0 8px 0' }}>
                    • {t(`${namespace}:lspPrivileges.handleAssignments`)}
                  </Text>
                  <Text style={{ fontSize: '14px', color: '#525252', margin: '0' }}>
                    • {t(`${namespace}:lspPrivileges.submitInvoices`)}
                  </Text>
                </>
              )}
            </Container>

            {/* CTA Button */}
            <Section style={{ textAlign: 'center', margin: '32px 0' }}>
              <Link
                href={props.invitationUrl}
                style={{
                  display: 'inline-block',
                  backgroundColor: '#2563eb',
                  color: '#ffffff',
                  fontSize: '16px',
                  fontWeight: '600',
                  padding: '14px 32px',
                  borderRadius: '6px',
                  textDecoration: 'none',
                  textAlign: 'center',
                }}
              >
                {t(`${namespace}:acceptInvitation`)}
              </Link>
            </Section>

            {/* Alternative link */}
            <Text style={{
              fontSize: '14px',
              color: '#6b7280',
              margin: '0 0 8px 0',
            }}>
              {t(`${namespace}:copyPasteUrl`)}
            </Text>

            <Text style={{
              fontSize: '14px',
              color: '#2563eb',
              wordBreak: 'break-all',
              margin: '0 0 32px 0',
            }}>
              <Link href={props.invitationUrl} style={{ color: '#2563eb', textDecoration: 'underline' }}>
                {props.invitationUrl}
              </Link>
            </Text>

            <Hr style={{ border: 'none', borderTop: '1px solid #e5e7eb', margin: '32px 0' }} />

            {/* Expiry notice */}
            <Container style={{
              backgroundColor: '#fef9c3',
              border: '1px solid #fde68a',
              borderRadius: '6px',
              padding: '16px',
              textAlign: 'center',
              margin: '0 0 24px 0',
            }}>
              <Text style={{ fontSize: '14px', color: '#78350f', margin: '0' }}>
                {t(`${namespace}:expiresOn`, {
                  expiryDate: new Date(props.expiresAt).toLocaleDateString('en-US', {
                    weekday: 'long',
                    year: 'numeric',
                    month: 'long',
                    day: 'numeric',
                  })
                })}
              </Text>
            </Container>

            <Text style={{ fontSize: '13px', color: '#6b7280', margin: '0' }}>
              {t(`${namespace}:notExpectingInvitation`)}
            </Text>
          </Container>

          {/* Footer */}
          <Container style={{
            backgroundColor: '#f9fafb',
            padding: '24px 40px',
            borderTop: '1px solid #e5e7eb',
          }}>
            <Text style={{
              margin: 0,
              fontSize: '12px',
              lineHeight: '18px',
              color: '#6b7280',
              textAlign: 'center',
            }}>
              &copy; {new Date().getFullYear()} {props.productName}. All rights reserved.
            </Text>
            <Text style={{
              margin: '8px 0 0 0',
              fontSize: '12px',
              lineHeight: '18px',
              color: '#9ca3af',
              textAlign: 'center',
            }}>
              Streamlining freight logistics with intelligent solutions.
            </Text>
          </Container>
        </Container>
      </Body>
    </Html>
  );

  return {
    subject,
    html,
  };
}

export default renderBusinessInvitationEmail;
