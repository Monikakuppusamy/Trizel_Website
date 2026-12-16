# Specification: Country-Level Charge Template Matching

## Goal
Add country-level matching to charge templates so they can match any location within a country (scoring 0.5 points) as a fallback between exact location match (1.0 point) and wildcard (0.0 points), enabling broader template coverage for common country-to-country freight charges.

## User Stories
- As an LSP user, I want to create a "China to Australia" charge template that applies to any lane pair involving Chinese origin and Australian destination locations, so I do not need to create duplicate templates for every port/city combination
- As an LSP user, I want the most specific template to always win, so that my exact-location templates take priority over country-level ones when both match

## Specific Requirements

**Add country code columns to charge_templates table**
- Add `origin_country_code VARCHAR(3)` nullable column with FK to `countries(country_code)`
- Add `destination_country_code VARCHAR(3)` nullable column with FK to `countries(country_code)`
- Add indexes on both new columns for query performance
- Both columns are nullable; NULL means no country filter is applied (wildcard behavior)
- Fully backward compatible: existing templates without country codes continue to work unchanged

**Update the at_least_one_location CHECK constraint**
- Drop and recreate the constraint to also accept country codes as valid location specifiers
- New constraint: `origin_location_code IS NOT NULL OR pol_code IS NOT NULL OR pod_code IS NOT NULL OR destination_location_code IS NOT NULL OR origin_country_code IS NOT NULL OR destination_country_code IS NOT NULL`
- A template with only `origin_country_code = 'CHN'` and `destination_country_code = 'AUS'` (no exact locations) is now valid

**Update the unique_location_combo index**
- Drop and recreate the unique index to include country code columns in the uniqueness calculation
- Add `COALESCE(origin_country_code, '')` and `COALESCE(destination_country_code, '')` to the index expression
- This prevents duplicate templates with the same country + location + transport mode combination

**Update the SQL matching function with fractional scoring**
- Drop and recreate `get_matching_charge_template` because the return type changes from `INTEGER` to `NUMERIC(5,1)` for `match_score`
- Location scoring per dimension uses three tiers: exact match = 1.0, country match = 0.5, wildcard = 0.0
- Country matching requires JOINing `locations` table to `countries` table to resolve a location_code to its country_code (e.g., `WHERE l.location_code = p_origin AND c.country_code = ct.origin_country_code`)
- For POL/POD: if template has `origin_country_code` but no `pol_code`, a POL in that country scores 0.5 via the country join
- Filtering logic must accept country-level matches: a template with `origin_country_code = 'CHN'` must NOT be filtered out when `p_origin` is a location in China
- The "at least one location must match" condition must also consider country-level matches (score > 0 for any dimension)
- Add `origin_country_match BOOLEAN` and `destination_country_match BOOLEAN` to the return columns
- Junction table dimensions (transport mode, container type, container size) keep existing INTEGER scoring unchanged
- Maximum total score is still 7.0 (4.0 location + 3.0 junction), but location portion can now be fractional

**Persist country codes from the form to the database**
- Update `CreateChargeTemplateSchema` and `UpdateChargeTemplateSchema` Zod schemas to include `origin_country_code` (nullable string, max 3 chars) and `destination_country_code` (nullable string, max 3 chars)
- Update `createChargeTemplateAction` to include both country code fields in the INSERT statement
- Update `saveTemplateWithVersionAction` to include both country code fields in the `templateUpdates` schema and UPDATE logic
- Update the `performSave` function in `ChargeTemplateFormDialog` to pass country codes in both create and edit paths
- The form's `validateAtLeastOneLocation` helper must also accept country codes as valid

**Populate country codes when editing existing templates**
- In the `ChargeTemplateFormDialog`, the `defaultValues` for edit mode currently hardcodes `origin_country_code: null` and `destination_country_code: null`
- Update to read from `template.origin_country_code` and `template.destination_country_code` when in edit mode
- The `template` prop interface must be extended to include `origin_country_code` and `destination_country_code`
- Wherever templates are fetched for editing, ensure these new columns are included in the SELECT

