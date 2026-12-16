/**
 * CSRF token utilities for client-side requests
 * The edge-csrf library validates requests based on a double-submit cookie pattern
 */

let csrfToken: string | null = null;

/**
 * Initialize CSRF token by making a GET request
 * Edge-CSRF provides the token in the X-CSRF-Token response header
 */
async function initializeCsrfToken(): Promise<string | null> {
  if (csrfToken) {
    return csrfToken;
  }

  try {
    // Make a GET request to the same domain to get the CSRF token
    // Any GET request will return the token in the X-CSRF-Token header
    const response = await fetch('/api/health', {
      method: 'GET',
      credentials: 'include',
    });
    
    // Edge-CSRF returns the token in the X-CSRF-Token header
    const token = response.headers.get('X-CSRF-Token');
    if (token) {
      csrfToken = token;
      return token;
    }
  } catch (error) {
    console.error('Failed to initialize CSRF token:', error);
  }
  
  return null;
}

/**
 * Make a fetch request with CSRF token included
 * Edge-CSRF validates by checking the token in request headers or body
 */
export async function fetchWithCsrf(
  url: string,
  options: RequestInit = {}
): Promise<Response> {
  // Initialize CSRF token if not already done
  const token = await initializeCsrfToken();
  
  const headers = new Headers(options.headers);
  
  // Add CSRF token to headers if available
  // Edge-CSRF expects the token in X-CSRF-Token header
  if (token) {
    headers.set('X-CSRF-Token', token);
  }
  
  // Ensure cookies are sent with the request
  return fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });
}