/**
 * Tests for CorrectedFieldBadge (Phase 50-05 Task 2)
 *
 * Covers the 5 behaviors specified in the plan:
 *  1. renders a Pencil icon with data-test="corrected-field-badge"
 *  2. tooltip content includes "Corrected by" + userEmail when provided
 *  3. tooltip falls back to "unknown" (from i18n) when userEmail is null
 *  4. tooltip date uses formatDistanceToNow ("X ago" style)
 *  5. badge has a distinct color class (text-amber) to differentiate from regular icons
 */

import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

// Mock react-i18next so useTranslation().t returns the key.
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}::${JSON.stringify(values)}` : key,
    i18n: { changeLanguage: vi.fn() },
  }),
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, unknown> }) =>
    React.createElement(
      'span',
      { 'data-i18n-key': i18nKey, 'data-values': values ? JSON.stringify(values) : '' },
      values ? JSON.stringify(values) : i18nKey,
    ),
}));

vi.mock('@kit/ui/trans', () => ({
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, unknown> }) =>
    React.createElement(
      'span',
      { 'data-i18n-key': i18nKey, 'data-values': values ? JSON.stringify(values) : '' },
      values ? JSON.stringify(values) : i18nKey,
    ),
}));

vi.mock('@kit/ui/tooltip', () => ({
  TooltipProvider: ({ children }: any) => React.createElement(React.Fragment, null, children),
  Tooltip: ({ children }: any) => React.createElement(React.Fragment, null, children),
  TooltipTrigger: ({ children }: any) => React.createElement(React.Fragment, null, children),
  TooltipContent: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'tooltip-content' }, children),
}));

import { CorrectedFieldBadge } from '../corrected-field-badge';

describe('CorrectedFieldBadge', () => {
  // A timestamp far enough in the past to produce a stable "X ago" string.
  const ONE_HOUR_AGO = new Date(Date.now() - 60 * 60 * 1000).toISOString();

  it('renders a Pencil icon with data-test="corrected-field-badge"', () => {
    render(
      <CorrectedFieldBadge userEmail="user@example.com" timestamp={ONE_HOUR_AGO} />,
    );
    expect(screen.getByTestId('corrected-field-badge')).toBeInTheDocument();
  });

  it('tooltip content includes the user email when provided', () => {
    render(
      <CorrectedFieldBadge userEmail="user@example.com" timestamp={ONE_HOUR_AGO} />,
    );
    const tooltipContent = screen.getByTestId('tooltip-content');
    // The Trans values prop carries the user label
    const transNode = tooltipContent.querySelector(
      '[data-i18n-key="invoices:correctedBadge.tooltip"]',
    );
    expect(transNode).not.toBeNull();
    const values = JSON.parse(transNode!.getAttribute('data-values') || '{}');
    expect(values.user).toBe('user@example.com');
    expect(typeof values.timeAgo).toBe('string');
    expect(values.timeAgo.length).toBeGreaterThan(0);
  });

  it('tooltip falls back to the "unknown" i18n key when userEmail is null', () => {
    render(<CorrectedFieldBadge userEmail={null} timestamp={ONE_HOUR_AGO} />);
    const tooltipContent = screen.getByTestId('tooltip-content');
    const transNode = tooltipContent.querySelector(
      '[data-i18n-key="invoices:correctedBadge.tooltip"]',
    );
    expect(transNode).not.toBeNull();
    const values = JSON.parse(transNode!.getAttribute('data-values') || '{}');
    // Our mock t() returns the key — so the unknown label resolves to the i18n key string.
    expect(values.user).toContain('correctedBadge.unknownUser');
  });

  it('tooltip date uses formatDistanceToNow ("X ago" style)', () => {
    render(
      <CorrectedFieldBadge userEmail="user@example.com" timestamp={ONE_HOUR_AGO} />,
    );
    const tooltipContent = screen.getByTestId('tooltip-content');
    const transNode = tooltipContent.querySelector(
      '[data-i18n-key="invoices:correctedBadge.tooltip"]',
    );
    const values = JSON.parse(transNode!.getAttribute('data-values') || '{}');
    // date-fns "addSuffix: true" formats "X ago" (or "in X" for future) — for a past
    // timestamp like ONE_HOUR_AGO we expect "ago".
    expect(values.timeAgo.toLowerCase()).toMatch(/ago|hour|minute/);
  });

  it('badge has a distinct amber color class to differentiate from regular icons', () => {
    render(
      <CorrectedFieldBadge userEmail="user@example.com" timestamp={ONE_HOUR_AGO} />,
    );
    const badge = screen.getByTestId('corrected-field-badge');
    // Phase 50-12: the badge testid now resolves to the <span> host element
    // wrapping the Pencil SVG. Amber color lives on the inner Pencil SVG.
    const pencil = badge.querySelector('svg');
    expect(pencil).not.toBeNull();
    const cls = pencil!.getAttribute('class') ?? '';
    expect(cls).toMatch(/text-amber/);
  });

  it('Test 6 (Gap E regression): badge is a span wrapping the Pencil SVG (host element pattern)', () => {
    render(
      <CorrectedFieldBadge
        userEmail="user@example.com"
        timestamp={ONE_HOUR_AGO}
        fieldName="vendor_name"
      />,
    );
    const badge = screen.getByTestId('corrected-field-badge');

    // Trigger must be a real focusable host element, not a bare SVG —
    // Radix asChild composes refs/listeners onto its child and SVGs do not
    // reliably surface mouse/focus events for Tooltip anchoring.
    expect(badge.tagName).toBe('SPAN');

    // The Pencil SVG is a child of the span (not the trigger itself).
    const svg = badge.querySelector('svg');
    expect(svg).toBeTruthy();

    // data-* attributes live on the span (so Radix anchors against it).
    expect(badge.getAttribute('data-field')).toBe('vendor_name');
    expect(badge.getAttribute('aria-label')).toBe('Corrected field vendor_name');
  });
});
