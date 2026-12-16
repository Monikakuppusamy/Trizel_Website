# Lane routes

One file per wave-1 lane (`fin.ts`, `ops.ts`, `svc.ts`). Each exports a `LaneMount` (see `../server.ts`):

```ts
import type { LaneMount } from '../server';
export const mountFin: LaneMount = async ({ req, res, url, sess, asUser, json, rec }) => {
  if (req.method === 'GET' && url.pathname === '/fin/invoices') { /* ... */ return true; }
  return false;   // not mine
};
```

Every data access goes through `asUser(sess, q => ...)` so RLS applies exactly as it does for the mobile app.
Register with two one-line edits in `server.ts`: the import, and the name inside `LANE_MOUNTS`. Nothing else in `server.ts` is yours.

**A new or moved module copies `cus.ts` instead** (TRZ-031, ADR-018 Amendment 1 §10): its routes are a declared table
(`DeclaredRoute` in `../declaredRoutes.ts`), each row naming its permissions, and the mount calls `runDeclared`, which
checks the caller and the permission before the handler runs. The handler never calls `asUser` itself. Copy
`../cusAccessCensus.test.ts` with it.
