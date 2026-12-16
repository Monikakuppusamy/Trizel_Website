import { Container } from '@react-email/components';

export function EmailWrapper(
  props: React.PropsWithChildren<{
    className?: string;
  }>,
) {
  return (
    <Container
      style={{
        backgroundColor: '#f4f4f4',
        margin: 0,
        padding: 0,
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
        color: '#333333',
        width: '100%',
      }}
    >
      <Container
        style={{
          maxWidth: '600px',
          backgroundColor: '#ffffff',
          margin: '40px auto',
          borderRadius: '8px',
          overflow: 'hidden',
          boxShadow: '0 2px 8px rgba(0,0,0,0.05)',
        }}
        className={props.className || ''}
      >
        {props.children}
      </Container>
    </Container>
  );
}
