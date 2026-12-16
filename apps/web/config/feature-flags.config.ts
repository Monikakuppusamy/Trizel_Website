import { z } from 'zod';

type LanguagePriority = 'user' | 'application';

const FeatureFlagsSchema = z.object({
  enableSignup: z.boolean({
    description: 'Enable public signup. Set to false for invite-only applications.',
    required_error: 'Provide the variable NEXT_PUBLIC_ENABLE_SIGNUP',
  }),
  enableThemeToggle: z.boolean({
    description: 'Enable theme toggle in the user interface.',
    required_error: 'Provide the variable NEXT_PUBLIC_ENABLE_THEME_TOGGLE',
  }),
  enableAccountDeletion: z.boolean({
    description: 'Enable personal account deletion.',
    required_error:
      'Provide the variable NEXT_PUBLIC_ENABLE_PERSONAL_ACCOUNT_DELETION',
  }),
  enableTeamDeletion: z.boolean({
    description: 'Enable team deletion.',
    required_error:
      'Provide the variable NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS_DELETION',
  }),
  enableTeamAccounts: z.boolean({
    description: 'Enable team accounts.',
    required_error: 'Provide the variable NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS',
  }),
  enableTeamCreation: z.boolean({
    description: 'Enable team creation.',
    required_error:
      'Provide the variable NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS_CREATION',
  }),
  enablePersonalAccountBilling: z.boolean({
    description: 'Enable personal account billing.',
    required_error:
      'Provide the variable NEXT_PUBLIC_ENABLE_PERSONAL_ACCOUNT_BILLING',
  }),
  enableTeamAccountBilling: z.boolean({
    description: 'Enable team account billing.',
    required_error:
      'Provide the variable NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS_BILLING',
  }),
  languagePriority: z
    .enum(['user', 'application'], {
      required_error: 'Provide the variable NEXT_PUBLIC_LANGUAGE_PRIORITY',
      description: `If set to user, use the user's preferred language. If set to application, use the application's default language.`,
    })
    .default('application'),
  enableNotifications: z.boolean({
    description: 'Enable notifications functionality',
    required_error: 'Provide the variable NEXT_PUBLIC_ENABLE_NOTIFICATIONS',
  }),
  realtimeNotifications: z.boolean({
    description: 'Enable realtime for the notifications functionality',
    required_error: 'Provide the variable NEXT_PUBLIC_REALTIME_NOTIFICATIONS',
  }),
  enableVersionUpdater: z.boolean({
    description: 'Enable version updater',
    required_error: 'Provide the variable NEXT_PUBLIC_ENABLE_VERSION_UPDATER',
  }),
  enablePricing: z.boolean({
    description: 'Enable pricing section on marketing pages',
    required_error: 'Provide the variable NEXT_PUBLIC_ENABLE_PRICING',
  }),
  enableFaq: z.boolean({
    description: 'Enable FAQ page and navigation',
    required_error: 'Provide the variable NEXT_PUBLIC_ENABLE_FAQ',
  }),
  enableEnhancedInvoiceExtraction: z.boolean({
    description:
      'Enable enhanced invoice extraction features (tax breakdown, multi-currency, voyage details, etc.). Set to false to hide enhanced data sections on invoice detail pages.',
    required_error:
      'Provide the variable NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION',
  }),
  enableCookieConsent: z.boolean({
    description:
      'Enable cookie consent banner for GDPR compliance. Required for EU customers.',
    required_error: 'Provide the variable NEXT_PUBLIC_ENABLE_COOKIE_CONSENT',
  }),
  enableClarity: z.boolean({
    description:
      'Enable Microsoft Clarity analytics. Only activates after user consent when cookie consent is enabled.',
    required_error: 'Provide the variable NEXT_PUBLIC_ENABLE_CLARITY',
  }),
  enableSelfLspCreation: z.boolean({
    description:
      'Enable vendors to self-create LSP accounts from the personal dashboard. Disabled by default — uploads silently drop while LSP is in pending_approval (vendor_relationship still points to personal account; upload code falls into the lsp-upload sentinel path and stores rate cards with vendor_relationship_id=NULL, hidden by the vendor list view). LSP accounts are created by superadmin only until that flow is fixed.',
    required_error:
      'Provide the variable NEXT_PUBLIC_ENABLE_SELF_LSP_CREATION',
  }),
  enableShipmentEmailIngestion: z.boolean({
    description:
      'Enable processing shipment CSV/XLSX uploads sent to shipment+<slug>@<ingest-domain>. When off, the cron processor no-ops and the dashboard shows the address as "coming soon".',
    required_error:
      'Provide the variable NEXT_PUBLIC_ENABLE_SHIPMENT_EMAIL_INGESTION',
  }),
  hideUnmatchedPoShipments: z.boolean({
    description:
      'Hide shipments with po_link_status = "unmatched" from the main shipment list/table. Off by default (unmatched shipments show inline with the "Unmatched" pill, as before). Does not affect the dedicated Unmatched POs resolution page, which always shows them regardless of this flag.',
    required_error:
      'Provide the variable NEXT_PUBLIC_HIDE_UNMATCHED_PO_SHIPMENTS',
  }),
  enableRateCardExpiryEmails: z.boolean({
    description:
      'Enable the cron job that emails rate_cards.manage-permission account members when an approved rate card is expiring in 2 days or has expired. Default to false - enable once verified per environment.',
    required_error:
      'Provide the variable NEXT_PUBLIC_ENABLE_RATE_CARD_EXPIRY_EMAILS',
  }),
});

