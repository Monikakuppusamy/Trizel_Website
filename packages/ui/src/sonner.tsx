// Test resolution stub — re-exports from the real sonner component.
// This file exists so Vitest can resolve @kit/ui/sonner via the catch-all
// alias '@kit/ui' → 'packages/ui/src'. The real component is at
// ./shadcn/sonner.tsx (exported via package.json exports: ./sonner).
export { Toaster } from './shadcn/sonner';
export { toast } from 'sonner';
