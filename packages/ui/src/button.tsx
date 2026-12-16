// Test resolution stub — re-exports from the real shadcn button component.
// This file exists so Vitest can resolve @kit/ui/button via the catch-all
// alias '@kit/ui' → 'packages/ui/src'. The real component is at
// ./shadcn/button.tsx (exported via package.json exports: ./button).
export { Button, buttonVariants } from './shadcn/button';
