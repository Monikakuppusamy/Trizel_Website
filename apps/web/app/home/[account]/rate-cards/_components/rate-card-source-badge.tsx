import { Badge } from '@kit/ui/badge';
import { cn } from '@kit/ui/cn';
import { Users, Package, Building2 } from 'lucide-react';

interface RateCardSourceBadgeProps {
  partnerRelationshipId?: string | null;
  vendorRelationshipId?: string | null;
  sourceType?: string | null;
  className?: string;
}

// Partner color rotation (for visual differentiation between multiple partners)
const PARTNER_COLORS = [
  { bg: 'bg-blue-50', border: 'border-blue-200', text: 'text-blue-700', icon: 'text-blue-500' },
  { bg: 'bg-green-50', border: 'border-green-200', text: 'text-green-700', icon: 'text-green-500' },
  { bg: 'bg-purple-50', border: 'border-purple-200', text: 'text-purple-700', icon: 'text-purple-500' },
  { bg: 'bg-pink-50', border: 'border-pink-200', text: 'text-pink-700', icon: 'text-pink-500' },
  { bg: 'bg-yellow-50', border: 'border-yellow-200', text: 'text-yellow-700', icon: 'text-yellow-500' },
];

// Vendor style
const VENDOR_STYLE = {
  bg: 'bg-orange-50',
  border: 'border-orange-200',
  text: 'text-orange-700',
  icon: 'text-orange-500'
};

// LSP style
const LSP_STYLE = {
  bg: 'bg-muted',
  border: 'border-border',
  text: 'text-foreground',
  icon: 'text-muted-foreground'
};

// Hash function to consistently assign colors to partners
function getPartnerColorIndex(partnerRelationshipId: string): number {
  let hash = 0;
  for (let i = 0; i < partnerRelationshipId.length; i++) {
    hash = ((hash << 5) - hash) + partnerRelationshipId.charCodeAt(i);
    hash = hash & hash; // Convert to 32bit integer
  }
  return Math.abs(hash) % PARTNER_COLORS.length;
}

export function RateCardSourceBadge({
  partnerRelationshipId,
  vendorRelationshipId,
  sourceType,
  className,
}: RateCardSourceBadgeProps) {
  let style: { bg: string; text: string; border: string; icon: string } | undefined;
  let icon;
  let label;

  if (partnerRelationshipId) {
    const colorIndex = getPartnerColorIndex(partnerRelationshipId);
    style = PARTNER_COLORS[colorIndex]!;
    icon = <Users className={cn('h-3 w-3', style.icon)} />;
    label = 'Partner';
  } else if (vendorRelationshipId) {
    style = VENDOR_STYLE;
    icon = <Package className={cn('h-3 w-3', style.icon)} />;
    label = 'Vendor';
  } else {
    style = LSP_STYLE;
    icon = <Building2 className={cn('h-3 w-3', style.icon)} />;
    label = 'LSP';
  }
  
  return (
    <Badge
      variant="outline"
      className={cn(
        'gap-1 px-2 py-0.5 text-xs font-medium',
        style.bg,
        style.border,
        style.text,
        className
      )}
    >
      {icon}
      {label}
    </Badge>
  );
}

// Row styling helper function
export function getRateCardRowStyle(
  partnerRelationshipId?: string | null,
  vendorRelationshipId?: string | null
): string {
  if (partnerRelationshipId) {
    const colorIndex = getPartnerColorIndex(partnerRelationshipId);
    const style = PARTNER_COLORS[colorIndex]!;
    return cn(style.bg, 'border-l-4', style.border.replace('border-', 'border-l-'));
  } else if (vendorRelationshipId) {
    return cn(VENDOR_STYLE.bg, 'border-l-4', VENDOR_STYLE.border.replace('border-', 'border-l-'));
  }
  return 'hover:bg-muted/50'; // Default LSP style with hover
}

// Helper component for the icon only (without badge)
export function RateCardSourceIcon({
  partnerRelationshipId,
  vendorRelationshipId,
  className,
}: Omit<RateCardSourceBadgeProps, 'sourceType'>) {
  if (partnerRelationshipId) {
    const colorIndex = getPartnerColorIndex(partnerRelationshipId);
    const style = PARTNER_COLORS[colorIndex]!;
    return <Users className={cn('h-4 w-4', style.icon, className)} />;
  } else if (vendorRelationshipId) {
    return <Package className={cn('h-4 w-4', VENDOR_STYLE.icon, className)} />;
  }
  return <Building2 className={cn('h-4 w-4', LSP_STYLE.icon, className)} />;
}