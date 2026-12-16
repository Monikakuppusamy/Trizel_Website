# Transport Mode UOM Implementation

## Overview
Implemented dynamic Unit of Measurement (UOM) options that adapt based on the selected transport mode and container type in rate card creation.

## Implementation Date
January 24, 2025

## Key Features

### 1. Dynamic UOM Options
The UOM dropdown in the charges section now shows different options based on:
- Selected transport mode (Air, Sea, Road, Rail, Multimodal)
- Container type (for Sea freight - FCL vs LCL)

### 2. Transport Mode Specific UOMs

#### Air Freight
- Per KG (primary)
- Per Ton
- Common UOMs (Per Shipment, Per Document, etc.)
- **Excludes**: Per Container (not applicable for air)

#### Sea Freight - FCL
- Per Container (primary)
- Common UOMs
- **Excludes**: Volume/weight based UOMs

#### Sea Freight - LCL
- Per CBM (primary)
- Per Ton
- Per KG
- Common UOMs
- **Excludes**: Per Container (not applicable for LCL)

#### Road Freight
- Per Shipment
- Per Ton
- Per CBM
- Per KM (distance-based)
- Common UOMs

#### Rail Freight
- Per Container
- Per Ton
- Per CBM
- Common UOMs

#### Multimodal
- All UOM options available (most flexible)

### 3. Common UOMs
Available across all transport modes:
- Per Shipment
- Per Document
- Per Hour
- Per Day
- Per Unit
- Percentage
- Fixed

## Technical Implementation

### Helper Function
Created `getUOMOptionsForTransportMode()` function that:
1. Takes transport mode ID and container type ID as parameters
2. Returns appropriate UOM options based on business logic
3. Handles edge cases (no transport mode selected, etc.)

### Integration Points
- Rate card creation form: `rate-card-creation-form.tsx`
- UOM dropdown dynamically updates when transport mode changes
- Container type selection affects UOM options for sea freight

## Benefits

1. **Improved User Experience**: Users only see relevant UOM options
2. **Reduced Errors**: Prevents selection of inappropriate UOMs (e.g., Per Container for Air freight)
3. **Business Logic Enforcement**: Ensures rate cards follow transport mode conventions
4. **Flexibility**: Multimodal transport still has access to all options

## Future Enhancements

1. **Charge Code Integration**: Charge codes could suggest default UOMs
2. **UOM Validation**: Backend validation to ensure UOM matches transport mode
3. **Custom UOMs**: Allow LSPs to define custom UOMs for specific needs
4. **UOM Conversion**: Automatic conversion between related UOMs (KG to Ton)

## Testing Scenarios

1. **Air Freight Test**
   - Select Air transport mode
   - Verify "Per Container" is not available
   - Verify weight-based UOMs are primary options

2. **Sea Freight FCL Test**
   - Select Sea transport mode
   - Select FCL container type
   - Verify "Per Container" is available
   - Verify volume/weight UOMs are de-emphasized

3. **Sea Freight LCL Test**
   - Select Sea transport mode
   - Select LCL container type
   - Verify "Per Container" is not available
   - Verify "Per CBM" is primary option

## Related Files
- Implementation: `/app/home/[account]/rate-cards/_components/rate-card-creation-form.tsx`
- Transport modes: Database table `transport_modes`
- Container types: Database table `container_types`

## Status
✅ Completed - Dynamic UOM options are fully implemented and integrated with transport mode selection.