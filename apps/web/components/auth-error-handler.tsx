'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

export function AuthErrorHandler() {
  const router = useRouter();

  useEffect(() => {
    // Check if there's an error in the hash fragment
    if (typeof window !== 'undefined' && window.location.hash) {
      const hashParams = new URLSearchParams(window.location.hash.substring(1));
      
      const error = hashParams.get('error');
      const errorCode = hashParams.get('error_code');
      const errorDescription = hashParams.get('error_description');
      
      if (error || errorCode) {
        // Build the error page URL with query parameters
        const errorUrl = new URL('/auth/callback/error', window.location.origin);
        
        if (error) errorUrl.searchParams.set('error', error);
        if (errorCode) errorUrl.searchParams.set('code', errorCode);
        if (errorDescription) errorUrl.searchParams.set('error', errorDescription);
        
        // Clear the hash to prevent infinite redirects
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
        
        // Redirect to the error page
        router.push(errorUrl.toString());
      }
    }
  }, [router]);

  return null;
}