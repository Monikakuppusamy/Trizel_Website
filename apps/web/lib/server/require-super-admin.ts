import { isSuperAdmin } from '@kit/admin';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { redirect } from 'next/navigation';

export async function requireSuperAdmin() {
  const client = getSupabaseServerClient();
  const isAdmin = await isSuperAdmin(client);
  
  if (!isAdmin) {
    redirect('/404');
  }
  
  return true;
}