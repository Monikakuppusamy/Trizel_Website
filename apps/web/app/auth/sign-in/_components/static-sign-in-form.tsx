'use client';

import { useState } from 'react';

import { Alert, AlertDescription } from '@kit/ui/alert';
import { Button } from '@kit/ui/button';
import { Input } from '@kit/ui/input';
import { Label } from '@kit/ui/label';

/**
 * Display-only sign-in form. This version of the site has no authentication
 * backend, so submitting shows a message instead of signing anyone in.
 */
export function StaticSignInForm() {
  const [submitted, setSubmitted] = useState(false);

  return (
    <form
      className={'flex w-full flex-col gap-4'}
      onSubmit={(event) => {
        event.preventDefault();
        setSubmitted(true);
      }}
    >
      <div className={'flex flex-col gap-2'}>
        <Label htmlFor="email">Email</Label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          data-test="sign-in-email-input"
        />
      </div>

      <div className={'flex flex-col gap-2'}>
        <Label htmlFor="password">Password</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          data-test="sign-in-password-input"
        />
      </div>

      {submitted && (
        <Alert>
          <AlertDescription>
            Sign-in is not available in this version of the site.
          </AlertDescription>
        </Alert>
      )}

      <Button type="submit" className={'w-full'} data-test="sign-in-submit">
        Sign in
      </Button>
    </form>
  );
}
