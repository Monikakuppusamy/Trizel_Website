---
phase: quick-4
plan: 1
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx
autonomous: true
requirements: []
user_setup: []

must_haves:
  truths:
    - "Buffer status dropdown does not crash on initial render"
    - "Selecting 'Any' clears the buffer status filter (empty string)"
    - "Dropdown renders with all four options visible"
  artifacts:
    - path: "apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx"
      provides: "Fixed Select component with valid SelectItem values"
      contains: "value=\"__all__\""
  key_links:
    - from: "SelectItem value"
      to: "Radix UI Select.Item constraint"
      via: "value must be non-empty string"
      pattern: "value=\"__all__\""
    - from: "onValueChange handler"
      to: "FilterState"
      via: "convert __all__ to empty string"
      pattern: "v === '__all__' \\? '' : v"
    - from: "Select value prop"
      to: "FilterState.bufferStatus"
      via: "convert empty string to __all__"
      pattern: "filters\\.bufferStatus \\|| '__all__'"
---

<objective>
Fix Filter Panel crash caused by empty SelectItem value in the Buffer Status dropdown. Radix UI Select.Item component does not allow empty string values, causing a runtime error when the component mounts.

Purpose: Restore functionality to the shipment filter panel
Output: Working dropdown with proper "Any" option
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
</execution_context>

<context>
@.planning/STATE.md
@.planning/PROJECT.md
</context>

<tasks>

<task type="auto">
  <name>Task 1: Fix empty SelectItem value in Buffer Status dropdown</name>
  <files>apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx</files>
  <action>
Make three targeted edits to fix the Radix UI Select crash:

**Edit 1 (Line 100):** Update the Select value prop to map empty string to "__all__" for Radix UI compatibility:
```typescript
// BEFORE:
value={filters.bufferStatus}

// AFTER:
value={filters.bufferStatus || '__all__'}
```

**Edit 2 (Line 101):** Update the onValueChange handler to convert "__all__" back to empty string when updating the filter state:
```typescript
// BEFORE:
onValueChange={(v) => handleChange('bufferStatus', v as FilterState['bufferStatus'])}

// AFTER:
onValueChange={(v) => handleChange('bufferStatus', v === '__all__' ? '' : (v as FilterState['bufferStatus']))}
```

**Edit 3 (Line 107):** Change the SelectItem value from empty string to "__all__":
```typescript
// BEFORE:
<SelectItem value="">Any</SelectItem>

// AFTER:
<SelectItem value="__all__">Any</SelectItem>
```

Rationale: Radix UI Select.Item requires a non-empty string value. The component still stores empty string in FilterState.bufferStatus (the actual filter state), but uses "__all__" internally for the Radix UI component. The conversion happens in the handler and value prop mapping.
  </action>
  <verify>
1. File compiles without TypeScript errors: `pnpm typecheck`
2. Component renders without console errors: Open browser DevTools, navigate to shipment list, inspect console for errors
3. Dropdown opens and shows all four options: "Any", "Green (15+ days)", "Amber (8-14 days)", "Red (≤7 days)"
4. Selecting "Any" clears the buffer status filter (filters.bufferStatus becomes '')
5. Selecting other options preserves their values ('green', 'amber', 'red')
  </verify>
  <done>
SelectItem value changed from "" to "__all__", onValueChange handler converts "__all__" to empty string, Select value prop maps empty string to "__all__". No runtime errors on dropdown render or interaction.
  </done>
</task>

</tasks>

<verification>
After execution:
1. Verify shipment-filter-panel.tsx has all three edits applied
2. Confirm pnpm typecheck passes
3. Test dropdown rendering and selection without errors
4. Verify "Any" selection results in empty string filter state
</verification>

<success_criteria>
- Buffer Status dropdown renders without throwing Radix UI error
- "Any" option is selectable and clears the filter
- All four options display correctly
- No TypeScript or runtime errors
</success_criteria>

<output>
After completion, the file should be committed with: `git add apps/web/app/home/[account]/shipments/_components/shipment-filter-panel.tsx && git commit -m "fix(quick-4): fix Filter Panel crash — change empty SelectItem value to __all__"`

Update STATE.md with quick task 4 completion.
</output>
