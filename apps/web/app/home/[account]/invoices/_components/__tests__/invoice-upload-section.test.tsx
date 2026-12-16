/**
 * Tests for InvoiceUploadSection (Phase 49 EMDOMAIN-01 regression guard)
 *
 * Locks in env-driven rendering of the invoices+{slug}@{domain} placeholder
 * inside the upload section. Heavy collaborators are mocked because the
 * component imports server actions, realtime hooks, and the Supabase client.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Mock server-action imports
vi.mock('../../_lib/server/upload-actions', () => ({
  uploadInvoiceFilesAction: vi.fn(() => Promise.resolve({ success: true })),
  retryProcessingAction: vi.fn(() => Promise.resolve({ success: true })),
}));

vi.mock('../../_lib/server/background-processing-actions', () => ({
  triggerBackgroundProcessingAction: vi.fn(() =>
    Promise.resolve({ success: true }),
  ),
  getPendingInvoicesCountAction: vi.fn(() => Promise.resolve({ count: 0 })),
}));

// Mock the realtime hook. Real shape: { statuses: Map, isConnected: boolean }.
vi.mock('../../_lib/hooks/use-invoice-realtime', () => ({
  useMultipleInvoicesRealtime: () => ({
    statuses: new Map(),
    isConnected: false,
  }),
}));

// Mock the supabase hook
vi.mock('@kit/supabase/hooks/use-supabase', () => ({
  useSupabase: () => ({
    from: () => ({
      select: () => ({ eq: () => Promise.resolve({ data: [] }) }),
    }),
  }),
}));

// Mock the CSV upload child component
vi.mock('../invoice-csv-upload', () => ({
  InvoiceCsvUpload: () =>
    React.createElement('div', { 'data-testid': 'csv-upload-mock' }),
}));

// Mock toast (mirrors sonner@2.0.7 contract)
vi.mock('@kit/ui/sonner', () => ({
  toast: {
    promise: vi.fn((promise: Promise<unknown>) => ({ unwrap: () => promise })),
    success: vi.fn(),
    error: vi.fn(),
  },
}));

describe('InvoiceUploadSection placeholder (Phase 49 EMDOMAIN-01 regression guard)', () => {
  const originalEnv = process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN;

  afterEach(() => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = originalEnv;
    vi.resetModules();
  });

  it('renders invoices placeholder using NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=dev.trizel.ai', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'dev.trizel.ai';
    vi.resetModules();
    const { InvoiceUploadSection } = await import('../invoice-upload-section');
    const { container } = render(
      <InvoiceUploadSection
        accountSlug="lovisa"
        accountId="00000000-0000-0000-0000-000000000000"
      />,
    );
    // The placeholder lives inside a <code> element; textContent assembles
    // "invoices+", the accountSlug literal, "@", and the env value.
    const codeEl = container.querySelector('code');
    expect(codeEl).not.toBeNull();
    expect(codeEl!.textContent?.replace(/\s+/g, '')).toBe(
      'invoices+lovisa@dev.trizel.ai',
    );
  });

  it('renders invoices placeholder using NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=qa.trizel.ai', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'qa.trizel.ai';
    vi.resetModules();
    const { InvoiceUploadSection } = await import('../invoice-upload-section');
    const { container } = render(
      <InvoiceUploadSection
        accountSlug="lovisa"
        accountId="00000000-0000-0000-0000-000000000000"
      />,
    );
    const codeEl = container.querySelector('code');
    expect(codeEl).not.toBeNull();
    expect(codeEl!.textContent?.replace(/\s+/g, '')).toBe(
      'invoices+lovisa@qa.trizel.ai',
    );
  });
});
