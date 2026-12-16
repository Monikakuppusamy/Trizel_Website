// Test resolution stub — re-exports from the real actions module.
// This file exists so Vitest can resolve @kit/next/actions via the catch-all
// alias '@kit' → 'packages'. The real module is at
// ./src/actions/index.ts (exported via package.json exports: ./actions).
export { enhanceAction } from './src/actions/index';
