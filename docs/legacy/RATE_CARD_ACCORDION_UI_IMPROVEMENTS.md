# Rate Card Accordion UI Improvements

## Overview
Implemented accordion-style UI components for better navigation and management of rate cards with many lane pairs and charges.

## Problems Solved

1. **Linear Display Issues**: When a rate card has 100+ lane pairs, finding and editing a specific one (like #67) was very difficult
2. **Charges Visibility**: Charges were displayed separately, making it hard to see which charges belong to which lane pair
3. **Edit Form Navigation**: The edit form showed all lane pairs expanded, making it overwhelming for large rate cards

## Solutions Implemented

### 1. Lane Pairs Accordion for View Page (`lane-pairs-accordion.tsx`)

**Features**:
- Collapsible lane pairs with expand/collapse functionality
- Search functionality to quickly find specific lanes by location code
- Filter by service scope (CY-CY, Door-Door, etc.)
- Expand All / Collapse All buttons
- Integrated charges display within each lane pair
- Shows lane pair count and filtered count
- Visual indicators for number of charges per lane

**Benefits**:
- Quick navigation to specific lane pairs
- Better organization of related data
- Reduced scrolling for large datasets
- Clear association between lanes and their charges

### 2. Lane Pairs Edit Accordion (`lane-pairs-edit-accordion.tsx`)

**Features**:
- Collapsible form sections for each lane pair
- Search to find specific lane pairs when editing
- Visual error indicators on collapsed lanes
- Delete confirmation dialog
- Add new lane pair button
- Auto-collapse deleted lanes
- Summary view shows key information when collapsed

**Benefits**:
- Easier editing of specific lane pairs
- Less overwhelming form interface
- Quick identification of lanes with errors
- Safer deletion with confirmation

### 3. Integration Changes

**Rate Card Details Page**:
- Removed separate "Charges" tab
- Combined "Lane Pairs & Charges" in one tab
- Removed the old `ChargesSection` component
- Cleaner, more intuitive navigation

## Usage

### For View Page
```tsx
<LanePairsAccordion 
  lanePairs={lane_pairs} 
  charges={charge_mappings}
  showCharges={true}
/>
```

### For Edit Forms
```tsx
<LanePairsEditAccordion
  form={form}
  onAddLanePair={handleAddLanePair}
  onRemoveLanePair={handleRemoveLanePair}
  renderLanePairFields={(index) => (
    // Your lane pair form fields
  )}
  isEditing={true}
/>
```

## User Experience Improvements

1. **Performance**: Only expanded sections render their full content
2. **Searchability**: Quick search across all lane pairs
3. **Clarity**: Clear visual hierarchy and grouping
4. **Efficiency**: Bulk operations (expand/collapse all)
5. **Context**: See charges in context with their lane pairs

## Future Enhancements

1. **Bulk Edit**: Select multiple lane pairs for bulk operations
2. **Export Selected**: Export only specific lane pairs
3. **Keyboard Navigation**: Arrow keys to navigate between lanes
4. **Remember State**: Persist expanded/collapsed state
5. **Advanced Filters**: More filter options (date ranges, amounts, etc.)