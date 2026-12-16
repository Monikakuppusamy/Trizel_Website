# Spec Requirements: Country-Level Charge Template Matching

## Initial Description

Allow charge templates to match at the country level, not just exact location codes. This creates a matching hierarchy:
- Exact location match (highest priority)
- Country-level match (medium priority)
- Wildcard/empty (lowest priority)

The feature adds `origin_country_code` and `destination_country_code` fields to the `charge_templates` table, updates the matching algorithm with fractional scoring, and enhances the UI with country-based location filtering.

## Requirements Discussion

### First Round Questions

**Q1:** Should the country codes stored in `charge_templates` use the existing 3-letter ISO codes (e.g., AUS, CHN, DEU) from the `countries` table, or 2-letter ISO codes (e.g., AU, CN, DE)?
**Answer:** The existing `countries` table uses `varchar(3)` with ISO 3166-1 alpha-3 codes (e.g., USA, CHN, AUS). The new `origin_country_code` and `destination_country_code` columns should FK to the `countries` table via `country_code` to maintain referential integrity and consistency with existing data.

**Q2:** When a user selects an origin country, should it filter both Origin and POL location pickers to show only locations from that country?
**Answer:** Yes. The user confirmed: when `origin_country` is selected, both the Origin and POL location pickers filter to that country's locations only. Same pattern: `destination_country` filters both POD and Destination pickers.

**Q3:** Can a template mix exact locations and country-level matching? For example, exact Origin (SHANGHAI) + country-level Destination (AUS)?
**Answer:** Yes, mixing is explicitly allowed. A template can have exact Origin + country-level Destination in the same template. The scoring system handles this: exact = 1 point, country = 0.5 points.

**Q4:** What is the scoring hierarchy for the matching algorithm?
**Answer:** User confirmed the following scoring:
- Exact location match = 1 point per field
- Country-level match = 0.5 points per field
- Wildcard (empty) = 0 points per field
- Template with score 4.0 (all exact) beats 3.5 (3 exact + 1 country) beats 3.0 (2 exact + 2 country)
- Container type/size/transport mode scoring remains separate (junction tables)

**Q5:** For POL/POD country matching, does "country=AUS" mean any port in Australia?
**Answer:** Yes. If a template has `origin_country_code = 'AUS'` and no specific `pol_code`, it means any POL in Australia matches at country-level.

**Q6:** Should existing templates (with only exact location codes, no country codes) continue to work unchanged?
**Answer:** Yes, fully backward compatible. Existing exact-location templates work unchanged. Country code fields are nullable -- NULL means the country filter is not applied.

**Q7:** What happens when a template has both a country code AND exact location codes for the same region?
**Answer:** The country code serves as a UI filter (narrows the location picker dropdown) AND as a matching criterion. If both `origin_country_code = 'CHN'` and `origin_location_code = 'SHANGHAI'` are set, the exact location match gets 1 point; the country code is used for filtering the UI and for country-level fallback matching on other templates.

**Q8:** What about the "at least one location" constraint? Can a template have only country codes with no exact locations?
**Answer:** Based on user context, the primary purpose of country codes is:
1. To filter location pickers in the UI
2. To enable country-level matching as a fallback
The existing `at_least_one_location` constraint should be updated to also accept country codes -- a template with `origin_country_code = 'CHN'` and `destination_country_code = 'AUS'` (but no exact locations) should be valid, representing a broad "China to Australia" template.

### Existing Code to Reference

**Similar Features Identified:**
- Feature: Charge Template Form Dialog - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/charge-templates/_components/charge-template-form-dialog.tsx` -- Already has `origin_country_code` and `destination_country_code` in the form schema and `CountrySelect` components with clearing logic. The UI structure is already partially built.
- Feature: Country Select Component - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_components/country-select.tsx` -- Reusable country picker already exists.
- Feature: Location Search Select - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_components/location-search-select.tsx` -- Already accepts `countryCode` prop for filtering.
- Feature: Template Matching Service - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/charge-templates/_lib/server/template-matching.service.ts` -- Main service that calls the SQL matching function.
- Feature: Dynamic Template Matching Hook - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_hooks/use-dynamic-template-matching.ts` -- Client-side hook that triggers matching when lane pair locations change.
- Feature: Template Match Dialog - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_components/template-match-dialog.tsx` -- Dialog that shows match results; needs score display updated for fractional scores.
- Feature: Charge Template Schemas - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/charge-templates/_lib/server/charge-template-schemas.ts` -- Zod schemas for CRUD operations.
- Feature: Charge Template Actions - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/charge-templates/_lib/server/charge-template-actions.ts` -- Server actions for create/update/delete.
- Feature: SQL Matching Function - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/supabase/migrations/20251201021546_update_matching_function_for_junctions.sql` -- Current `get_matching_charge_template` SQL function that needs country-level scoring.
- Feature: Location Search Actions - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_lib/server/location-search-actions.ts` -- Server actions for location search, already supports `countryCode` filter.
- Feature: Template Inheritance Service - Path: `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/charge-templates/_lib/server/template-inheritance.service.ts` -- Needs to understand country-level specificity for parent template detection.

