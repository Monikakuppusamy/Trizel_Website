import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

export async function checkLSPProfileComplete(accountId: string, accountType?: string) {
  // Only check for LSP accounts
  if (accountType !== 'lsp') {
    return true;
  }

  const client = getSupabaseServerClient();

  // Check if LSP profile exists and is complete
  const { data: profile, error } = await client
    .from('lsp_profiles')
    .select('profile_complete')
    .eq('account_id', accountId)
    .single();

  // Profile is complete — no redirect needed
  if (!error && profile?.profile_complete) {
    return true;
  }

  // Profile is incomplete — check if user opted to defer onboarding
  const cookieStore = await cookies();
  const skipped = cookieStore.get('lsp-onboarding-skipped')?.value === '1';

  if (skipped) {
    // User chose "Skip for now"; freight-dashboard.tsx shows the incomplete-profile CTA
    return true;
  }

  // No skip cookie — redirect to onboarding as before
  redirect('/onboarding/lsp');
}