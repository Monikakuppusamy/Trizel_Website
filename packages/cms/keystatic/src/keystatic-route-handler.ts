import { makeRouteHandler } from '@keystatic/next/route-handler';

import { keyStaticConfig } from './keystatic.config';

/**
 * @name keystaticRouteHandlers
 * @description Route handlers for keystatic
 * Note: Authentication should be handled at the app level in the route file
 */
export const keystaticRouteHandlers = makeRouteHandler({
  config: keyStaticConfig,
});
