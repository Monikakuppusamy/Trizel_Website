---
phase: quick-3
plan: 1
type: execute
wave: 1
depends_on: []
files_modified:
  - apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx
autonomous: true
requirements: []
---

<objective>
Fix initial page flash — prevent the debounce useEffect from triggering onSearchChange on first render.

Purpose: The debounce useEffect (lines 27-32) runs immediately on mount and calls onSearchChange with the initial value, which triggers state updates in the parent component causing a visual flash. By skipping this effect on first render, we preserve the parent's initial data.

Output: shipment-search-bar.tsx with useRef guard to skip debounce on first render
</objective>

<execution_context>
@/Users/vjvihsy/.claude/get-shit-done/workflows/execute-plan.md
</execution_context>

<context>
Current file: /Users/vjvihsy/claude-projects/trizel-ai/apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx

Problem: Lines 27-32 define a useEffect that calls onSearchChange(inputValue) on every mount and inputValue change. On first render, inputValue is set to the value prop (line 19), so the debounce effect fires immediately with the current value, triggering parent state updates.

Solution: Add useRef to track first render and skip the debounce effect once on mount.
</context>

<tasks>

<task type="auto">
  <name>Fix initial page flash by adding useRef guard to debounce useEffect</name>
  <files>apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx</files>
  <action>
1. Import useRef from react (add to existing import on line 3)
2. Add useRef state below the useState on line 19:
   ```
   const isFirstRender = useRef(true);
   ```
3. Modify the debounce useEffect (lines 27-32) to skip on first render:
   ```
   useEffect(() => {
     if (isFirstRender.current) {
       isFirstRender.current = false;
       return;
     }

     const timer = setTimeout(() => {
       onSearchChange(inputValue);
     }, 300);
     return () => clearTimeout(timer);
   }, [inputValue, onSearchChange]);
   ```

This ensures the debounce effect does NOT fire on mount, preventing the initial onSearchChange call that causes the flash.
  </action>
  <verify>
    Check the file was modified correctly:
    - Line 3: useEffect and useRef both imported
    - Line ~20: isFirstRender ref created
    - Lines 27-35: debounce useEffect has guard at top

    Test verification:
    ```bash
    grep -n "const isFirstRender = useRef" /Users/vjvihsy/claude-projects/trizel-ai/apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx
    grep -n "if (isFirstRender.current)" /Users/vjvihsy/claude-projects/trizel-ai/apps/web/app/home/[account]/shipments/_components/shipment-search-bar.tsx
    ```
  </verify>
  <done>
    shipment-search-bar.tsx has useRef guard that skips debounce on first render. The component will no longer trigger onSearchChange on mount, fixing the initial page flash.
  </done>
</task>

</tasks>

<verification>
File syntax is valid TypeScript and follows React patterns from CLAUDE.md.
Guard pattern matches the fix description exactly.
</verification>

<success_criteria>
- useRef imported from react
- isFirstRender ref created and initialized to true
- debounce useEffect skips execution on first render
- File compiles without errors
</success_criteria>

<output>
After completion, update: .planning/STATE.md with quick task 3 entry added to "Quick Tasks Completed" table
</output>
