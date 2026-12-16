# Rate Card Schema Redesign - Implementation Summary

## 🎯 Requirements Addressed

✅ **A. Service Scope-Based Lane Pairs**: Implemented conditional field logic based on service scope
✅ **B. Lane Pair-Specific Charges**: Charges are now linked to individual lane pairs, not shared
✅ **C. Static Container Information**: Container type/size are properties of lane pairs
✅ **D. Effective Date Versioning**: Built-in versioning system with automatic date management

## 📁 Files Created

### 1. Database Migrations
- `20250619120000_rate_card_schema_redesign.sql` - Core schema redesign
- `20250619120001_sample_rate_card_redesigned_data.sql` - Sample data demonstrating all features

### 2. TypeScript Interfaces
- `rate-card-redesigned.ts` - Complete type definitions for the new structure

### 3. Documentation
- Comprehensive documentation with examples and implementation guidelines

## 🗄️ New Database Structure

### Tables Created
1. **`rate_card_lane_pairs`** - Individual lanes with service scope logic
2. **`rate_card_charges`** - Charges linked to specific lane pairs
3. **`rate_card_summaries`** - Pre-calculated totals for performance

### Tables Modified
1. **`rate_cards`** - Simplified to focus on card-level metadata

### Key Features
- **Service Scope ENUM**: `DOOR_TO_DOOR`, `DOOR_TO_PORT`, `PORT_TO_PORT`, `PORT_TO_DOOR`
- **Database Constraints**: Automatic validation of service scope requirements
- **Effective Dating**: Built-in versioning with `create_lane_pair_version()` function
- **Automatic Summaries**: Triggers maintain calculated totals

## 🔧 Service Scope Logic

| Service Scope | Origin | POL | POD | Delivery | Use Case |
|---------------|--------|-----|-----|----------|----------|
| DOOR_TO_DOOR | ✅ Required | ✅ Required | ✅ Required | ✅ Required | Complete service |
| DOOR_TO_PORT | ✅ Required | ✅ Required | ✅ Required | ❌ Disabled | Pickup to port |
| PORT_TO_PORT | ❌ Disabled | ✅ Required | ✅ Required | ❌ Disabled | Ocean freight only |
| PORT_TO_DOOR | ❌ Disabled | ✅ Required | ✅ Required | ✅ Required | Port to delivery |

## 🚀 Next Steps to Implement

### 1. Run Database Migrations (Required)
```bash
# Apply the schema changes
supabase db reset
# Or apply migrations individually:
# supabase migration up 20250619120000
# supabase migration up 20250619120001
```

### 2. Update Application Code

#### a. Replace Type Definitions
- Update existing rate card interfaces with new structure
- Import from `rate-card-redesigned.ts`

#### b. Update Forms and Validation
- Implement service scope selection with conditional field logic
- Add container type/size selection at lane pair level
- Remove container selection from charge forms

#### c. Update API Functions
- Modify CRUD operations to work with new table structure
- Implement lane pair versioning functions
- Update summary calculation triggers

#### d. Update UI Components
- Add service scope selector with field enable/disable logic
- Restructure charge forms to be lane pair-specific
- Add effective date management interface
- Update rate card display to show lane pairs and summaries

### 3. Key Implementation Areas

#### Service Scope Form Logic
```typescript
const handleServiceScopeChange = (scope: ServiceScope) => {
  const { enabled, disabled } = getEnabledFields(scope);
  
  // Enable/disable form fields based on scope
  disabled.forEach(field => {
    setValue(field, undefined);
    setFieldDisabled(field, true);
  });
  
  enabled.forEach(field => {
    setFieldDisabled(field, false);
  });
};
```

#### Lane Pair Creation
```typescript
const createLanePair = async (data: RateCardLanePairFormData) => {
  // Validate service scope requirements
  const validation = validateServiceScope(data);
  if (!validation.isValid) {
    throw new Error(validation.errors.map(e => e.message).join(', '));
  }
  
  // Create lane pair with charges
  const lanePair = await createRateCardLanePair(data);
  
  // Create associated charges
  for (const charge of data.charges) {
    await createRateCardCharge({
      ...charge,
      lane_pair_id: lanePair.id
    });
  }
  
  return lanePair;
};
```

#### Effective Date Versioning
```typescript
const createNewVersion = async (
  lanePairId: string, 
  newEffectiveFrom: Date
) => {
  const result = await supabase.rpc('create_lane_pair_version', {
    p_original_lane_pair_id: lanePairId,
    p_new_effective_from: newEffectiveFrom
  });
  
  return result.data;
};
```

### 4. Testing Checklist

#### Service Scope Validation
- [ ] DOOR_TO_DOOR requires all location fields
- [ ] DOOR_TO_PORT prevents delivery location entry
- [ ] PORT_TO_PORT prevents origin and delivery entry
- [ ] PORT_TO_DOOR prevents origin entry but requires delivery

#### Lane Pair Management
- [ ] Container type/size are selected once per lane pair
- [ ] Charges are specific to individual lane pairs
- [ ] Summary calculations work correctly
- [ ] Effective date constraints are enforced

#### Versioning System
- [ ] New versions copy all charges correctly
- [ ] Original lane pair gets proper end date
- [ ] Rate modifications work on new versions
- [ ] Historical data is preserved

### 5. Migration Strategy

#### For Existing Data
If you have existing rate card data, create a migration script to:
1. Extract data from old structure
2. Determine appropriate service scope based on existing fields
3. Migrate charges to new lane pair structure
4. Set default container types/sizes
5. Establish effective dates

#### Rollback Plan
- Keep backup of old structure until new system is fully tested
- Document mapping between old and new structures
- Create reverse migration if needed

## 📊 Sample Data Included

The sample data migration creates:
- 2 rate cards (ANLU and Ocean Freight Inc.)
- 5 lane pairs (4 original + 1 versioned)
- All 4 service scope types demonstrated
- Proper charge segmentation (ORG, PTP, DEST, MGMT)
- Effective date versioning example
- Pre-calculated summaries

## 🎉 Benefits Achieved

1. **Data Integrity**: Database constraints prevent invalid configurations
2. **Business Logic Compliance**: Service scope requirements automatically enforced
3. **Flexibility**: Supports all freight service types and scenarios
4. **Performance**: Pre-calculated summaries for fast rate lookups
5. **Scalability**: Proper versioning system for rate changes
6. **Maintainability**: Clear separation of concerns and well-documented structure

## 🔍 Verification Queries

After running migrations, verify the setup with these queries:

```sql
-- Check service scope distribution
SELECT service_scope, COUNT(*) 
FROM rate_card_lane_pairs 
GROUP BY service_scope;

-- Verify charge segmentation
SELECT charge_segment, COUNT(*) 
FROM rate_card_charges 
GROUP BY charge_segment;

-- Check summary calculations
SELECT 
  lp.service_scope,
  s.grand_total_amount,
  s.total_charges_count
FROM rate_card_summaries s
JOIN rate_card_lane_pairs lp ON s.lane_pair_id = lp.id;

-- Verify effective date versioning
SELECT 
  port_of_loading_code,
  port_of_discharge_code,
  effective_from,
  effective_to,
  CASE 
    WHEN effective_to IS NULL THEN 'Current'
    WHEN effective_to >= CURRENT_DATE THEN 'Active'
    ELSE 'Expired'
  END as status
FROM rate_card_lane_pairs
ORDER BY port_of_loading_code, effective_from;
```

This redesigned structure provides a solid foundation for accurate freight rate management while maintaining the flexibility needed for various business scenarios. The implementation addresses all identified issues and provides a clear path forward for development.
