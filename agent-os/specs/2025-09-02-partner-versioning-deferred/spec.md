# Spec Requirements Document - DEFERRED

> Spec: Partner Rate Card Versioning Implementation
> Created: 2025-10-02
> Status: DEFERRED - Database wiped, needs fresh implementation
> Priority: Medium - Implement after core infrastructure stabilized

## Overview

Implement rate card versioning functionality for partner relationships, allowing partners to create new versions of approved rate cards while maintaining proper isolation and markup management. This feature was analyzed but deferred due to database reset requiring fresh partner infrastructure setup.

## User Stories

### Partner Rate Card Updates

As a partner LSP, I want to create new versions of my approved rate cards when market conditions change, so that I can keep my rates current without disrupting existing customer assignments or losing approval history.

When I have an approved rate card that needs updating, I should be able to create a new version (V1.1, V1.2, etc.) that starts as draft, maintains all lane pair and charge data, and goes through the normal approval process while keeping previous versions intact.

### LSP Markup Management Across Versions

As an LSP, I want to control how partner rate card versions affect existing customer assignments, so that I can maintain markup relationships and decide whether to apply new partner rates to existing customers or keep them on previous versions.

When a partner creates a new version, I should be able to see the changes, apply my markups, and choose whether to reassign customers to the new version or maintain them on their current assignments.

## Spec Scope

1. **Partner Version Creation** - Allow partners to version their approved rate cards with proper permission checks
2. **Version History Management** - Track and display version progression for partners and LSPs
3. **Customer Assignment Impact Control** - Manage how versions affect existing customer rate card assignments
4. **Markup Preservation Across Versions** - Ensure LSP markup relationships transfer appropriately to new versions
5. **RLS Policy Adaptation** - Extend versioning permissions to work with partner relationship context

## Out of Scope

- Automatic version propagation to customers (manual LSP control required)
- Cross-partner version visibility or comparison
- Bulk version operations across multiple rate cards
- Advanced version merging or branching functionality

## Expected Deliverable

1. Partners can create new versions of their approved rate cards through UI controls
2. Version numbering increments properly (V1.0 → V1.1 → V1.2) for partner cards
3. LSPs can manage partner version adoption and customer assignment impacts
4. All existing partner permissions and data isolation maintained during versioning
5. Partner version history displays correctly without exposing customer assignment data

## Implementation Notes

**Dependencies Required:**
- Fresh partner relationship infrastructure after database reset
- Partner RLS policies properly configured
- Partner approval workflow functioning correctly  
- Partner rate card upload and management working

**Integration Points:**
- Existing rate card versioning system (create_rate_card_version function)
- Partner relationship management
- Customer assignment and markup systems
- Partner approval workflows

**Estimated Effort:** 2-3 weeks after partner infrastructure stabilized

---

*This spec is deferred pending database restoration and partner infrastructure stabilization. Revisit when partner module is fully operational and stable.*