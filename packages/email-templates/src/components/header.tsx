import { Container, Img, Section } from '@react-email/components';

interface EmailHeaderProps {
  logoUrl?: string;
  children?: React.ReactNode;
}

export function EmailHeader({ logoUrl, children }: EmailHeaderProps) {
  return (
    <Container
      style={{
        backgroundColor: '#1e3a8a',
        padding: '30px',
        textAlign: 'center',
        borderRadius: '8px 8px 0 0',
      }}
    >
      {logoUrl && (
        <Img
          src={logoUrl}
          alt="Trizel"
          width="140"
          height="40"
          style={{ display: 'block', margin: '0 auto' }}
        />
      )}
      {children && <Section style={{ marginTop: logoUrl ? '16px' : '0' }}>{children}</Section>}
    </Container>
  );
}
