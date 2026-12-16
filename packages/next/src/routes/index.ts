import 'server-only';

import { redirect } from 'next/navigation';
import { NextRequest, NextResponse } from 'next/server';

import type { SupabaseClient } from '@supabase/supabase-js';

import { z } from 'zod';

import { verifyCaptchaToken } from '@kit/auth/captcha/server';
import type { Database } from '@kit/supabase/database';
import { requireUser } from '@kit/supabase/require-user';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { JWTUserData } from '@kit/supabase/types';

type AppPermission = Database['public']['Enums']['app_permissions'];

/**
 * What a permission's `accountId` getter is given: the request after auth and schema validation,
 * so the account can come from the route params, the path or the validated body.
 */
export interface PermissionContext {
  request: NextRequest;
  user: JWTUserData;
  body: unknown;
  params: Record<string, string>;
}

/**
 * A permission the signed-in user must hold on an account before the handler runs.
 *
 * It is asked through `has_permission` with the signed-in user's own client, never an admin
 * client. It fails closed: a false answer, an RPC error, an empty account id or a getter that
 * throws all return 403 and the handler is not called.
 *
 * `accountId` must return the account the handler reads from and writes to: a check on one
 * account protects nothing done to another. The id it returned is handed to the handler as
 * `checkedAccountId`, so the handler can use the checked account rather than derive it again.
 */
export interface RoutePermission {
  name: AppPermission;
  accountId: (ctx: PermissionContext) => string;
  /** The `error` text of the 403 body. */
  message?: string;
}

interface Config<Schema> {
  auth?: boolean;
  captcha?: boolean;
  schema?: Schema;
  permission?: RoutePermission;
}

const DEFAULT_PERMISSION_MESSAGE =
  'You do not have permission to perform this action';

interface HandlerParams<
  Schema extends z.ZodType | undefined,
  RequireAuth extends boolean | undefined,
  Permission = undefined,
> {
  request: NextRequest;
  user: RequireAuth extends false ? undefined : JWTUserData;
  body: Schema extends z.ZodType ? z.infer<Schema> : undefined;
  params: Record<string, string>;
  /** The account the `permission` option was checked on; undefined without the option. */
  checkedAccountId: Permission extends RoutePermission ? string : undefined;
}

/**
 * Enhanced route handler function.
 *
 * This function takes a request and parameters object as arguments and returns a route handler function.
 * The route handler function can be used to handle HTTP requests and apply additional enhancements
 * based on the provided parameters.
 *
 * Usage:
 * export const POST = enhanceRouteHandler(
 *   ({ request, body, user }) => {
 *     return new Response(`Hello, ${body.name}!`);
 *   },
 *   {
 *     schema: z.object({
 *       name: z.string(),
 *     }),
 *   },
 * );
 *
 * To require a permission on an account, add `permission`:
 *
 *   {
 *     permission: {
 *       name: PERMISSIONS.partnersManage,
 *       accountId: ({ params }: PermissionContext) => params.accountId!,
 *     },
 *   }
 *
 * Annotate the getter's parameter as above. Without it the getter is context-sensitive and
 * TypeScript stops inferring the config, so `body` and `user` lose their types in the handler.
 *
 */
export const enhanceRouteHandler = <
  Body,
  Params extends Config<z.ZodType<Body, z.ZodTypeDef>>,
>(
  // Route handler function
  handler:
    | ((
        params: HandlerParams<
          Params['schema'],
          Params['auth'],
          Params['permission']
        >,
      ) => NextResponse | Response)
    | ((
        params: HandlerParams<
          Params['schema'],
          Params['auth'],
          Params['permission']
        >,
      ) => Promise<NextResponse | Response>),
  // Parameters object
  params?: Params,
) => {
  /**
   * Route handler function.
   *
   * This function takes a request object as an argument and returns a response object.
   */
  return async function routeHandler(
    request: NextRequest,
    routeParams: {
      params: Promise<Record<string, string>>;
    },
  ) {
    type UserParam = Params['auth'] extends false ? undefined : JWTUserData;

    let user: UserParam = undefined as UserParam;

    // Check if the captcha token should be verified
    const shouldVerifyCaptcha = params?.captcha ?? false;

    // Verify the captcha token if required and setup
    if (shouldVerifyCaptcha) {
      const token = captchaTokenGetter(request);

      // If the captcha token is not provided, return a 400 response.
      if (token) {
        await verifyCaptchaToken(token);
      } else {
        return new Response('Captcha token is required', { status: 400 });
      }
    }

    const client = getSupabaseServerClient();

    const shouldVerifyAuth = params?.auth ?? true;

    // Check if the user should be authenticated
    if (shouldVerifyAuth) {
      // Get the authenticated user
      const auth = await requireUser(client);

      // If the user is not authenticated, redirect to the specified URL.
      if (auth.error) {
        return redirect(auth.redirectTo);
      }

      user = auth.data as UserParam;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let body: any;

    if (params?.schema) {
      // clone the request to read the body
      // so that we can pass it to the handler safely
      const json = await request.clone().json();
      const parsedBody = await params.schema.safeParseAsync(json);

      if (parsedBody.success) {
        body = parsedBody.data;
      } else {
        return NextResponse.json(
          { error: parsedBody.error.message || 'Invalid request body' },
          { status: 400 },
        );
      }
    }

    const resolvedParams = await routeParams.params;

    type CheckedAccountId = HandlerParams<
      Params['schema'],
      Params['auth'],
      Params['permission']
    >['checkedAccountId'];

    let checkedAccountId = undefined as CheckedAccountId;

    if (params?.permission) {
      const allowedOn = await userHasPermission(client, params.permission, {
        request,
        user: user as JWTUserData,
        body,
        params: resolvedParams,
      });

      if (allowedOn === null) {
        return NextResponse.json(
          { error: params.permission.message ?? DEFAULT_PERMISSION_MESSAGE },
          { status: 403 },
        );
      }

      checkedAccountId = allowedOn as CheckedAccountId;
    }

    return handler({
      request,
      body,
      user,
      params: resolvedParams,
      checkedAccountId,
    });
  };
};

/**
 * Ask `has_permission` as the signed-in user. Returns the account the permission is held on, or
 * null for a refusal. Every path that is not a plain `true` is a refusal.
 */
async function userHasPermission(
  client: SupabaseClient<Database>,
  permission: RoutePermission,
  ctx: PermissionContext,
): Promise<string | null> {
  // A permission without a signed-in user (a route with `auth: false`) can never be held.
  if (!ctx.user?.id) {
    return null;
  }

  let accountId: string;

  try {
    accountId = permission.accountId(ctx);
  } catch {
    return null;
  }

  if (typeof accountId !== 'string' || accountId.length === 0) {
    return null;
  }

  try {
    const { data, error } = await client.rpc('has_permission', {
      user_id: ctx.user.id,
      account_id: accountId,
      permission_name: permission.name,
    });

    return !error && data === true ? accountId : null;
  } catch {
    return null;
  }
}

/**
 * Get the captcha token from the request headers.
 * @param request
 */
function captchaTokenGetter(request: NextRequest) {
  return request.headers.get('x-captcha-token');
}
