import { CmsType } from '@kit/cms-types';
import { createRegistry } from '@kit/shared/registry';

// Falls back to 'keystatic' for the same reason as create-cms-client.ts: an
// unset CMS_CLIENT would otherwise resolve no renderer at all.
const CMS_CLIENT = (process.env.CMS_CLIENT as CmsType) || 'keystatic';

interface ContentRendererProps {
  content: unknown;
  type?: CmsType;
}

// Create a registry for CMS client implementations
const cmsContentRendererRegistry = createRegistry<
  React.ComponentType<ContentRendererProps>,
  CmsType
>();

export async function ContentRenderer({
  content,
  type = CMS_CLIENT,
}: ContentRendererProps) {
  const Renderer = await cmsContentRendererRegistry.get(type);

  if (Renderer) {
    return <Renderer content={content} />;
  }

  // fallback to the raw content if no renderer is found
  return content as React.ReactNode;
}

cmsContentRendererRegistry.register('keystatic', async () => {
  const { KeystaticContentRenderer } = await import('@kit/keystatic/renderer');

  return KeystaticContentRenderer;
});

cmsContentRendererRegistry.register('wordpress', async () => {
  const { WordpressContentRenderer } = await import('@kit/wordpress/renderer');

  return WordpressContentRenderer;
});

cmsContentRendererRegistry.register('supabase', async () => {
  const { SupabaseContentRenderer } = await import('@kit/cms-supabase/renderer');

  return SupabaseContentRenderer;
});
