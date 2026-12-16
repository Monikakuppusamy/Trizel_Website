/**
 * Tests for EmailCardPlaceholder (Phase 49 EMDOMAIN-01 regression guard)
 *
 * Locks in env-driven rendering of the shipment+{slug}@{domain} placeholder.
 * If a future contributor reintroduces a hardcoded 'trizel.ai' literal in
 * the component, these tests fail.
 *
 * TRZ-526: the card shows only while shipment email ingestion is on; with the
 * flag off it renders nothing (no "Coming Soon" card).
 *
 * Pattern: set process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN per test, then
 * vi.resetModules() + dynamic import so the shared lib/env/email-domain.ts
 * Zod schema re-parses against the new value before the component imports it.
 */

import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

function setEmailIngestion(enabled: boolean) {
  vi.doMock('~/config/feature-flags.config', () => ({
    default: { enableShipmentEmailIngestion: enabled },
  }));
}

describe('EmailCardPlaceholder (Phase 49 EMDOMAIN-01 regression guard)', () => {
  const originalEnv = process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN;

  afterEach(() => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = originalEnv;
    vi.doUnmock('~/config/feature-flags.config');
    vi.resetModules();
  });

  it('renders shipment placeholder using NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=dev.trizel.ai', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'dev.trizel.ai';
    vi.resetModules();
    setEmailIngestion(true);
    const { EmailCardPlaceholder } = await import('../email-card-placeholder');
    render(<EmailCardPlaceholder accountSlug="lovisa" />);
    expect(screen.getByText('shipment+lovisa@dev.trizel.ai')).toBeInTheDocument();
  });

  it('renders shipment placeholder using NEXT_PUBLIC_EMAIL_INGEST_DOMAIN=qa.trizel.ai', async () => {
    process.env.NEXT_PUBLIC_EMAIL_INGEST_DOMAIN = 'qa.trizel.ai';
    vi.resetModules();
    setEmailIngestion(true);
    const { EmailCardPlaceholder } = await import('../email-card-placeholder');
    render(<EmailCardPlaceholder accountSlug="lovisa" />);
    expect(screen.getByText('shipment+lovisa@qa.trizel.ai')).toBeInTheDocument();
  });

  it('renders nothing while shipment email ingestion is off (TRZ-526)', async () => {
    vi.resetModules();
    setEmailIngestion(false);
    const { EmailCardPlaceholder } = await import('../email-card-placeholder');
    const { container } = render(<EmailCardPlaceholder accountSlug="lovisa" />);
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText(/coming soon/i)).toBeNull();
  });
});
