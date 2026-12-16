import Link from 'next/link';

import { SignUpMethodsContainer } from '@kit/auth/sign-up';
import { getSupabaseServerAdminClient } from '@kit/supabase/server-admin-client';
import { Button } from '@kit/ui/button';
import { Heading } from '@kit/ui/heading';
import { Trans } from '@kit/ui/trans';

import authConfig from '~/config/auth.config';
import pathsConfig from '~/config/paths.config';
import { createI18nServerInstance } from '~/lib/i18n/i18n.server';
import { withI18n } from '~/lib/i18n/with-i18n';

import {
  type SignUpSearchParams,
  loadSignUpInvitation,
} from './_lib/server/load-sign-up-invitation';

export const generateMetadata = async () => {
  const i18n = await createI18nServerInstance();

  return {
    title: i18n.t('auth:signUp'),
  };
};

interface Props {
  searchParams: Promise<SignUpSearchParams>;
}

const paths = {
  callback: pathsConfig.auth.callback,
  appHome: pathsConfig.app.home,
};

async function SignUpPage({ searchParams }: Props) {
  // Sign-up is by invitation only (TRZ-316). The form is shown only for a link that carries the
  // token of an open invitation; the database refuses any other new account (migration dom137).
  const invitation = await loadSignUpInvitation(
    getSupabaseServerAdminClient(),
    await searchParams,
  );

  if (!invitation) {
    return <InvitationOnlyNotice />;
  }

  return (
    <>
      <div className={'flex flex-col items-center gap-1'}>
        <Heading level={4} className={'tracking-tight'}>
          <Trans i18nKey={'auth:signUpHeading'} />
        </Heading>

        <p className={'text-muted-foreground text-sm'}>
          <Trans i18nKey={'auth:signUpSubheading'} />
        </p>
      </div>

      <SignUpMethodsContainer
        providers={authConfig.providers}
        displayTermsCheckbox={authConfig.displayTermsCheckbox}
        paths={paths}
        captchaSiteKey={authConfig.captchaTokenSiteKey}
      />

      <div className={'flex justify-center'}>
        <Button asChild variant={'link'} size={'sm'}>
          <Link href={pathsConfig.auth.signIn} prefetch={true}>
            <Trans i18nKey={'auth:alreadyHaveAnAccount'} />
          </Link>
        </Button>
      </div>
    </>
  );
}

function InvitationOnlyNotice() {
  return (
    <div
      className={'flex flex-col items-center gap-4 text-center'}
      data-test={'sign-up-invitation-only'}
    >
      <Heading level={4} className={'tracking-tight'}>
        <Trans i18nKey={'auth:signUpInvitationOnlyHeading'} />
      </Heading>

      <p className={'text-muted-foreground text-sm'}>
        <Trans i18nKey={'auth:signUpInvitationOnlyBody'} />
      </p>

      <Button asChild variant={'link'} size={'sm'}>
        <Link href={pathsConfig.auth.signIn} prefetch={true}>
          <Trans i18nKey={'auth:alreadyHaveAnAccount'} />
        </Link>
      </Button>
    </div>
  );
}

export default withI18n(SignUpPage);
