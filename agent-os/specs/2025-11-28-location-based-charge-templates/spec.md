# Specification: Location-Based Charge Templates

## Goal
Replace the current single-charge template system with a new location-based charge template system that allows LSPs to create templates based on location combinations (Origin, POL, POD, Destination) with multiple charges per template, enabling automatic charge population when creating rate cards.

## User Stories
- As an LSP user, I want to create charge templates based on location combinations so that common charges are automatically applied when creating rate cards for matching lanes
- As an LSP user, I want charges from templates to be visually distinguished so I can easily identify which charges came from templates versus manually added ones

## Specific Requirements

**Template Structure and Data Model**
- Each template includes: name, location selectors (Origin, POL, POD, Destination), transport mode, container type, and multiple charges
- At least one location must be selected per template (any combination is valid)
- Container type is required for all templates
- Unique constraint on location combination + transport mode + container type (no duplicates allowed)
- Each charge within a template includes: charge code, UOM, currency, amount, description, and sort order

**Template Matching Algorithm**
- Simple point system for specificity: Origin=1, POL=1, POD=1, Destination=1
- More locations filled = higher priority (4 points > 3 > 2 > 1)
- Container-specific templates always take priority over generic ones
- When rate card locations change, matching templates are re-evaluated dynamically
- Most specific matching template wins (template with highest point score)

**Template-to-Charge Linking**
- Charges populated from templates are marked with `is_template_linked = true`
- When user modifies a template-sourced charge, set `is_template_linked = false` (link breaks)
- Maintain reference to `original_template_id` for audit purposes even after link breaks
- Store `template_snapshot` JSONB with original template values at time of charge creation

**Rate Card Creation Integration**
- As user selects Origin/POL/POD/Destination and container type, auto-populate charges from matching templates
- Charges update dynamically as location values change (no explicit preview/confirmation step)
- No re-sync functionality after initial population - users edit charges manually thereafter
- Template-sourced charges appear in a color-coded group until user overrides them

**Charge Reordering in Templates**
- Support drag-and-drop reordering of charges within a template
- Support ascending/descending sort options for charges
- Maintain `sort_order` field to persist charge order

**CSV Upload Integration**
- During CSV import, match templates based on lane pair locations after parsing
- Show preview/confirmation step displaying which templates matched each lane pair
- Apply matching template charges automatically upon user confirmation
- Allow user to proceed without template application if desired

**UI Visual Indicators**
- Template-sourced charges displayed with distinct color-coded background (e.g., light blue)
- Color indicator disappears when user modifies the charge (becomes individual)
- Clear distinction between linked and unlinked charges in the charges grid

**Migration Approach**
- Drop existing `charge_templates` and `charge_template_changes` tables (system not live)
- Create new schema with multi-charge support and location-based matching
- No data migration required for existing templates

## Visual Design
No visual mockups provided. Implementation should follow existing rate-cards and charge-templates UI patterns.

## Existing Code to Leverage

**Current Charge Templates System (`/apps/web/app/home/[account]/charge-templates/`)**
- Reuse page structure and access control from `page.tsx` (LSP-only check)
- Adapt `ChargeTemplatesList` component pattern for displaying templates with usage stats
- Extend `CreateChargeTemplateDialog` form fields to support multiple charges and location selectors

**Rate Card Components (`/apps/web/app/home/[account]/rate-cards/_components/`)**
- Reuse `LocationSearchSelect` component for Origin, POL, POD, Destination fields
- Leverage `ChargesGridEditor` component pattern for displaying/editing multiple charges
- Adapt `ChargeCodeSelect` component for charge code selection within templates
- Use `ChargeTemplateSelector` dialog pattern for template application UI

**Database Schema Patterns (`/apps/web/supabase/schemas/`)**
- Follow `locations` table structure for location references (location_code approach)
- Use `rate_card_charges` columns pattern: `charge_template_id`, `is_template_linked`, `template_snapshot`
- Leverage existing `transport_mode` enum and container type/size references

**API and Server Actions**
- Extend `/api/charge-templates/` endpoint for new template structure
- Follow `enhanceAction` pattern from charge-template-actions for server actions
- Reuse rate card upload parsing logic in `rate-card-upload.ts` for CSV template matching

## Out of Scope
- Template versioning or history tracking (beyond basic audit fields)
- Template preview panel before application (auto-apply instead)
- Re-sync functionality to update charges from templates after initial population
- Bulk template update propagation to existing rate cards
- Template sharing between LSP accounts
- Template import/export functionality
- Approval workflow for template changes
- Template effectiveness date ranges for auto-expiration
- Multiple transport modes per template (one transport mode per template)
- Template groups or categories
