import { requireUser } from '@kit/supabase/require-user';
import { getSupabaseServerClient } from '@kit/supabase/server-client';

import { MarketingTheme } from '~/(marketing)/_components/marketing-theme';
import { SiteFooter } from '~/(marketing)/_components/site-footer';
import { SiteHeader } from '~/(marketing)/_components/site-header';
import { withI18n } from '~/lib/i18n/with-i18n';

async function SiteLayout(props: React.PropsWithChildren) {
  const client = getSupabaseServerClient();
  const user = await requireUser(client, { verifyMfa: false });

  return (
    <MarketingTheme>
      <div className={'flex min-h-[100vh] flex-col'}>
        <SiteHeader user={user.data} />

        {props.children}

        <SiteFooter />
      </div>
    </MarketingTheme>
  );
}

export default withI18n(SiteLayout);