### Follow-up Questions

No follow-up questions needed -- all requirements were confirmed through the user discussion documented in the raw idea and the confirmed requirements in the spec context.

## Visual Assets

### Files Provided:
No visual assets provided.

### Visual Insights:
N/A -- No visual files were found in the planning/visuals directory.

## Requirements Summary

### Functional Requirements

**1. Database Changes**

- Add `origin_country_code VARCHAR(3)` (nullable) to `charge_templates` table, FK to `countries(country_code)`
- Add `destination_country_code VARCHAR(3)` (nullable) to `charge_templates` table, FK to `countries(country_code)`
- Update the `at_least_one_location` CHECK constraint to also accept country codes as valid location specifiers:
  ```
  origin_location_code IS NOT NULL OR pol_code IS NOT NULL OR
  pod_code IS NOT NULL OR destination_location_code IS NOT NULL OR
  origin_country_code IS NOT NULL OR destination_country_code IS NOT NULL
  ```
- Add indexes on the new country code columns for query performance
- Update the `unique_location_combo` index to include country codes in the uniqueness calculation
- The `charge_templates_with_usage` view must be updated to include the new columns

**2. Matching Algorithm Changes (SQL Function)**

- Change `match_score` return type from `INTEGER` to `NUMERIC(5,1)` to support fractional scoring (0.5 points)
- Scoring logic for each location dimension (origin, POL, POD, destination):
  - Exact location code match: +1.0 point
  - Country-level match (template has country code, location belongs to that country): +0.5 points
  - Wildcard (both country and location are NULL): +0.0 points
- Country-level matching requires joining `locations` to `countries` to resolve a location's country:
  ```sql
  -- For origin:
  CASE
    WHEN ct.origin_location_code IS NOT NULL AND ct.origin_location_code = p_origin THEN 1.0
    WHEN ct.origin_country_code IS NOT NULL AND EXISTS (
      SELECT 1 FROM public.locations l
      JOIN public.countries c ON c.id = l.country_id
      WHERE l.location_code = p_origin AND c.country_code = ct.origin_country_code
    ) THEN 0.5
    ELSE 0.0
  END
  ```
- For POL/POD country matching: if template has `origin_country_code` but no `pol_code`, a POL location in that country gets 0.5 points
- Junction table dimensions (transport mode, container type, container size) keep their existing INTEGER scoring (+1 each)
- Total maximum score changes from 7 (INTEGER) to 7.0 (NUMERIC) = 4.0 location + 3.0 junction
- Filtering logic must also be updated: a template with `origin_country_code = 'CHN'` should NOT be filtered out when `p_origin` is a location in China, even though `origin_location_code` does not exactly match
- The "at least one location must match" condition must also consider country-level matches
- Add `origin_country_match` and `destination_country_match` to the return columns

**3. UI Changes - Template Form**

- The `ChargeTemplateFormDialog` already has the `origin_country_code` and `destination_country_code` form fields with `CountrySelect` components -- these are client-side only today
- Need to persist these fields to the database (currently they are NOT saved -- the `createChargeTemplateAction` and `saveTemplateWithVersionAction` do not include country code fields)
- Update `CreateChargeTemplateSchema` and `UpdateChargeTemplateSchema` Zod schemas to include `origin_country_code` and `destination_country_code`
- Update `createChargeTemplateAction` to include country codes in the INSERT
- Update `updateChargeTemplateAction` and `saveTemplateWithVersionAction` to include country codes in the UPDATE
- When editing an existing template, populate `origin_country_code` and `destination_country_code` from the database
- The `LocationSearchSelect` already accepts a `countryCode` prop and uses it for filtering -- this integration is already wired in the form

**4. UI Changes - Match Score Display**

