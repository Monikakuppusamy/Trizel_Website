import { Badge } from '@kit/ui/badge';
import { CheckCircle, XCircle, Clock, Archive, FileText, AlertCircle, Eye } from 'lucide-react';
import { cn } from '@kit/ui/cn';
import { parseDateFromDatabase, isEffectiveToExpired } from '~/lib/utils/date-format';

interface RateCard {
  effective_from: string;
  effective_to: string | null;
  is_active?: boolean;
  approval_status?: string;
}

interface RateCardStatusBadgeProps {
  rateCard: RateCard;
}

export function RateCardStatusBadge({ rateCard }: RateCardStatusBadgeProps) {
  // Prioritize approval_status over is_active for display
  // Draft/Pending/Under Review cards should show their approval status, not "Archived"
  
  // Handle approval status first
  if (rateCard.approval_status) {
    switch (rateCard.approval_status.toLowerCase()) {
      case 'draft':
        return (
          <Badge variant="secondary" className="gap-1">
            <FileText className="h-3 w-3" />
            Draft
          </Badge>
        );
      case 'pending':
      case 'submitted':
        return (
          <Badge variant="outline" className="gap-1">
            <Clock className="h-3 w-3" />
            Pending
          </Badge>
        );
      case 'under_review':
      case 'pending_approval':
        return (
          <Badge variant="outline" className="gap-1">
            <Eye className="h-3 w-3" />
            Under Review
          </Badge>
        );
      case 'rejected':
        return (
          <Badge variant="destructive" className="gap-1">
            <XCircle className="h-3 w-3" />
            Rejected
          </Badge>
        );
      case 'approved':
        // For approved cards, continue to check date/active status below
        break;
      default:
        // Unknown status, treat as draft
        return (
          <Badge variant="secondary" className="gap-1">
            <FileText className="h-3 w-3" />
            {rateCard.approval_status}
          </Badge>
        );
    }
  }

  // For approved rate cards (or no approval_status), check active/date status
  // Only show "Archived" if explicitly inactive AND approved (meaning it was active but then archived)
  if (rateCard.is_active === false && rateCard.approval_status === 'approved') {
    return (
      <Badge variant="secondary" className="gap-1">
        <Archive className="h-3 w-3" />
        Archived
      </Badge>
    );
  }

  const now = new Date();
  const effectiveFrom = parseDateFromDatabase(rateCard.effective_from) || new Date();
  const effectiveTo = rateCard.effective_to ? (parseDateFromDatabase(rateCard.effective_to) ?? null) : null;

  // Check if not yet effective
  if (effectiveFrom > now) {
    return (
      <Badge variant="outline" className="gap-1">
        <Clock className="h-3 w-3" />
        Upcoming
      </Badge>
    );
  }

  // Check if expired — effective_to is a whole calendar day, so the card
  // stays valid through 23:59:59 of that day, not from its 00:00 start.
  if (rateCard.effective_to && isEffectiveToExpired(rateCard.effective_to)) {
    return (
      <Badge variant="destructive" className="gap-1">
        <XCircle className="h-3 w-3" />
        Expired
      </Badge>
    );
  }

  // Currently active
  return (
    <Badge variant="success" className="gap-1">
      <CheckCircle className="h-3 w-3" />
      Active
    </Badge>
  );
}

/**
 * Returns a short "Expires in Nd" warning label for rate cards that are
 * currently Active and within 5 days of their effective_to date. Returns
 * null for every other state (draft/pending/rejected/archived/upcoming/
 * already-expired/open-ended) — those are already communicated by the
 * status badge above, so this avoids a redundant/conflicting message.
 */
export function getExpiryWarningLabel(rateCard: RateCard): string | null {
  const effectiveTo = getRenewableEffectiveTo(rateCard);
  if (!effectiveTo) return null;

  const now = new Date();
  if (isEffectiveToExpired(rateCard.effective_to)) return null; // already expired — status badge covers this

  const msPerDay = 1000 * 60 * 60 * 24;
  const daysRemaining = Math.ceil((effectiveTo.getTime() - now.getTime()) / msPerDay);
  if (daysRemaining > 5) return null;
  if (daysRemaining <= 0) return 'Expires today';
  return `Expires in ${daysRemaining}d`;
}

/**
 * Label for the inline "want to update?" prompt on the rate card detail page.
 * Wider than getExpiryWarningLabel: it also covers cards that have *already*
 * expired, so a user landing on an expired card can renew it into a new version
 * instead of having to rebuild it from scratch. Still null for draft/pending/
 * rejected/archived/upcoming/open-ended cards.
 */
export function getExpiryPromptLabel(
  rateCard: RateCard,
): { label: string; expired: boolean } | null {
  const effectiveTo = getRenewableEffectiveTo(rateCard);
  if (!effectiveTo) return null;

  const msPerDay = 1000 * 60 * 60 * 24;
  const now = new Date();

  if (effectiveTo < now) {
    // Compare calendar days so a card whose end date is today reads as
    // "Expires today" rather than "Expired 0d ago" (date-only DB values are
    // parsed as local midnight, so they're already "past" by mid-morning).
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const daysAgo = Math.round((startOfToday.getTime() - effectiveTo.getTime()) / msPerDay);

    if (daysAgo <= 0) return { label: 'Expires today', expired: false };
    return { label: daysAgo === 1 ? 'Expired yesterday' : `Expired ${daysAgo}d ago`, expired: true };
  }

  const warning = getExpiryWarningLabel(rateCard);
  return warning ? { label: warning, expired: false } : null;
}

/**
 * Shared guard for both labels above: returns the card's end date only when the
 * card is an approved, non-archived, already-started card with a fixed end date
 * — i.e. one where "renew this into a new version" is a meaningful action.
 */
function getRenewableEffectiveTo(rateCard: RateCard): Date | null {
  if (rateCard.approval_status && rateCard.approval_status.toLowerCase() !== 'approved') {
    return null;
  }
  if (rateCard.is_active === false && rateCard.approval_status === 'approved') {
    return null; // archived
  }

  const now = new Date();
  const effectiveFrom = parseDateFromDatabase(rateCard.effective_from) || new Date();
  if (effectiveFrom > now) return null; // upcoming

  const effectiveTo = rateCard.effective_to ? parseDateFromDatabase(rateCard.effective_to) : null;
  return effectiveTo ?? null; // open-ended validity — nothing to renew
}