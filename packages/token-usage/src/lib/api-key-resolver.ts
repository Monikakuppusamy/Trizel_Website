import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Resolves API key for an account and provider
 * Priority: 1) Account-specific key, 2) Platform key from environment
 * 
 * @param supabaseClient - Supabase client (must be service role for decryption)
 * @param accountId - Account ID to get API key for
 * @param provider - AI provider ('gemini', 'claude', 'openai')
 * @param platformKey - Platform default key from environment variables
 * @returns API key to use (account-specific or platform key)
 */
export async function resolveApiKey(
  supabaseClient: SupabaseClient,
  accountId: string,
  provider: 'gemini' | 'claude' | 'openai',
  platformKey?: string
): Promise<string | null> {
  try {
    // Try to get account-specific API key from database
    const { data, error } = await supabaseClient.rpc('get_ai_provider_api_key', {
      p_account_id: accountId,
      p_provider: provider,
    });

    if (error) {
      console.warn(`Error fetching account API key for ${provider}:`, error);
      // Fall back to platform key
      return platformKey ?? null;
    }

    // If account-specific key exists, use it
    if (data && typeof data === 'string' && data.length > 0) {
      console.log(`Using account-specific API key for ${provider} (account: ${accountId})`);
      return data;
    }

    // Fall back to platform key
    if (platformKey) {
      console.log(`Using platform API key for ${provider} (account: ${accountId})`);
      return platformKey;
    }

    console.warn(`No API key found for ${provider} (account: ${accountId})`);
    return null;
  } catch (error) {
    console.error(`Error resolving API key for ${provider}:`, error);
    // Fall back to platform key on error
    return platformKey ?? null;
  }
}