const featuresFlagConfig = FeatureFlagsSchema.parse({
  enableSignup: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_SIGNUP,
    false, // Default to false for invite-only
  ),
  enableThemeToggle: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_THEME_TOGGLE,
    true,
  ),
  enableAccountDeletion: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_PERSONAL_ACCOUNT_DELETION,
    false,
  ),
  enableTeamDeletion: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS_DELETION,
    false,
  ),
  enableTeamAccounts: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS,
    true,
  ),
  enableTeamCreation: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS_CREATION,
    true,
  ),
  enablePersonalAccountBilling: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_PERSONAL_ACCOUNT_BILLING,
    false,
  ),
  enableTeamAccountBilling: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_TEAM_ACCOUNTS_BILLING,
    false,
  ),
  languagePriority: process.env
    .NEXT_PUBLIC_LANGUAGE_PRIORITY as LanguagePriority,
  enableNotifications: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_NOTIFICATIONS,
    true,
  ),
  realtimeNotifications: getBoolean(
    process.env.NEXT_PUBLIC_REALTIME_NOTIFICATIONS,
    false,
  ),
  enableVersionUpdater: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_VERSION_UPDATER,
    false,
  ),
  enablePricing: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_PRICING,
    false,
  ),
  enableFaq: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_FAQ,
    false,
  ),
  enableEnhancedInvoiceExtraction: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_ENHANCED_INVOICE_EXTRACTION,
    true, // Default to true - feature is production-ready
  ),
  enableCookieConsent: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_COOKIE_CONSENT,
    false, // Default to false - enable for EU deployment
  ),
  enableClarity: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_CLARITY,
    false, // Default to false - enable when Clarity project ID is set
  ),
  enableSelfLspCreation: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_SELF_LSP_CREATION,
    false, // Default to false - LSP accounts created by superadmin only until merge bug is fixed
  ),
  enableShipmentEmailIngestion: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_SHIPMENT_EMAIL_INGESTION,
    false, // Default to false - enable once Resend inbound + allow-list are verified per env
  ),
  hideUnmatchedPoShipments: getBoolean(
    process.env.NEXT_PUBLIC_HIDE_UNMATCHED_PO_SHIPMENTS,
    true, // Default to true - unmatched shipments not shown in the main list
  ),
  enableRateCardExpiryEmails: getBoolean(
    process.env.NEXT_PUBLIC_ENABLE_RATE_CARD_EXPIRY_EMAILS,
    false, // Default to false - enable once verified per environment
  ),
} satisfies z.infer<typeof FeatureFlagsSchema>);

export default featuresFlagConfig;

function getBoolean(value: unknown, defaultValue: boolean) {
  if (typeof value === 'string') {
    return value === 'true';
  }

  return defaultValue;
}
