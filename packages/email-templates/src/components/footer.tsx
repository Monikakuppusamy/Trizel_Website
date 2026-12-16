import { Container, Text } from '@react-email/components';

interface EmailFooterProps {
  productName?: string;
  children?: React.ReactNode;
}

export function EmailFooter({ productName = 'Trizel', children }: EmailFooterProps) {
  return (
    <Container
      style={{
        backgroundColor: '#f9fafb',
        padding: '24px 40px',
        borderTop: '1px solid #e5e7eb',
        borderRadius: '0 0 8px 8px',
      }}
    >
      <Text
        style={{
          margin: 0,
          fontSize: '12px',
          lineHeight: '18px',
          color: '#6b7280',
          textAlign: 'center',
        }}
      >
        &copy; {new Date().getFullYear()} {productName}. All rights reserved.
      </Text>
      <Text
        style={{
          margin: '8px 0 0 0',
          fontSize: '12px',
          lineHeight: '18px',
          color: '#9ca3af',
          textAlign: 'center',
        }}
      >
        Streamlining freight logistics with intelligent solutions.
      </Text>
      {children}
    </Container>
  );
}
