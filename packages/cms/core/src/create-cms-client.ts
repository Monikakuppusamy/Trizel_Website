import { CmsClient, CmsType } from '@kit/cms-types';
import { createRegistry } from '@kit/shared/registry';

/**
 * The type of CMS client to use.
 *
 * Falls back to 'keystatic' when unset. Without a default, an environment that
 * forgets to set CMS_CLIENT resolves to `undefined`, and the registry throws
 * `Implementation "undefined" not found` - which the blog list page swallows
 * into an empty list and the post page surfaces as a 500.
 */
const CMS_CLIENT = (process.env.CMS_CLIENT as CmsType) || 'keystatic';

// Create a registry for CMS client implementations
const cmsRegistry = createRegistry<CmsClient, CmsType>();

// Register the WordPress CMS client implementation
cmsRegistry.register('wordpress', async () => {
  const { createWordpressClient } = await import('@kit/wordpress');
  return createWordpressClient();
});

// Register the Keystatic CMS client implementation
cmsRegistry.register('keystatic', async () => {
  const { createKeystaticClient } = await import('@kit/keystatic');
  return createKeystaticClient();
});

// Register the Supabase CMS client implementation. This backs the public blog
// only; `documentation` and `changelog` are still read from Keystatic.
cmsRegistry.register('supabase', async () => {
  const { createSupabaseCmsClient } = await import('@kit/cms-supabase');
  return createSupabaseCmsClient();
});

/**
 * Creates a CMS client based on the specified type.
 *
 * @param {CmsType} type - The type of CMS client to create. Defaults to the value of the CMS_CLIENT environment variable.
 * @returns {Promise<CmsClient>} A Promise that resolves to the created CMS client.
 * @throws {Error} If the specified CMS type is unknown.
 */
export async function createCmsClient(type: CmsType = CMS_CLIENT) {
  return cmsRegistry.get(type);
}