**Update the charge_templates_with_usage view**
- Drop and recreate the view to include `origin_country_code` and `destination_country_code` in the SELECT
- The view already selects `ct.*` so the columns will be included automatically, but verify no explicit column lists exist that need updating
- Maintain `security_invoker = true` setting on the recreated view

**Update match score display for fractional scores**
- In `TemplateMatchDialog`, change score display from `Score: {matchScore}/4` to show decimal values like `Score: 3.5/4`
- Use `toFixed(1)` for score display to handle fractional values cleanly
- Add visual differentiation for country-level matches vs exact matches: green badge for exact, amber badge for country-level
- The `TemplateMatchData` interface needs `originCountryMatch` and `destinationCountryMatch` boolean fields from the updated SQL function

**Update template inheritance service for country-level specificity**
- In `TemplateInheritanceService.calculateSpecificity`, country-only fields should score 0.5 (not 1.0 like exact locations)
- A template with `origin_country_code = 'CHN'` (no exact origin) is a parent of a template with `origin_location_code = 'CNSHG'` (Shanghai, which is in China)
- Parent detection in `findParentTemplates` must consider country-level templates as potential parents when the child has an exact location in that country

**Single migration file approach**
- All database changes go in one migration file for atomicity
- Order: (1) add columns, (2) drop/recreate constraint, (3) drop/recreate unique index, (4) drop/recreate matching function, (5) recreate view
- Include GRANT statements for the recreated function
- No seed data in the migration

## Visual Design
No visual mockups provided.

## Existing Code to Leverage

**ChargeTemplateFormDialog (`/apps/web/app/home/[account]/charge-templates/_components/charge-template-form-dialog.tsx`)**
- Already has `origin_country_code` and `destination_country_code` form fields with `CountrySelect` components
- Already clears Origin/POL when origin country changes and POD/Destination when destination country changes
- Already passes `countryCode` prop to `LocationSearchSelect` for filtering
- Gap: values are NOT persisted to DB; edit mode hardcodes country codes to null; form refinement only checks exact locations

**Charge Template Schemas (`/apps/web/app/home/[account]/charge-templates/_lib/server/charge-template-schemas.ts`)**
- `CreateChargeTemplateSchema` and `UpdateChargeTemplateSchema` need two new optional nullable string fields each
- Pattern to follow: same as existing `origin_location_code: z.string().nullable().optional()`

**SQL Matching Function (`/apps/web/supabase/migrations/20251201021546_update_matching_function_for_junctions.sql`)**
- Current function with INTEGER scoring, junction table support, and location wildcard matching
- Must be dropped and recreated with NUMERIC(5,1) return type, country-level CASE expressions, and additional JOIN to locations/countries tables

**CountrySelect Component (`/apps/web/app/home/[account]/rate-cards/_components/country-select.tsx`)**
- Reusable country picker already exists and is already imported/used in the form dialog
- Uses ISO alpha-3 codes (3-letter), returns `country_code` string

**Template Inheritance Service (`/apps/web/app/home/[account]/charge-templates/_lib/server/template-inheritance.service.ts`)**
- `calculateSpecificity` method needs updating to score country-only fields at 0.5
- `findParentTemplates` needs to consider country-level templates as parents of exact-location templates in the same country

## Out of Scope
- City-level or region/state-level matching (only country and exact location tiers)
- Multi-country selection per template (one origin country, one destination country max)
- Automated country code inference from location codes (user must explicitly set country)
- Changes to the rate card form's location pickers (matching happens via the SQL function, not the rate card UI)
- Changes to CSV upload processing flow (it already calls the matching function which will pick up country scoring)
- New permissions or roles for this feature
- Template import/export functionality
- Country-level filtering in the charge template selector dialog
- Changes to the `get_parent_templates` SQL function (inheritance is handled application-side)
- Modifying the `searchLocations` server action (it already supports `countryCode` parameter)
