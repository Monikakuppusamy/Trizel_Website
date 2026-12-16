# Phase 20: Feedback UI - Discussion Log

> **Audit trail only.** Do not use as input to planning, research, or execution agents.
> Decisions are captured in CONTEXT.md — this log preserves the alternatives considered.

**Date:** 2026-03-26
**Phase:** 20-feedback-ui
**Areas discussed:** Button placement & style, Session context capture

---

## Button Placement & Style

### Q1: Button Position

| Option | Description | Selected |
|--------|-------------|----------|
| Bottom-right corner (Recommended) | Fixed position, bottom-right. Most common pattern for feedback widgets. Won't conflict with sidebar navigation. | ✓ |
| Bottom-left corner | Fixed position, bottom-left. May overlap with collapsed sidebar toggle. | |
| Top-right floating | Fixed position, top-right area. Less conventional but always visible without scrolling. | |

**User's choice:** Bottom-right corner
**Notes:** Standard placement, no conflicts with existing UI.

### Q2: Button Style

| Option | Description | Selected |
|--------|-------------|----------|
| Icon-only FAB (Recommended) | Circular ~48px button with MessageSquare/Bug icon. Compact, unobtrusive. Tooltip on hover. | ✓ |
| Icon + text pill | Rounded pill showing icon + "Report Issue" text. More discoverable but larger. | |
| Sidebar menu item | Not floating — add to sidebar navigation instead. Integrated but less discoverable. | |

**User's choice:** Icon-only FAB
**Notes:** Compact, with tooltip for discoverability.

### Q3: Fixed vs Draggable

| Option | Description | Selected |
|--------|-------------|----------|
| Fixed position (Recommended) | Always bottom-right. Simpler, consistent, no state to persist. | ✓ |
| Draggable | Tester can drag if it overlaps content. More complex (position persistence, edge snapping). | |

**User's choice:** Fixed position
**Notes:** None.

---

## Session Context Capture

### Q4: Auto-captured Data

| Option | Description | Selected |
|--------|-------------|----------|
| Name + email (Recommended) | From logged-in user session. Required by FBUI-05. | ✓ |
| Current page URL | Via usePathname(). Required by FBUI-04. | ✓ |
| Account slug + type | Which team account the tester is in. Useful for multi-tenant context. | ✓ |
| Browser/viewport info | navigator.userAgent and window size. Helps reproduce layout issues. | |

**User's choice:** Name + email, Current page URL, Account slug + type
**Notes:** Browser info excluded to reduce noise.

### Q5: Visibility of Auto-captured Data

| Option | Description | Selected |
|--------|-------------|----------|
| Show read-only in modal (Recommended) | Testers see captured data as read-only fields. Builds trust. | |
| Hidden, capture silently | Don't show auto-captured fields. Keeps modal cleaner. | ✓ |
| Collapsed section | Collapsible "Session Info" at bottom. Default collapsed. | |

**User's choice:** Hidden, capture silently
**Notes:** Modal stays clean — just the four user-facing fields.

### Q6: Page Scope

| Option | Description | Selected |
|--------|-------------|----------|
| All authenticated pages (Recommended) | Button on all /home/ pages. On personal pages, capture user info only. Single component in root layout. | ✓ |
| Team pages only | Button only on /home/[account]/ pages where team context exists. | |

**User's choice:** All authenticated pages
**Notes:** Single component placement in root authenticated layout.

---

## Claude's Discretion

- Modal form layout details (field ordering, dropdown vs radio for Type/Priority)
- Loading/submitting states and form validation UX
- Z-index management for the floating button

## Deferred Ideas

None — discussion stayed within phase scope.
