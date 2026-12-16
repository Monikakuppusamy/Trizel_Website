// Single source of truth for menu items hidden from navigation, applied to BOTH
// the team-account and personal-account menus. The underlying routes/pages are
// intentionally KEPT — this only removes the menu entry. To bring an item back,
// delete its label (or i18n key) from HIDDEN_NAV_LABELS.
export const HIDDEN_NAV_LABELS = new Set<string>([
  'Tasks',
  'Unmatched POs',
  'Pricing Plans',
  'teams:roles.title',
  'Roles & Permissions',
  'Tax Rates',
  'common:routes.billing',
  'Billing',
  'Usage & Billing',
]);

export interface NavNode {
  label?: string;
  children?: NavNode[];
  [key: string]: unknown;
}

/** Recursively drop any nav item whose label is in HIDDEN_NAV_LABELS. */
export function filterHiddenNavItems<T extends NavNode>(nodes: T[]): T[] {
  return nodes
    .filter(
      (node) =>
        !(typeof node.label === 'string' && HIDDEN_NAV_LABELS.has(node.label)),
    )
    .map((node) =>
      Array.isArray(node.children)
        ? { ...node, children: filterHiddenNavItems(node.children) }
        : node,
    );
}
