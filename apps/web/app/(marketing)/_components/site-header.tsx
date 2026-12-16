import { JWTUserData } from '@kit/supabase/types';
import { Header } from '@kit/ui/marketing';

import { AppLogo } from '~/components/app-logo';

import { SiteHeaderAccountSection } from './site-header-account-section';
import { SiteNavigation } from './site-navigation';

export function SiteHeader(props: { user?: JWTUserData | null }) {
  return (
    <Header
      className="border-border border-b"
      logo={<AppLogo />}
      navigation={<SiteNavigation signedIn={Boolean(props.user)} />}
      actions={<SiteHeaderAccountSection user={props.user ?? null} />}
    />
  );
}
