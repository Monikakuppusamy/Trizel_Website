import { Container } from '@react-email/components';

export function EmailContent({
  children,
  className,
}: React.PropsWithChildren<{
  className?: string;
  displayLogo?: boolean;
}>) {
  return (
    <Container
      style={{
        padding: '40px 40px 30px 40px',
        backgroundColor: '#ffffff',
      }}
      className={className || ''}
    >
      {children}
    </Container>
  );
}
