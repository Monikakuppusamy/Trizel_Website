import { redirect } from 'next/navigation';

interface MyRateCardsPageProps {
  params: Promise<{ account: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function MyRateCardsPage({ params, searchParams }: MyRateCardsPageProps) {
  const { account } = await params;
  const awaitedSearchParams = await searchParams;
  
  // Build query string from search params
  const queryString = new URLSearchParams(awaitedSearchParams as any).toString();
  const redirectUrl = `/home/${account}/rate-cards${queryString ? `?${queryString}` : ''}`;
  
  // Redirect to the rate-cards page
  redirect(redirectUrl);
}