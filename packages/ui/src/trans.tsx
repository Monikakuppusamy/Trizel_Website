// Test resolution stub — re-exports the real Trans component.
// This file exists so Vitest can resolve @kit/ui/trans via the catch-all
// alias '@kit/ui' → 'packages/ui/src'. The real component is at
// ./makerkit/trans.tsx (exported via package.json exports: ./trans).
export { Trans } from './makerkit/trans';
