import { z } from 'zod';

export const FeedbackModule = z.enum([
  'rate-cards',
  'shipments',
  'purchase-orders',
  'invoice-validation',
  'charge-templates',
  'lsp-management',
  'onboarding',
  'other',
]);
export type FeedbackModule = z.infer<typeof FeedbackModule>;

export const FeedbackSeverity = z.enum(['critical', 'high', 'medium', 'low']);
export type FeedbackSeverity = z.infer<typeof FeedbackSeverity>;

export const FeedbackType = z.enum(['bug', 'enhancement', 'question']);
export type FeedbackType = z.infer<typeof FeedbackType>;

export const FeedbackPriority = z.enum(['p0', 'p1', 'p2', 'p3']);
export type FeedbackPriority = z.infer<typeof FeedbackPriority>;

export const SEVERITY_LABELS: Record<FeedbackSeverity, string> = {
  critical: 'Critical',
  high: 'High',
  medium: 'Medium',
  low: 'Low',
};

export const SEVERITY_TO_PRIORITY: Record<FeedbackSeverity, FeedbackPriority> = {
  critical: 'p0',
  high: 'p1',
  medium: 'p2',
  low: 'p3',
};

export const MODULE_FROM_PATH: Record<string, FeedbackModule> = {
  'rate-cards': 'rate-cards',
  shipments: 'shipments',
  'purchase-orders': 'purchase-orders',
  'invoice-validation': 'invoice-validation',
  'charge-templates': 'charge-templates',
  'lsp-management': 'lsp-management',
  onboarding: 'onboarding',
};

export function deriveModuleFromUrl(url: string): FeedbackModule {
  for (const [segment, module] of Object.entries(MODULE_FROM_PATH)) {
    if (url.includes(`/${segment}`)) return module;
  }
  return 'other';
}

export const SubmitFeedbackSchema = z.object({
  title: z.string().min(3, 'Title must be at least 3 characters').max(200),
  type: FeedbackType.default('bug'),
  severity: FeedbackSeverity,
  description: z.string().min(10, 'Description must be at least 10 characters').max(5000),
  pageUrl: z.string().url(),
  accountSlug: z.string().optional(),
  accountType: z.string().optional(),
  userName: z.string(),
  userEmail: z.string().email(),
  screenshot: z.string().optional(),
});

export type SubmitFeedbackInput = z.infer<typeof SubmitFeedbackSchema>;
export type SubmitFeedbackData = z.output<typeof SubmitFeedbackSchema>;