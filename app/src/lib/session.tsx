import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { api } from "./api";
import { can as canRole, type Permission } from "../../../shared/rbac";

export interface Session { authenticated: boolean; mode?: "demo" | "oidc"; tenant?: { id: string; name: string }; user?: { id: string; name: string; email: string; role: string } }
const Ctx = createContext<{ session: Session | null; refresh: () => Promise<void>; logout: () => Promise<void>; can: (p: Permission) => boolean }>({ session: null, refresh: async () => {}, logout: async () => {}, can: () => false });

export function SessionProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const refresh = useCallback(async () => {
    try { setSession(await api.get<Session>("/session")); } catch { setSession({ authenticated: false }); }
  }, []);
  const logout = useCallback(async () => { await api.post("/auth/logout").catch(() => {}); setSession({ authenticated: false }); }, []);
  useEffect(() => {
    refresh();
    const h = () => setSession({ authenticated: false });
    window.addEventListener("tno:unauthorized", h);
    return () => window.removeEventListener("tno:unauthorized", h);
  }, [refresh]);
  const can = useCallback((p: Permission) => canRole(session?.user?.role, p), [session]);
  return <Ctx.Provider value={{ session, refresh, logout, can }}>{children}</Ctx.Provider>;
}
export const useSession = () => useContext(Ctx);
