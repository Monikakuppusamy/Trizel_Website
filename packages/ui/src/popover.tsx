// Test resolution stub — re-exports from the real shadcn popover component.
// This file exists so Vitest can resolve @kit/ui/popover via the catch-all
// alias '@kit/ui' → 'packages/ui/src'. The real component is at
// ./shadcn/popover.tsx (exported via package.json exports: ./popover).
export {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverAnchor,
} from './shadcn/popover';
