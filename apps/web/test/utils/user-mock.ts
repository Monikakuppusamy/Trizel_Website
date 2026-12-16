import type { User } from '@supabase/supabase-js';
import type { Tables } from '@kit/supabase/database';

export function createMockUser(overrides?: Partial<User>): User {
  return {
    id: 'test-user-id',
    email: 'test@example.com',
    phone: undefined,
    app_metadata: {},
    user_metadata: {
      name: 'Test User',
    },
    aud: 'authenticated',
    role: 'authenticated',
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    confirmation_sent_at: undefined,
    confirmed_at: new Date().toISOString(),
    email_confirmed_at: new Date().toISOString(),
    phone_confirmed_at: undefined,
    last_sign_in_at: new Date().toISOString(),
    recovery_sent_at: undefined,
    new_email: undefined,
    new_phone: undefined,
    invited_at: undefined,
    action_link: undefined,
    ...overrides,
  };
}

export function createMockAuthUser(): {
  id: string;
  email: string;
  name: string;
} {
  return {
    id: 'test-user-id',
    email: 'test@example.com',
    name: 'Test User',
  };
}