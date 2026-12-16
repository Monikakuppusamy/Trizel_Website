import { PersonalAccountSettingsContainer } from '@kit/accounts/personal-account-settings';
import { getSupabaseServerClient } from '@kit/supabase/server-client';
import { PageBody } from '@kit/ui/page';

import { BaseCurrencyCard } from '~/components/base-currency-card';
import {
  DEFAULT_BASE_CURRENCY,
  loadCurrencyOptions,
} from '~/lib/server/resolve-base-currency';
import authConfig from '~/config/auth.config';
import featureFlagsConfig from '~/config/feature-flags.config';
import pathsConfig from '~/config/paths.config';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';
import { requireUserInServerComponent } from '~/lib/server/require-user-in-server-component';

// Show email option if password, magic link, or OTP is enabled
const showEmailOption =
  authConfig.providers.password ||
  authConfig.providers.magicLink ||
  authConfig.providers.otp;

const features = {
  showLinkEmailOption: showEmailOption,
  enablePasswordUpdate: authConfig.providers.password,
  enableAccountDeletion: featureFlagsConfig.enableAccountDeletion,
  enableAccountLinking: authConfig.enableIdentityLinking,
};

const providers = authConfig.providers.oAuth;

const callbackPath = pathsConfig.auth.callback;
const accountSettingsPath = pathsConfig.app.accountSettings;

const paths = {
  callback: callbackPath + `?next=${accountSettingsPath}`,
};

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();
  const title = i18n.t('account:settingsTab');

  return {
    title,
  };
};

async function PersonalAccountSettingsPage() {
  const user = await requireUserInServerComponent();
  const client = getSupabaseServerClient();

  // A personal account's id IS the user id, so this reads that user's own row.
  const [{ data: personalAccount }, currencies] = await Promise.all([
    client
      .from('accounts')
      .select('base_currency')
      .eq('id', user.id)
      .maybeSingle(),
    loadCurrencyOptions(),
  ]);

  const personalBaseCurrency =
    (personalAccount as { base_currency?: string | null } | null)?.base_currency ??
    null;

  return (
    <PageBody>
      <div className={'flex w-full flex-1 flex-col gap-y-6 lg:max-w-2xl'}>
        <PersonalAccountSettingsContainer
          userId={user.id}
          features={features}
          paths={paths}
          providers={providers}
        />

        <BaseCurrencyCard
          accountId={user.id}
          currentValue={personalBaseCurrency}
          resolvedValue={personalBaseCurrency ?? DEFAULT_BASE_CURRENCY}
          currencies={currencies}
          scope="personal"
        />
      </div>
    </PageBody>
  );
}

export default withI18n(PersonalAccountSettingsPage);
