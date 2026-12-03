'use client';
import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api } from './client';

export interface Me {
  id: string; email: string; username: string; role: 'player' | 'admin'; state: string; stateName: string;
  gc: number; sc: number; selfExcludedUntil: string | null; createdAt: string;
}
interface Ctx { me: Me | null; loading: boolean; scEligible: boolean; refill: any; reload: () => Promise<void> }
const MeCtx = createContext<Ctx>({ me: null, loading: true, scEligible: false, refill: null, reload: async () => {} });

export function MeProvider({ children }: { children: React.ReactNode }) {
  const [state, setState] = useState<Omit<Ctx, 'reload'>>({ me: null, loading: true, scEligible: false, refill: null });
  const reload = useCallback(async () => {
    try {
      const r = await api('/api/me');
      setState({ me: r.user, loading: false, scEligible: !!r.scEligible, refill: r.refill });
    } catch { setState((s) => ({ ...s, loading: false })); }
  }, []);
  useEffect(() => { reload(); }, [reload]);
  return <MeCtx.Provider value={{ ...state, reload }}>{children}</MeCtx.Provider>;
}
export const useMe = () => useContext(MeCtx);
