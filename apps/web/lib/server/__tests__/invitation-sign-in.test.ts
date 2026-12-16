/**
 * TRZ-032 · an invite link never signs in an account that already exists.
 *
 * prepareInvitationSignIn asks Auth for an INVITE link only. Auth refuses one for a registered
 * address (`email_exists`), and that refusal is what routes the visitor to the normal sign-in.
 * A magic link is never requested, so there is no path from an invite token to someone's
 * existing session. Remove the existing-user branch, or ask for a magic link, and these fail.
 */
import { describe, expect, it, vi } from 'vitest';

import {
  existingUserSignInPath,
  prepareInvitationSignIn,
} from '../invitation-sign-in';

type GenerateLinkResult = {
  data: { properties?: { action_link?: string } } | null;
  error: { code?: string; status?: number; message: string } | null;
};

function adminClientReturning(result: GenerateLinkResult) {
  const generateLink = vi.fn().mockResolvedValue(result);
  const client = { auth: { admin: { generateLink } } };

  return {
    generateLink,
    client: client as unknown as Parameters<typeof prepareInvitationSignIn>[0],
  };
}

describe('prepareInvitationSignIn', () => {
  it('sends an existing user to sign-in, with no token to sign them in', async () => {
    const { client, generateLink } = adminClientReturning({
      data: null,
      error: {
        code: 'email_exists',
        status: 422,
        message: 'already registered',
      },
    });

    const result = await prepareInvitationSignIn(client, 'owner@example.com');

    expect(result).toEqual({ kind: 'existing-user' });
    expect(result).not.toHaveProperty('tokenHash');
    expect(generateLink).toHaveBeenCalledWith({
      type: 'invite',
      email: 'owner@example.com',
    });
  });

  it('treats a bare 422 from an older Auth server as an existing user', async () => {
    const { client } = adminClientReturning({
      data: null,
      error: {
        status: 422,
        message: 'A user with this email address has already been registered',
      },
    });

    await expect(
      prepareInvitationSignIn(client, 'owner@example.com'),
    ).resolves.toEqual({
      kind: 'existing-user',
    });
  });

  it('gives a new address the token from its invite link', async () => {
    const { client } = adminClientReturning({
      data: {
        properties: {
          action_link:
            'https://auth.example.com/verify?token=fresh-hash&type=invite',
        },
      },
      error: null,
    });

    await expect(
      prepareInvitationSignIn(client, 'new@example.com'),
    ).resolves.toEqual({
      kind: 'new-user',
      tokenHash: 'fresh-hash',
    });
  });

  it('never asks Auth for a magic link', async () => {
    const { client, generateLink } = adminClientReturning({
      data: null,
      error: {
        code: 'email_exists',
        status: 422,
        message: 'already registered',
      },
    });

    await prepareInvitationSignIn(client, 'owner@example.com');

    for (const [args] of generateLink.mock.calls) {
      expect(args.type).toBe('invite');
    }
  });

  it('throws on any other Auth error rather than guessing', async () => {
    const { client } = adminClientReturning({
      data: null,
      error: { status: 500, message: 'Auth is down' },
    });

    await expect(
      prepareInvitationSignIn(client, 'new@example.com'),
    ).rejects.toMatchObject({
      message: 'Auth is down',
    });
  });

  it('throws when the invite link carries no token', async () => {
    const { client } = adminClientReturning({
      data: {
        properties: {
          action_link: 'https://auth.example.com/verify?type=invite',
        },
      },
      error: null,
    });

    await expect(
      prepareInvitationSignIn(client, 'new@example.com'),
    ).rejects.toThrow('Token not found');
  });
});

describe('existingUserSignInPath', () => {
  it('goes to sign-in and comes back to /join with the invite token', () => {
    const url = new URL(
      existingUserSignInPath('abc-123'),
      'http://localhost:3000',
    );

    expect(url.pathname).toBe('/auth/sign-in');
    expect(url.searchParams.get('invite_token')).toBe('abc-123');
    expect(url.searchParams.get('next')).toBe('/join?invite_token=abc-123');
  });
});
