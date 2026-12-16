import '@testing-library/jest-dom';
import { vi } from 'vitest';
import { TextEncoder, TextDecoder } from 'util';
import React from 'react';

// Env vars required by transitively-loaded services (team-accounts/email)
// when test files import full page-shell components like InvoiceDetailViewClient.
// Set them before any module evaluation kicks in.
process.env.NEXT_PUBLIC_SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000';
process.env.NEXT_PUBLIC_PRODUCT_NAME = process.env.NEXT_PUBLIC_PRODUCT_NAME ?? 'TestProduct';
process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN =
  process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN ?? 'test.trizel.ai';
process.env.EMAIL_SENDER = process.env.EMAIL_SENDER ?? 'noreply@test.trizel.ai';
process.env.EMAIL_FROM = process.env.EMAIL_FROM ?? 'Trizel <noreply@test.trizel.ai>';
process.env.SUPPORT_EMAIL = process.env.SUPPORT_EMAIL ?? 'support@test.trizel.ai';

// Polyfill for TextEncoder/TextDecoder
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder as any;

// Mock window.matchMedia
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(), // deprecated
    removeListener: vi.fn(), // deprecated
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// Mock next/navigation
vi.mock('next/navigation', () => ({
  useRouter: () => ({
    push: vi.fn(),
    replace: vi.fn(),
    prefetch: vi.fn(),
    back: vi.fn(),
  }),
  useSearchParams: () => ({
    get: vi.fn(),
  }),
  usePathname: () => '/',
  useParams: () => ({}),
}));

// Mock next/headers
vi.mock('next/headers', () => ({
  cookies: () => ({
    get: vi.fn(),
    set: vi.fn(),
    delete: vi.fn(),
  }),
  headers: () => new Map(),
}));

// Mock @kit/ui components using React.createElement
vi.mock('@kit/ui/card', () => ({
  Card: ({ children, className }: any) => React.createElement('div', { className, 'data-testid': 'card' }, children),
  CardContent: ({ children }: any) => React.createElement('div', { 'data-testid': 'card-content' }, children),
  CardDescription: ({ children }: any) => React.createElement('div', { 'data-testid': 'card-description' }, children),
  CardHeader: ({ children }: any) => React.createElement('div', { 'data-testid': 'card-header' }, children),
  CardTitle: ({ children }: any) => React.createElement('h3', { 'data-testid': 'card-title' }, children),
}));

vi.mock('@kit/ui/badge', () => ({
  Badge: ({ children, variant, className }: any) => React.createElement('span', { 'data-variant': variant, className, 'data-testid': 'badge' }, children),
}));

vi.mock('@kit/ui/separator', () => ({
  Separator: ({ className }: any) => React.createElement('hr', { className, 'data-testid': 'separator' }),
}));

vi.mock('@kit/ui/table', () => ({
  Table: ({ children }: any) => React.createElement('table', { 'data-testid': 'table' }, children),
  TableBody: ({ children }: any) => React.createElement('tbody', {}, children),
  TableCell: ({ children, className }: any) => React.createElement('td', { className }, children),
  TableHead: ({ children, className }: any) => React.createElement('th', { className }, children),
  TableHeader: ({ children }: any) => React.createElement('thead', {}, children),
  TableRow: ({ children }: any) => React.createElement('tr', {}, children),
}));

vi.mock('@kit/ui/sonner', () => ({
  toast: {
    promise: vi.fn((promise) => promise),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

// Mock environment variables
process.env.NEXT_PUBLIC_SUPABASE_URL = 'http://localhost:54321';
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'test-anon-key';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
