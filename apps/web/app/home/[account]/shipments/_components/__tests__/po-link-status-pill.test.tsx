import { describe, expect, it } from 'vitest';
import { render, screen } from '@testing-library/react';
import React from 'react';

import { PoLinkStatusPill } from '../po-link-status-pill';

describe('PoLinkStatusPill', () => {
  it('renders Unmatched badge with raw reference inline when status=unmatched', () => {
    render(<PoLinkStatusPill status="unmatched" rawPoReference="LOV-999" />);
    expect(screen.queryByText('Unmatched')).not.toBeNull();
    expect(screen.queryByText('LOV-999')).not.toBeNull();
  });

  it('renders Unmatched badge alone when rawPoReference is null', () => {
    render(<PoLinkStatusPill status="unmatched" rawPoReference={null} />);
    expect(screen.queryByText('Unmatched')).not.toBeNull();
    // No mono span sibling — no other text node beyond the Badge label
    expect(screen.queryByText(/LOV-/)).toBeNull();
  });

  it('renders No PO badge when status=no_po', () => {
    render(<PoLinkStatusPill status="no_po" />);
    expect(screen.queryByText('No PO')).not.toBeNull();
  });

  it('returns null when status=matched', () => {
    const { container } = render(<PoLinkStatusPill status="matched" />);
    expect(container.firstChild).toBeNull();
  });
});