- Update `TemplateMatchDialog` to display fractional scores (e.g., "Score: 3.5/4" instead of "Score: 3/4")
- Add visual indicators for country-level matches vs exact matches (e.g., different badge colors: green for exact, yellow/amber for country-level)
- Add `country_match` indicators alongside existing `originMatch`, `polMatch`, etc.

**5. Rate Card Integration**

- The `findMatchingTemplateAction` calls the SQL function -- it will automatically pick up the new scoring
- The `useDynamicTemplateMatching` hook will work without changes (it passes location codes to the matching function)
- The matching function resolves country from the passed location code, so rate card creation does not need to pass country codes separately
- Template match data returned to the UI should include country match details for display

**6. Inheritance Validation**

- The `template-inheritance.service.ts` needs to understand country-level specificity for parent template detection
- A template with `origin_country_code = 'CHN'` (no exact origin) is a parent of a template with `origin_location_code = 'SHANGHAI'` (which is in China)
- Parent detection should consider: a less specific template (country-only) is a parent of a more specific template (exact location in that country)

**7. CSV Upload Integration**

- During CSV import, the matching function is called per lane pair -- it will automatically benefit from country-level matching
- No changes needed to the CSV upload flow itself

### Reusability Opportunities

- `CountrySelect` component already exists at `/Users/sanjeevkumar/apps/node-apps/trizel-ai/apps/web/app/home/[account]/rate-cards/_components/country-select.tsx`
- `LocationSearchSelect` already supports `countryCode` prop for filtering
- `getCountries()` server action already exists for fetching country data
- The charge template form dialog already has partial country field integration (form fields, clearing logic)
- The `searchLocations` server action already supports `countryCode` parameter for country-filtered searches

### Scope Boundaries

**In Scope:**
- Add `origin_country_code` and `destination_country_code` columns to `charge_templates`
- Update `get_matching_charge_template` SQL function with fractional scoring
- Persist country codes from UI form to database (currently UI-only)
- Update Zod schemas and server actions for CRUD
- Update match score display in `TemplateMatchDialog` for fractional scores
- Update `at_least_one_location` constraint to accept country codes
- Update `unique_location_combo` index to include country codes
- Update `charge_templates_with_usage` view
- Update template inheritance service to understand country-level parent detection
- Backward compatibility: existing templates without country codes work unchanged

**Out of Scope:**
- City-level matching (between country and exact location)
- Region/state-level matching
- Multi-country selection per template (one origin country, one destination country)
- Automated country code inference from location codes (user must explicitly set)
- Country-level matching in the charge template selector dialog (already filters by transport mode)
- Changes to the rate card form's location pickers (they don't need country awareness -- matching happens via the SQL function)
- Changes to CSV upload processing flow
- New permissions or roles
- Template import/export

### Technical Considerations

- **Country codes are ISO 3166-1 alpha-3**: The `countries` table uses 3-letter codes (USA, CHN, AUS, DEU). All references must use this format.
- **Match score type change**: Changing from `INTEGER` to `NUMERIC(5,1)` in the SQL function return type is a breaking change for the function signature. The old function must be dropped and recreated.
- **Performance**: Country-level matching requires joining `locations` to `countries` inside the scoring CTE. An index on `locations(location_code)` already exists, and `countries(country_code)` has a unique constraint. Performance should be acceptable.
- **Filtering vs matching**: Country codes serve dual purposes:
  1. **UI filtering**: Narrow location pickers to a specific country
  2. **Matching**: Provide 0.5-point country-level scoring in the SQL function
- **NULL handling**: Both country code fields are nullable. NULL means "no country filter/matching" (wildcard). The `COALESCE` pattern in the unique index must include country codes.
- **Existing form has partial implementation**: The `ChargeTemplateFormDialog` already has `origin_country_code` and `destination_country_code` in its form schema with `CountrySelect` widgets and clearing logic. However, these values are NOT persisted to the database -- the server actions do not include them. This is the primary gap to close.
- **Match score display**: The `TemplateMatchDialog` currently shows "Score: X/4". With country matching, the max location score is still 4.0 (each field can score 0, 0.5, or 1.0), but fractional values are possible. Display should show "Score: 3.5/4" format.
- **RLS**: No new RLS policies needed -- the `charge_templates` table already has appropriate policies, and the new columns are just data fields on the existing table.
- **Migration approach**: Single migration file that:
  1. Adds the two new columns
  2. Drops and recreates the matching function with new signature
  3. Updates the CHECK constraint
  4. Updates the unique index
  5. Updates the view
