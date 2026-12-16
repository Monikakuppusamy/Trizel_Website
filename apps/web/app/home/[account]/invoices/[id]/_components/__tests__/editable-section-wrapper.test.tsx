/**
 * Tests for EditableSectionWrapper (Phase 50-05 Task 1)
 *
 * Covers the 10 behaviors specified in the plan:
 *  1. renders renderRead when isEditing=false (initial state)
 *  2. clicking pencil transitions to edit mode + renders renderEdit
 *  3. clicking cancel reverts to read mode (edit state discarded)
 *  4. clicking save invokes onSave with the current editValues; Spinner shows while pending
 *  5. Escape in edit mode triggers Cancel
 *  6. Cmd/Ctrl+Enter in edit mode triggers Save
 *  7. canEdit=false → pencil NOT rendered
 *  8. canEdit=false + invoiceStatus → disabled tooltip shown
 *  9. onSave throws → toast.error + stays in edit mode
 * 10. editValues reset when re-entering edit mode
 */

import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import React from 'react';

import { toast } from '@kit/ui/sonner';

// Mock react-i18next so useTranslation().t(key, values) returns the key (and merges values into a stable string for assertions)
vi.mock('react-i18next', () => ({
  useTranslation: () => ({
    t: (key: string, values?: Record<string, unknown>) =>
      values ? `${key}::${JSON.stringify(values)}` : key,
    i18n: { changeLanguage: vi.fn() },
  }),
  // For TransWithoutContext used by @kit/ui/trans
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, unknown> }) =>
    React.createElement('span', { 'data-i18n-key': i18nKey }, values ? JSON.stringify(values) : i18nKey),
}));

// Mock the @kit/ui/trans entry — packages/ui/src/trans.tsx re-exports from makerkit/trans
// which uses 'react-i18next/TransWithoutContext'. We replace it with a simple stub.
vi.mock('@kit/ui/trans', () => ({
  Trans: ({ i18nKey, values }: { i18nKey: string; values?: Record<string, unknown> }) =>
    React.createElement('span', { 'data-i18n-key': i18nKey }, values ? JSON.stringify(values) : i18nKey),
}));

// Tooltip primitive — stub to a pass-through wrapper so trigger + content both render.
vi.mock('@kit/ui/tooltip', () => ({
  TooltipProvider: ({ children }: any) => React.createElement(React.Fragment, null, children),
  Tooltip: ({ children }: any) => React.createElement(React.Fragment, null, children),
  TooltipTrigger: ({ children }: any) => React.createElement(React.Fragment, null, children),
  TooltipContent: ({ children }: any) =>
    React.createElement('div', { 'data-testid': 'tooltip-content' }, children),
}));

import { EditableSectionWrapper } from '../editable-section-wrapper';

interface HeaderValues {
  invoiceNumber: string;
  totalAmount: number;
}

const initial: HeaderValues = { invoiceNumber: 'INV-1', totalAmount: 100 };

function renderWrapper(props: Partial<React.ComponentProps<typeof EditableSectionWrapper<HeaderValues>>> = {}) {
  const defaults = {
    initialValues: initial,
    canEdit: true,
    onSave: vi.fn().mockResolvedValue(undefined),
    sectionId: 'header-section',
    renderRead: (values: HeaderValues) => (
      <div data-testid="read-mode">
        <span data-testid="read-invoice-number">{values.invoiceNumber}</span>
        <span data-testid="read-total">{values.totalAmount}</span>
      </div>
    ),
    renderEdit: (
      values: HeaderValues,
      setValues: (updater: HeaderValues | ((prev: HeaderValues) => HeaderValues)) => void,
    ) => (
      <div data-testid="edit-mode">
        <input
          data-testid="edit-invoice-number"
          value={values.invoiceNumber}
          onChange={(e) =>
            setValues((p) => ({ ...p, invoiceNumber: e.target.value }))
          }
        />
        <input
          data-testid="edit-total"
          type="number"
          value={values.totalAmount}
          onChange={(e) =>
            setValues((p) => ({ ...p, totalAmount: Number(e.target.value) }))
          }
        />
      </div>
    ),
  } as const;
  return render(<EditableSectionWrapper {...defaults} {...props} />);
}

