import { createContext, useContext, useEffect, type ReactNode } from "react";
import type { Me } from "@baanbill/core";
import { api } from "./api";
import { useAsync } from "./components/ui";
import { supabase } from "./supabase";

interface SessionValue {
  me: Me | null;
  loading: boolean;
  reload: () => void;
}
const Ctx = createContext<SessionValue>({ me: null, loading: true, reload: () => {} });

export function SessionProvider({ children }: { children: ReactNode }) {
  const { data, loading, reload } = useAsync(() => api.me().catch(() => null), []);
  useEffect(() => {
    if (!supabase) return;
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") reload();
    });
    return () => sub.subscription.unsubscribe();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return <Ctx.Provider value={{ me: data, loading, reload }}>{children}</Ctx.Provider>;
}

export const useSession = () => useContext(Ctx);
