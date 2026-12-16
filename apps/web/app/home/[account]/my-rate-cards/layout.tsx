import { redirect } from 'next/navigation';

export default async function MyRateCardsLayout({
  params,
}: {
  children: React.ReactNode;
  // TRZ-358 · Next.js 16 passes the route parameters as a Promise.
  params: Promise<{ account: string }>;
}) {
  const { account } = await params;

  // Immediately redirect to rate-cards
  redirect(`/home/${account}/rate-cards`);
}