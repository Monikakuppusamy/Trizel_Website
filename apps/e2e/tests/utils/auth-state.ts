import { join } from 'node:path';
import { cwd } from 'node:process';

export const AUTH_STATES = {
  TEST_USER: join(cwd(), '.auth/test@trizel.ai.json'),
  OWNER_USER: join(cwd(), '.auth/owner@trizel.ai.json'),
  SUPER_ADMIN: join(cwd(), '.auth/super-admin@trizel.ai.json'),
} as const;

export type AuthState = keyof typeof AUTH_STATES;
