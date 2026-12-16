# Charge Template Enhancements - Phase 2

## Raw Idea

Building on the location-based charge templates implemented in Phase 1, we need to add:

1. **Multi-Select for Transport Mode, Container Type & Size**
   - Same charge code template can apply to multiple transport modes, container types, and sizes
   - Use junction tables for proper normalization and scalability
   - Matching logic: template matches if invoice's value is IN the array (or empty for "all")

2. **Tax Configuration System**
   - Country-specific taxes (India: CGST, SGST, IGST; Singapore: GST; EU: VAT)
   - Super Admin manages tax jurisdictions and tax types globally
   - Team Admin (LSP) configures their own rates per tax type
   - Each charge in a template has its own currency AND tax config

3. **Specificity Scoring with Inheritance Validation**
   - Priority-based matching (most specific template wins)
   - When creating specific template (CN→CNSHA→DEHAM→DE), detect if less specific template exists (CN→DE)
   - Warn about missing charges from parent template
   - Block creation until user acknowledges (use or ignore missing charges)
   - Track deviations explicitly

4. **Template Versioning for Rate Card Impact**
   - Rate cards reference a template version (snapshot)
   - When template updates, existing rate cards unaffected
   - Notify LSPs and Vendors about affected rate cards
   - Option to "upgrade" existing rate cards to new template version

## User's Requirements

1. Multi-select: Best option for global scale, no performance issues during rate card matching
2. Tax: Each charge has its own tax config. Team admin (not just super admin) can configure taxes based on roles
3. Specificity: Block until acknowledged. Show impact if ignored. Notify both LSPs and Vendors on template changes affecting rate cards.
