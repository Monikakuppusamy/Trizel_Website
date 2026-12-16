-- Remove vendor_invitations_insert webhook trigger
-- Email is now sent directly in inviteVendorAction via send-vendor-invitation-email-simple.ts
-- The webhook was causing duplicate emails to be sent

DROP TRIGGER IF EXISTS "vendor_invitations_insert" ON "public"."vendor_invitations";
