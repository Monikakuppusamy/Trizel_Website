import type { NextRequest } from 'next/server';
import { NextResponse } from 'next/server';

import { CsrfError, createCsrfProtect } from '@edge-csrf/nextjs';

import { isSuperAdmin } from '@kit/admin';
import { getSafeRedirectPath } from '@kit/shared/utils';
import { checkRequiresMultiFactorAuthentication } from '@kit/supabase/check-requires-mfa';
import { createMiddlewareClient } from '@kit/supabase/middleware-client';

import appConfig from '~/config/app.config';
import pathsConfig from '~/config/paths.config';
import { isWebhookPath } from '~/lib/webhook-paths';

const CSRF_SECRET_COOKIE = 'csrfSecret';
const NEXT_ACTION_HEADER = 'next-action';

export const config = {
  matcher: [
    '/((?!_next/static|_next/image|images|locales|assets).*)',
    '/api/keystatic/:path*',
  ],
};

const getUser = (request: NextRequest, response: NextResponse) => {
  const supabase = createMiddlewareClient(request, response);

  return supabase.auth.getClaims();
};

export async function proxy(request: NextRequest) {
  // Skip middleware entirely for webhook endpoints (POST only)
  // This prevents any redirects or processing that could interfere with webhooks
  // Security is handled at the route level via signature verification
  if (isWebhookRequest(request) && request.method === 'POST') {
    return NextResponse.next();
  }

  const secureHeaders = await createResponseWithSecureHeaders();
  const response = NextResponse.next(secureHeaders);

  // set a unique request ID for each request
  // this helps us log and trace requests
  setRequestId(request);

  // apply CSRF protection for mutating requests
  const csrfResponse = await withCsrfMiddleware(request, response);

  // handle patterns for specific routes
  const handlePattern = await matchUrlPattern(request.url);

  // if a pattern handler exists, call it
  if (handlePattern) {
    const patternHandlerResponse = await handlePattern(request, csrfResponse);

    // if a pattern handler returns a response, return it
    if (patternHandlerResponse) {
      return patternHandlerResponse;
    }
  }

  // append the action path to the request headers
  // which is useful for knowing the action path in server actions
  if (isServerAction(request)) {
    csrfResponse.headers.set('x-action-path', request.nextUrl.pathname);
  }

  // if no pattern handler returned a response,
  // return the session response
  return csrfResponse;
}

/**
 * Check if the request is a webhook that should bypass CSRF protection
 */
function isWebhookRequest(request: NextRequest): boolean {
  // The exact list, and why each is there, is in lib/webhook-paths.ts (TRZ-360).
  return isWebhookPath(request.nextUrl.pathname);
}

async function withCsrfMiddleware(
  request: NextRequest,
  response: NextResponse,
) {
  // Skip CSRF for webhook endpoints
  if (isWebhookRequest(request)) {
    return response;
  }

  // set up CSRF protection
  const csrfProtect = createCsrfProtect({
    cookie: {
      secure: appConfig.production,
      name: CSRF_SECRET_COOKIE,
    },
    // ignore CSRF errors for server actions since protection is built-in
    ignoreMethods: isServerAction(request)
      ? ['POST']
      : // always ignore GET, HEAD, and OPTIONS requests
        ['GET', 'HEAD', 'OPTIONS'],
  });

  try {
    await csrfProtect(request, response);

    return response;
  } catch (error) {
    // if there is a CSRF error, return a 403 response
    if (error instanceof CsrfError) {
      return NextResponse.json('Invalid CSRF token', {
        status: 401,
      });
    }

    throw error;
  }
}

function isServerAction(request: NextRequest) {
  const headers = new Headers(request.headers);

  return headers.has(NEXT_ACTION_HEADER);
}

