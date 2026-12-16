import {
  Body,
  Container,
  Head,
  Html,
  Link,
  Preview,
  Text,
  render,
} from '@react-email/components';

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

export async function renderBusinessInvitationEmailSimple(props: Props) {
  const subject = `Welcome to ${props.productName} - Manage ${props.accountName}`;
  const previewText = `You've been invited to manage ${props.accountName} on ${props.productName}`;
  
  console.log('Rendering simple business invitation email...');
  
  const html = await render(
    <Html>
      <Head />
      <Preview>{previewText}</Preview>
      <Body style={{ backgroundColor: '#ffffff', fontFamily: 'sans-serif' }}>
        <Container style={{ margin: '0 auto', padding: '20px 0 48px', maxWidth: '560px' }}>
          <Text style={{ fontSize: '24px', fontWeight: 'bold', marginBottom: '16px' }}>
            Welcome to {props.productName}
          </Text>
          
          <Text style={{ fontSize: '16px', marginBottom: '16px' }}>
            Hi {props.contactName || 'there'},
          </Text>
          
          <Text style={{ fontSize: '16px', marginBottom: '16px' }}>
            {props.inviterName || 'Trizel Admin'} has invited you to become the primary owner of{' '}
            <strong>{props.accountName}</strong>, a {props.accountType.toUpperCase()} account on {props.productName}.
          </Text>
          
          <Text style={{ fontSize: '16px', marginBottom: '24px' }}>
            Click the link below to accept the invitation:
          </Text>
          
          <Link
            href={props.invitationUrl}
            style={{
              backgroundColor: '#2563eb',
              color: '#ffffff',
              padding: '12px 24px',
              borderRadius: '6px',
              textDecoration: 'none',
              display: 'inline-block',
              marginBottom: '24px',
            }}
          >
            Accept Invitation
          </Link>
          
          <Text style={{ fontSize: '14px', color: '#6b7280', marginTop: '24px' }}>
            Or copy and paste this URL into your browser:
          </Text>
          
          <Text style={{ fontSize: '14px', color: '#3b82f6', wordBreak: 'break-all' }}>
            {props.invitationUrl}
          </Text>
          
          <Text style={{ fontSize: '13px', color: '#9ca3af', marginTop: '32px' }}>
            This invitation expires on {new Date(props.expiresAt).toLocaleDateString()}.
          </Text>
        </Container>
      </Body>
    </Html>
  );
  
  console.log('Simple email HTML generated, length:', html.length);
  
  return {
    subject,
    html,
  };
}

export default renderBusinessInvitationEmailSimple;