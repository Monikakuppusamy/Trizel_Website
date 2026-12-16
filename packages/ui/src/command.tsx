// Test resolution stub — re-exports from the real shadcn command component.
// This file exists so Vitest can resolve @kit/ui/command via the catch-all
// alias '@kit/ui' → 'packages/ui/src'. The real component is at
// ./shadcn/command.tsx (exported via package.json exports: ./command).
export {
  Command,
  CommandDialog,
  CommandInput,
  CommandList,
  CommandEmpty,
  CommandGroup,
  CommandItem,
  CommandShortcut,
  CommandSeparator,
} from './shadcn/command';
