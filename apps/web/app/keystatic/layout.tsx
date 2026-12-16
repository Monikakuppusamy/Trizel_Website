import { redirect } from 'next/navigation';
import KeystaticAdmin from '@kit/keystatic/admin';
import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

// Keystatic is not actively used. Force dynamic so the admin UI is not
// prerendered/collected at build time (which requires Keystatic GitHub-storage
// secrets). Access is still super-admin gated below.
export const dynamic = 'force-dynamic';

export default async function Layout() {
  // Check if user is a super admin
  const client = getSupabaseServerClient();
  const isAdmin = await isSuperAdmin(client);

  // Redirect non-admin users in production
  if (process.env.NODE_ENV === 'production' && !isAdmin) {
    redirect('/');
  }

  // In development, allow access to all
  // In production, only allow super admins (already checked above)
  return <KeystaticAdmin />;
}