import { Button } from '@react-email/components';

export function CtaButton(
  props: React.PropsWithChildren<{
    href: string;
  }>,
) {
  return (
    <Button
      className="w-full rounded-md py-4 px-6 text-center text-[16px] font-semibold no-underline"
      style={{
        backgroundColor: '#2563eb',
        color: '#ffffff',
        borderRadius: '6px',
        display: 'inline-block',
        textDecoration: 'none',
        padding: '14px 32px',
        fontWeight: '600',
        fontSize: '16px',
      }}
      href={props.href}
    >
      {props.children}
    </Button>
  );
}
