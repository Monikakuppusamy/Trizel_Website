import { Heading } from '@react-email/components';

export function EmailHeading(props: React.PropsWithChildren) {
  return (
    <Heading
      style={{
        margin: '0 0 20px 0',
        padding: 0,
        fontFamily:
          "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
        fontSize: '24px',
        fontWeight: '600',
        color: '#1e3a8a',
        textAlign: 'center',
      }}
    >
      {props.children}
    </Heading>
  );
}
