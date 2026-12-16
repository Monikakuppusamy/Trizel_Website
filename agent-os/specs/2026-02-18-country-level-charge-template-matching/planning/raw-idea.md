# Country-Level Charge Template Matching

## Raw Idea
Allow charge templates to match at the country level, not just exact location codes. This creates a matching hierarchy:
- Exact location match (highest priority)
- Country-level match (medium priority)
- Wildcard/empty (lowest priority)

## Context
- This is for the Trizel freight management platform (LSP side)
- Charge templates auto-populate charges on rate cards based on location matching
- Currently templates only support exact UNLOCODE matching (e.g., CNSHG, AUMEL)
- New requirement: support country-level matching (e.g., CN → AU) as a fallback

## Key Requirements from User
1. Add "Origin Country" and "Destination Country" fields to charge template form
2. These country fields also filter the Origin/POL and POD/Destination location dropdowns
3. Mixing is allowed: exact Origin + country-level Destination in same template
4. Scoring hierarchy: exact location (1pt) > country match (0.5pt) > wildcard (0pt)
5. Container type/size remain optional (wildcard = matches all), scoring handles priority
6. POL/POD country matching means "any port in that country"
7. Most specific template always wins (4 exact matches > 3 exact + 1 country > 2 exact + 2 country)

## Real-World Example (from user)
- Taxi cost from Werribee to Tullamarine Airport differs from Essendon to Tullamarine (exact origin matters)
- But Melbourne to Sydney flight cost is same regardless of origin suburb (country/city level is fine)
- If explicit combination exists, match to it; otherwise apply common charges for the umbrella country

## Technical Context
- Database: Supabase/PostgreSQL with RLS
- Existing matching function: `get_matching_charge_template` (SQL function with specificity scoring)
- Locations have `country_id` FK to `countries` table
- Junction tables exist for transport modes, container types, container sizes
- Phase 2 multi-select already implemented

## Existing Specs
- Phase 1: /agent-os/specs/2025-11-28-location-based-charge-templates/spec.md
- Phase 2: /agent-os/specs/2025-12-01-charge-template-enhancements/spec.md