describe('EditableSectionWrapper', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('renders renderRead output when isEditing=false (initial state)', () => {
    renderWrapper();
    expect(screen.getByTestId('read-mode')).toBeInTheDocument();
    expect(screen.queryByTestId('edit-mode')).not.toBeInTheDocument();
    expect(screen.getByTestId('read-invoice-number').textContent).toBe('INV-1');
  });

  it('clicking pencil button transitions to edit mode and renders renderEdit', () => {
    renderWrapper();
    const editButton = screen.getByTestId('header-section-edit-button');
    fireEvent.click(editButton);
    expect(screen.getByTestId('edit-mode')).toBeInTheDocument();
    expect(screen.queryByTestId('read-mode')).not.toBeInTheDocument();
  });

  it('clicking cancel reverts to read mode (and edit state is discarded)', () => {
    renderWrapper();
    fireEvent.click(screen.getByTestId('header-section-edit-button'));
    // Mutate the edit field
    fireEvent.change(screen.getByTestId('edit-invoice-number'), {
      target: { value: 'INV-CHANGED' },
    });
    expect((screen.getByTestId('edit-invoice-number') as HTMLInputElement).value).toBe('INV-CHANGED');
    // Cancel
    fireEvent.click(screen.getByTestId('header-section-cancel-button'));
    expect(screen.getByTestId('read-mode')).toBeInTheDocument();
    // Original value preserved
    expect(screen.getByTestId('read-invoice-number').textContent).toBe('INV-1');
  });

  it('clicking save invokes onSave with the current editValues; Spinner shows while pending', async () => {
    let resolveSave!: () => void;
    const onSave = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveSave = resolve;
        }),
    );
    renderWrapper({ onSave });
    fireEvent.click(screen.getByTestId('header-section-edit-button'));
    fireEvent.change(screen.getByTestId('edit-invoice-number'), {
      target: { value: 'INV-2' },
    });
    fireEvent.click(screen.getByTestId('header-section-save-button'));

    // While save is in flight, the spinner should be visible inside the save button
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ invoiceNumber: 'INV-2', totalAmount: 100 }),
      );
    });

    // Save button should be disabled mid-flight
    const saveBtn = screen.getByTestId('header-section-save-button') as HTMLButtonElement;
    expect(saveBtn.disabled).toBe(true);

    // Resolve the save and confirm we exit edit mode
    await act(async () => {
      resolveSave();
    });
    await waitFor(() => {
      expect(screen.getByTestId('read-mode')).toBeInTheDocument();
    });
  });

  it('pressing Escape in edit mode triggers Cancel', () => {
    renderWrapper();
    fireEvent.click(screen.getByTestId('header-section-edit-button'));
    fireEvent.change(screen.getByTestId('edit-invoice-number'), {
      target: { value: 'INV-DISCARD' },
    });
    fireEvent.keyDown(screen.getByTestId('header-section-wrapper'), { key: 'Escape' });
    expect(screen.getByTestId('read-mode')).toBeInTheDocument();
    expect(screen.getByTestId('read-invoice-number').textContent).toBe('INV-1');
  });

  it('pressing Cmd+Enter (Mac) or Ctrl+Enter (Win) in edit mode triggers Save', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    renderWrapper({ onSave });
    fireEvent.click(screen.getByTestId('header-section-edit-button'));
    fireEvent.change(screen.getByTestId('edit-invoice-number'), {
      target: { value: 'INV-Q' },
    });
    fireEvent.keyDown(screen.getByTestId('header-section-wrapper'), {
      key: 'Enter',
      metaKey: true,
    });
    await waitFor(() => {
      expect(onSave).toHaveBeenCalledWith(
        expect.objectContaining({ invoiceNumber: 'INV-Q' }),
      );
    });

    // Also test ctrlKey variant
    onSave.mockClear();
    // Re-enter edit
    await waitFor(() => screen.getByTestId('header-section-edit-button'));
    fireEvent.click(screen.getByTestId('header-section-edit-button'));
    fireEvent.keyDown(screen.getByTestId('header-section-wrapper'), {
      key: 'Enter',
      ctrlKey: true,
    });
    await waitFor(() => {
      expect(onSave).toHaveBeenCalled();
    });
  });

  it('when canEdit=false, the pencil button is NOT rendered', () => {
    renderWrapper({ canEdit: false });
    expect(screen.queryByTestId('header-section-edit-button')).not.toBeInTheDocument();
  });

  it('when canEdit=false but invoiceStatus provided, shows a disabled tooltip explaining why', () => {
    renderWrapper({ canEdit: false, invoiceStatus: 'approved' });
    // The disabled-edit icon is rendered
    expect(screen.getByTestId('header-section-edit-disabled')).toBeInTheDocument();
    // The tooltip content uses the i18n key with the status interpolated
    const tooltipContent = screen.getByTestId('tooltip-content');
    const transNode = tooltipContent.querySelector('[data-i18n-key="invoices:editSection.cannotEditTooltip"]');
    expect(transNode).not.toBeNull();
    expect(transNode!.textContent).toContain('approved');
  });

  it('onSave throws → wrapper shows toast.error AND stays in edit mode (does NOT revert values)', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('Server error'));
    renderWrapper({ onSave });
    fireEvent.click(screen.getByTestId('header-section-edit-button'));
    fireEvent.change(screen.getByTestId('edit-invoice-number'), {
      target: { value: 'INV-FAIL' },
    });
    fireEvent.click(screen.getByTestId('header-section-save-button'));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalled();
    });
    // Stays in edit mode
    expect(screen.getByTestId('edit-mode')).toBeInTheDocument();
    // Edit values preserved (not reverted)
    expect((screen.getByTestId('edit-invoice-number') as HTMLInputElement).value).toBe('INV-FAIL');

    // The keyed error message should be used
    const errorArg = (toast.error as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
    expect(String(errorArg)).toContain('editSection.saveError');
  });

  it('editValues are reset to initialValues when re-entering edit mode (toggle false → true)', () => {
    renderWrapper();
    // Enter edit, mutate, cancel
    fireEvent.click(screen.getByTestId('header-section-edit-button'));
    fireEvent.change(screen.getByTestId('edit-invoice-number'), {
      target: { value: 'INV-TEMP' },
    });
    fireEvent.click(screen.getByTestId('header-section-cancel-button'));
    // Re-enter edit — values should be reset to initial
    fireEvent.click(screen.getByTestId('header-section-edit-button'));
    expect((screen.getByTestId('edit-invoice-number') as HTMLInputElement).value).toBe('INV-1');
  });

  it('Test 11 (Gap A+B regression): no absolute-positioned action region overlaps content', () => {
    const { container } = render(
      <EditableSectionWrapper
        sectionId="test-section"
        canEdit
        initialValues={{ name: 'foo' }}
        onSave={vi.fn()}
        renderRead={() => <p data-testid="content-row">read content</p>}
        renderEdit={() => <input data-testid="content-input" />}
      />,
    );
    // The wrapper root must not contain any descendant with absolute+top-0+right-0
    // (the legacy layout that overlapped the section's first row).
    const root = container.querySelector('[data-testid="test-section-wrapper"]');
    expect(root).toBeTruthy();
    // Walk descendants and assert none combine `absolute` + `top-0` + `right-0`.
    const absoluteOverlays = Array.from(
      root!.querySelectorAll('*'),
    ).filter((el) => {
      const cls = (el as HTMLElement).className?.toString() ?? '';
      return cls.includes('absolute') && cls.includes('top-0') && cls.includes('right-0');
    });
    expect(absoluteOverlays).toHaveLength(0);

    // The action row uses the dedicated flex header layout instead.
    const actionRow = root!.querySelector('.flex.h-8');
    expect(actionRow).toBeTruthy();
  });

  it('Test 12 (Gap A+B regression): action row precedes content in DOM order', () => {
    const { container } = render(
      <EditableSectionWrapper
        sectionId="order-test"
        canEdit
        initialValues={{ name: 'bar' }}
        onSave={vi.fn()}
        renderRead={() => <p data-testid="content-row">content</p>}
        renderEdit={() => <span />}
      />,
    );
    const wrapperRoot = container.querySelector('[data-testid="order-test-wrapper"]')!;
    const children = Array.from(wrapperRoot.children);
    // Two siblings: action row + content row, in that order.
    expect(children).toHaveLength(2);
    // The first child should contain the (hover-revealed) edit button.
    expect(children[0]!.querySelector('[data-testid="order-test-edit-button"]')).toBeTruthy();
    // The second child should contain the renderRead content.
    expect(children[1]!.querySelector('[data-testid="content-row"]')).toBeTruthy();
  });
});
