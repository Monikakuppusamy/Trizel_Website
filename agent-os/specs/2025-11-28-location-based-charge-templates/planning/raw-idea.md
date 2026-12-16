# Location-Based Charge Templates Redesign

## Overview
Replace the current charge template system with a new location-based charge template system for LSPs. The new system allows creating charge templates based on location combinations (Origin, POL, POD, Destination) with multiple charges per template.

## Key Requirements

### Template Structure
1. Template name (user-defined)
2. Location selectors: Origin, POL (Port of Loading), POD (Port of Discharge), Destination
   - Minimum 1 location must be selected
   - Any combination is valid
3. Transport mode: SEA, ROAD, RAIL, AIR, MULTIMODAL
4. Container type support (conditional charges based on container)
5. Multiple charges per template, each with:
   - Charge code
   - UOM (Unit of Measurement)
   - Currency
   - Amount
   - Description

### Template Matching & Auto-Population
- When creating a rate card, as the user selects Origin/POL/POD/Destination, the system should:
  - Find all matching templates
  - More specific templates take precedence (Origin+POL+POD+Dest > Origin+POL > Origin only)
  - Auto-populate charges section with matched template charges
  - Charges update dynamically as location values change

### Template Linking
- When a user manually modifies a template-sourced charge, the link breaks completely
- No future template updates will affect that charge
- Rate cards with broken links don't get new versions when template changes

### Integration with Rate Card Upload
- During CSV import, match templates based on lane pair locations
- Apply matching template charges automatically

### Replaces Current System
- This replaces the existing charge_templates system
- Need migration plan for existing data

## Context
- This is for LSP accounts only
- Current system has charge_templates table with single charge per template
- New system needs multiple charges per template
- Should integrate with rate card creation and CSV upload workflows
