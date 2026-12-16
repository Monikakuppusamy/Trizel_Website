import {
  Body,
  Container,
  Head,
  Hr,
  Html,
  Img,
  Preview,
  Section,
  Text,
  render,
} from '@react-email/components';

import { initializeEmailI18n } from '../lib/i18n';

interface Props {
  productName: string;
  language?: string;
}

export async function renderAccountDeleteEmail(props: Props) {
  const namespace = 'account-delete-email';

  const { t } = await initializeEmailI18n({
    language: props.language,
    namespace,
  });

  const previewText = t(`${namespace}:previewText`, {
    productName: props.productName,
  });

  const subject = t(`${namespace}:subject`, {
    productName: props.productName,
  });

  // Use a generic base URL for the logo
  const baseUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://app.trizel.ai';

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

            <Text style={{
              fontSize: '16px',
              lineHeight: '26px',
              color: '#333333',
              margin: '0 0 16px 0',
            }}>
              {t(`${namespace}:hello`)}
            </Text>

            <Text style={{
              fontSize: '16px',
              lineHeight: '26px',
              color: '#333333',
              margin: '0 0 16px 0',
            }}>
              {t(`${namespace}:paragraph1`, {
                productName: props.productName,
              })}
            </Text>

            <Text style={{
              fontSize: '16px',
              lineHeight: '26px',
              color: '#333333',
              margin: '0 0 16px 0',
            }}>
              {t(`${namespace}:paragraph2`)}
            </Text>

            <Text style={{
              fontSize: '16px',
              lineHeight: '26px',
              color: '#333333',
              margin: '0 0 16px 0',
            }}>
              {t(`${namespace}:paragraph3`, {
                productName: props.productName,
              })}
            </Text>

            <Text style={{
              fontSize: '16px',
              lineHeight: '26px',
              color: '#333333',
              margin: '0 0 16px 0',
            }}>
              {t(`${namespace}:paragraph4`, {
                productName: props.productName,
              })}
            </Text>

            <Hr style={{ border: 'none', borderTop: '1px solid #e5e7eb', margin: '32px 0' }} />

            <Text style={{ fontSize: '13px', color: '#6b7280', margin: '0' }}>
              {t(`${namespace}:contactSupport`, { productName: props.productName })}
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
    </Html>,
  );

  return {
    html,
    subject,
  };
}
