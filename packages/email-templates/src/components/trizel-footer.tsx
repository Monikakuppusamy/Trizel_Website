import { Container, Link, Text } from '@react-email/components';

interface TrizelFooterProps {
  productName?: string;
}

export function TrizelFooter({ productName = 'Trizel AI' }: TrizelFooterProps) {
  const currentYear = new Date().getFullYear();
  
  return (
    <Container className="mt-8 text-center">
      <Text className="text-[14px] text-gray-600 mb-2">
        This is an automated email from {productName}. Please do not reply to this email.
      </Text>
      <Text className="text-[14px] text-gray-600 mb-4">
        For support, please contact us at{' '}
        <Link href="mailto:support@trizel.ai" className="text-blue-600 no-underline">
          support@trizel.ai
        </Link>
      </Text>
      <Text className="text-[12px] text-gray-500">
        © {currentYear} {productName}. All rights reserved.
      </Text>
    </Container>
  );
}