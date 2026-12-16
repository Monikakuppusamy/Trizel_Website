import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { createTeamAccountsApi } from '@kit/team-accounts/api';

export async function getTeamAccountBySlug(slug: string) {
  const client = getSupabaseServerClient();
  const api = createTeamAccountsApi(client);
  
  try {
    const account = await api.getTeamAccount(slug);
    return { data: account, error: null };
  } catch (error) {
    console.error('Error fetching team account:', error);
    return { data: null, error };
  }
}