-- Add partner permission to app_permissions enum
-- This must be in a separate migration from where it's used due to PostgreSQL transaction safety
-- The enum value cannot be used in the same transaction where it's created

ALTER TYPE app_permissions ADD VALUE IF NOT EXISTS 'partners.manage';