async function keysticMiddleware(request: NextRequest, response: NextResponse) {
  const isKeysticPath = request.nextUrl.pathname.startsWith('/keystatic') ||
                        request.nextUrl.pathname.startsWith('/api/keystatic');

  if (!isKeysticPath) {
    return;
  }

  // Allow access in development
  if (process.env.NODE_ENV !== 'production') {
    return response;
  }

  const {
    data,
    error,
  } = await getUser(request, response);
  const user = data?.claims;

  // If user is not logged in, redirect to sign in page
  if (!user || error) {
    return NextResponse.redirect(
      new URL(pathsConfig.auth.signIn, request.nextUrl.origin).href,
    );
  }

  const client = createMiddlewareClient(request, response);
  const userIsSuperAdmin = await isSuperAdmin(client);

  // If user is not a super admin, redirect to 404 page
  if (!userIsSuperAdmin) {
    return NextResponse.redirect(new URL('/404', request.nextUrl.origin).href);
  }

  // Super admin can access Keystatic
  return response;
}

async function adminMiddleware(request: NextRequest, response: NextResponse) {
  const isAdminPath = request.nextUrl.pathname.startsWith('/admin');

  if (!isAdminPath) {
    return;
  }

  const { data, error } = await getUser(request, response);

  // If user is not logged in, redirect to sign in page.
  // This should never happen, but just in case.
  if (!data?.claims || error) {
    return NextResponse.redirect(
      new URL(pathsConfig.auth.signIn, request.nextUrl.origin).href,
    );
  }

  const client = createMiddlewareClient(request, response);
  const userIsSuperAdmin = await isSuperAdmin(client);

  // If user is not an admin, redirect to 404 page.
  if (!userIsSuperAdmin) {
    return NextResponse.redirect(new URL('/404', request.nextUrl.origin).href);
  }

  // in all other cases, return the response
  return response;
}

/**
 * Check subscription access for team accounts in middleware
 */
async function checkSubscriptionAccessMiddleware(
  request: NextRequest,
  supabase: any,
  origin: string
): Promise<NextResponse | null> {
  const pathname = request.nextUrl.pathname;

  // Extract account slug from pathname /home/[account]/...
  const pathParts = pathname.split('/');
  if (pathParts.length < 3 || pathParts[1] !== 'home') {
    return null;
  }

  const accountSlug = pathParts[2];

  // Skip billing and pending-activation pages to avoid redirect loops
  if (pathname.includes('/billing') || pathname.includes('/pending-activation')) {
    return null;
  }

  try {
    // Get account info by slug
    const { data: account, error: accountError } = await supabase
      .from('accounts')
      .select('id, account_type')
      .eq('slug', accountSlug as any)
      .single() as any;

    if (accountError || !account) {
      return null;
    }

    // Only check for shipper and LSP accounts
    if (!account.account_type || (account.account_type !== 'shipper' && account.account_type !== 'lsp')) {
      return null;
    }

    // Check subscription access
    const { data: subscriptionStatus, error: rpcError } = await (supabase
      .rpc('check_subscription_access' as any, {
        target_account_id: account.id
      }) as any)
      .single();

    if (rpcError) {
      return null;
    }

    // If they don't have access, redirect to pending activation page with status info
    if (!subscriptionStatus?.has_access) {
      const pendingUrl = new URL(`/home/${accountSlug}/pending-activation`, origin);
      pendingUrl.searchParams.set('status', subscriptionStatus?.subscription_status || 'none');
      if (subscriptionStatus?.message) {
        pendingUrl.searchParams.set('message', subscriptionStatus.message);
      }
      return NextResponse.redirect(pendingUrl.href);
    }
  } catch (error) {
    // Don't block access on error - fail open
  }

  return null;
}

/**
 * Define URL patterns and their corresponding handlers.
 */
