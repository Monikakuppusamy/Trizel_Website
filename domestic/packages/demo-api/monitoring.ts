/**
 * TRZ-086 · Sentry for the domestic backend API (Sentry project trizel-api).
 *
 * OFF UNLESS CONFIGURED. Nothing is sent unless SENTRY_DSN is set. The DSN is not a secret (it only lets an app send
 * errors) but it is set per environment in the API's host settings, never in a tracked file.
 *
 * ENVIRONMENT. SENTRY_ENVIRONMENT, exactly "staging" or "production" on those environments, because the Sentry alerts
 * match on the name. Unset, the events say "development", so a missing setting never sets off the production alerts.
 *
 * ERRORS ONLY. The API reports exceptions: those its request handler turns into a 500 (captureServerError), and
 * unhandled ones (the SDK's default handlers). Performance tracing is not turned on.
 *
 * PERSONAL DATA. The same rule as apps/web (packages/monitoring/sentry/src/sentry-options.ts): Sentry stores data in
 * the US and Broekman's data stays in India, so only stack traces and error messages leave. sendDefaultPii is off, and
 * scrubEvent removes the user, the request body, headers, cookies, query string and env, the extra data and the
 * breadcrumbs, and cuts query strings from URLs. captureServerError tags an event with the route path only.
 *
 * A REQUEST BODY THAT IS NOT JSON is the caller's mistake, not a server error: the request handler answers it with 400
 * and does not report it (isMalformedJsonBody). JSON.parse's message quotes the body it could not read, an email or a
 * password among it, so scrubEvent also replaces the message of any SyntaxError that still reaches Sentry with its type.
 */
import * as Sentry from '@sentry/node';

type SentryOptions = NonNullable<Parameters<typeof Sentry.init>[0]>;
export type ApiErrorEvent = Parameters<NonNullable<SentryOptions['beforeSend']>>[0];

/** The environment name the alerts match on; "development" when unset. */
export function sentryEnvironment(value = process.env.SENTRY_ENVIRONMENT): string {
  const name = value?.trim();

  return name ? name : 'development';
}

/** The names the alerts know. Anything else is sent as it is, and no alert sees it. */
export const KNOWN_ENVIRONMENTS = ['development', 'staging', 'production'];

/** A warning for the startup line when SENTRY_ENVIRONMENT is set to a name no alert matches (say "prod"); else null. */
export function sentryEnvironmentWarning(value = process.env.SENTRY_ENVIRONMENT): string | null {
  const name = value?.trim();

  if (!name || KNOWN_ENVIRONMENTS.includes(name)) {
    return null;
  }

  return `SENTRY_ENVIRONMENT is "${name}", which no Sentry alert matches; use one of ${KNOWN_ENVIRONMENTS.join(', ')}`;
}

/** True for the error JSON.parse throws on a request body that is not JSON. */
export function isMalformedJsonBody(error: unknown): boolean {
  return error instanceof SyntaxError && /JSON/.test(error.message);
}

/** What a SyntaxError's message becomes in an event: JSON.parse quotes the text it could not read. */
export const SYNTAX_ERROR_VALUE = 'SyntaxError (message removed: it can quote the request body)';

/** A URL or path without its query string or fragment. */
export function withoutQuery(url: string): string {
  const cut = url.search(/[?#]/);

  return cut === -1 ? url : url.slice(0, cut);
}

/** Keeps the exception, its stack trace, the message, the environment and the route path. Mutates and returns the event. */
export function scrubEvent<T extends ApiErrorEvent>(event: T): T {
  delete event.user;
  delete event.extra;
  delete event.breadcrumbs;

  if (event.request) {
    const { url, method } = event.request;

    event.request = {
      ...(url ? { url: withoutQuery(url) } : {}),
      ...(method ? { method } : {}),
    };
  }

  if (event.transaction) {
    event.transaction = withoutQuery(event.transaction);
  }

  for (const exception of event.exception?.values ?? []) {
    if (exception.type === 'SyntaxError') {
      exception.value = SYNTAX_ERROR_VALUE;
    }
  }

  return event;
}

let started = false;

/** Starts Sentry when SENTRY_DSN is set; returns whether it did. Safe to call more than once. */
export function initMonitoring(env: NodeJS.ProcessEnv = process.env): boolean {
  const dsn = env.SENTRY_DSN?.trim();

  if (!dsn || started) {
    return started;
  }

  Sentry.init({
    dsn,
    environment: sentryEnvironment(env.SENTRY_ENVIRONMENT),
    sendDefaultPii: false,
    beforeSend: (event) => scrubEvent(event),
  });
  started = true;

  return true;
}

/** Reports an exception the request handler answered with a 500. Tagged with the route path only. */
export function captureServerError(error: unknown, path: string): void {
  if (!started) {
    return;
  }

  Sentry.captureException(error, { tags: { route: withoutQuery(path) } });
}
