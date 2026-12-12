// shared/auth.tsx — OWNER: Lead. Session state for every area of the app.
// Backend contract (Agent 5):  GET /api/auth/me → { user: {id, role, email, lang}, client: ClientStatus | null, partner: {...} | null }
//   const { user, client, loading, refresh, logout, acceptToken } = useAuth();
//   <RequireAuth roles={['client']}>…</RequireAuth>   redirects to /login when signed out, shows "no access" for a wrong role
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { api, getToken, onTokenChange, setToken } from './api';
import { Spinner } from './ui';
import { useLang } from './i18n';

export type Role = 'client' | 'ib_partner' | 'support' | 'dealer' | 'compliance' | 'finance' | 'admin';
export const STAFF_ROLES: Role[] = ['support', 'dealer', 'compliance', 'finance', 'admin'];
export interface User { id: string; role: Role; email: string; lang: 'en' | 'ar'; }
export interface ClientStatus {
  userId: string; clientNo: number | null; fullName: string; country: string; category: 'retail' | 'professional';
  kycStatus: 'not_started' | 'pending' | 'approved' | 'rejected'; appropriateness: 'not_taken' | 'passed' | 'failed';
  screening: 'clear' | 'match' | 'pending'; liveTradingAllowed: boolean; referredByPartnerId: string | null; createdAt: number;
}
interface AuthCtx {
  user: User | null; client: ClientStatus | null; partner: any | null; loading: boolean;
  refresh(): Promise<void>; logout(): Promise<void>;
  /** Call after a successful login / 2FA step with the session token. */
  acceptToken(token: string): Promise<void>;
}
const Ctx = createContext<AuthCtx | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ user: User | null; client: ClientStatus | null; partner: any | null; loading: boolean }>({ user: null, client: null, partner: null, loading: !!getToken() });
  const refresh = useCallback(async () => {
    if (!getToken()) { setState({ user: null, client: null, partner: null, loading: false }); return; }
    try {
      const me = await api.get('/api/auth/me');
      setState({ user: me.user, client: me.client ?? null, partner: me.partner ?? null, loading: false });
    } catch { setState({ user: null, client: null, partner: null, loading: false }); }
  }, []);
  useEffect(() => { void refresh(); return onTokenChange(() => { if (!getToken()) setState({ user: null, client: null, partner: null, loading: false }); }); }, [refresh]);
  const logout = useCallback(async () => { try { await api.post('/api/auth/logout'); } catch { /* already signed out */ } setToken(null); }, []);
  const acceptToken = useCallback(async (token: string) => { setToken(token); await refresh(); }, [refresh]);
  return <Ctx.Provider value={{ ...state, refresh, logout, acceptToken }}>{children}</Ctx.Provider>;
}
export function useAuth(): AuthCtx { return useContext(Ctx)!; }

export function homeFor(role: Role): string {
  return role === 'client' ? '/portal' : role === 'ib_partner' ? '/partner' : '/backoffice';
}

export function RequireAuth({ roles, children, loginPath = '/login' }: { roles?: Role[]; children: ReactNode; loginPath?: string }) {
  const { user, loading } = useAuth();
  const loc = useLocation();
  const { lang } = useLang();
  if (loading) return <div className="page-center"><Spinner /></div>;
  if (!user) return <Navigate to={`${loginPath}?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  if (roles && !roles.includes(user.role)) {
    return <div className="page-center"><div className="alert bad" role="alert">{lang === 'ar' ? 'ليس لديك صلاحية لعرض هذه الصفحة.' : 'You do not have access to this page.'}</div></div>;
  }
  return <>{children}</>;
}