async function getPatterns() {
  let URLPattern = globalThis.URLPattern;

  if (!URLPattern) {
    const { URLPattern: polyfill } = await import('urlpattern-polyfill');
    URLPattern = polyfill as typeof URLPattern;
  }

  return [
    {
      pattern: new URLPattern({ pathname: '/keystatic/*?' }),
      handler: keysticMiddleware,
    },
    {
      pattern: new URLPattern({ pathname: '/api/keystatic/*?' }),
      handler: keysticMiddleware,
    },
    {
      pattern: new URLPattern({ pathname: '/admin/*?' }),
      handler: adminMiddleware,
    },
    {
      pattern: new URLPattern({ pathname: '/auth/*?' }),
      handler: async (req: NextRequest, res: NextResponse) => {
        const { data } = await getUser(req, res);

        // the user is logged out, so we don't need to do anything
        if (!data?.claims) {
          return;
        }

        // check if we need to verify MFA (user is authenticated but needs to verify MFA)
        const isVerifyMfa = req.nextUrl.pathname === pathsConfig.auth.verifyMfa;

        // Allow access to create-lsp-account for authenticated users
        const isCreateLspAccount = req.nextUrl.pathname === '/auth/create-lsp-account';

        // Allow access to accept-partner-invitation for authenticated users
        const isAcceptPartnerInvitation = req.nextUrl.pathname === '/auth/accept-partner-invitation';

        // If user is logged in and does not need to verify MFA, create LSP account, or accept partner invitation,
        // redirect to home page.
        if (!isVerifyMfa && !isCreateLspAccount && !isAcceptPartnerInvitation) {
          const nextPath = getSafeRedirectPath(
            req.nextUrl.searchParams.get('next'),
            pathsConfig.app.home,
          );

          return NextResponse.redirect(
            new URL(nextPath, req.nextUrl.origin).href,
          );
        }
      },
    },
    {
      pattern: new URLPattern({ pathname: '/home/*?' }),
      handler: async (req: NextRequest, res: NextResponse) => {
        const { data } = await getUser(req, res);
        const { origin, pathname: next } = req.nextUrl;

        // If user is not logged in, redirect to sign in page.
        if (!data?.claims) {
          const signIn = pathsConfig.auth.signIn;
          const redirectPath = `${signIn}?next=${next}`;

          return NextResponse.redirect(new URL(redirectPath, origin).href);
        }

        const supabase = createMiddlewareClient(req, res);

        const requiresMultiFactorAuthentication =
          await checkRequiresMultiFactorAuthentication(supabase);

        // If user requires multi-factor authentication, redirect to MFA page.
        if (requiresMultiFactorAuthentication) {
          return NextResponse.redirect(
            new URL(pathsConfig.auth.verifyMfa, origin).href,
          );
        }

        // Check subscription access for team accounts
        const subscriptionRedirect = await checkSubscriptionAccessMiddleware(
          req,
          supabase,
          origin
        );

        if (subscriptionRedirect) {
          return subscriptionRedirect;
        }
      },
    },
  ];
}

/**
 * Match URL patterns to specific handlers.
 * @param url
 */
async function matchUrlPattern(url: string) {
  const patterns = await getPatterns();
  const input = url.split('?')[0];

  for (const pattern of patterns) {
    const patternResult = pattern.pattern.exec(input);

    if (patternResult !== null && 'pathname' in patternResult) {
      return pattern.handler;
    }
  }
}

/**
 * Set a unique request ID for each request.
 * @param request
 */
function setRequestId(request: Request) {
  request.headers.set('x-correlation-id', crypto.randomUUID());
}

/**
 * @name createResponseWithSecureHeaders
 * @description Create a middleware with enhanced headers applied (if applied).
 * This is disabled by default. To enable set ENABLE_STRICT_CSP=true
 */
async function createResponseWithSecureHeaders() {
  const enableStrictCsp = process.env.ENABLE_STRICT_CSP ?? 'false';

  // we disable ENABLE_STRICT_CSP by default
  if (enableStrictCsp === 'false') {
    return {};
  }

  const { createCspResponse } = await import('./lib/create-csp-response');

  return createCspResponse();
}
