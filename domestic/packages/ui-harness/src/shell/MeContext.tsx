/**
 * The seat's own description (GET /auth/me), fetched once per sign-in by the shell and shared with
 * every screen under it, so a screen can ask "will the server let me do this?" without a request of
 * its own and without a second copy of the rule.
 *
 * `null` means "not known yet, or the lookup failed". Callers treat that as "show the control":
 * the route is still the authority, and a missing answer must never make a working button vanish.
 */
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { getMe, type Me } from './session';

export interface MeState { me: Me | null; error: string | null; reload: () => void }
const MeCtx = createContext<MeState>({ me: null, error: null, reload: () => {} });

export function MeProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    let live = true;
    getMe().then((m) => { if (live) { setMe(m); setError(null); } })
      .catch((e) => { if (live) setError(String((e as Error).message)); });
    return () => { live = false; };
  }, [tick]);
  return <MeCtx.Provider value={{ me, error, reload }}>{children}</MeCtx.Provider>;
}

export const useMe = (): MeState => useContext(MeCtx);

/**
 * "May this seat run this ops command?" true when the answer is yes OR not yet known (see above),
 * false only when the server has said the role does not hold it.
 */
export function useCanRunOps(): (commandType: string) => boolean {
  const { me } = useMe();
  return (commandType) => !me || me.ops_command_types.includes(commandType);
}

/**
 * Does this tenant keep receivables in Trizel? `true` when the answer is not known yet or could not be read: an
 * unknown switch must never hide a screen (the same rule as for permissions).
 */
export function useReceivables(): boolean {
  const { me } = useMe();
  return receivablesOf(me);
}

/**
 * The switch out of a /auth/me answer. Written for an OLDER server too: a response with no `features` at all (the answer
 * from before the switch existed) must read as "show", not crash the whole desk on `undefined.receivables`.
 */
export function receivablesOf(me: Pick<Me, 'features'> | { features?: undefined } | null): boolean {
  return (me as { features?: { receivables?: boolean } } | null)?.features?.receivables !== false;
}
