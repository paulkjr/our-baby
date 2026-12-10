"use client";

import { createContext, use, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api } from "@/lib/auth/client";
import type { Me } from "@/lib/auth/shared";
import { bindUser } from "@/lib/store";
import { startSync } from "@/lib/sync";

interface SessionValue {
  /** null until the server has answered. */
  me: Me | null;
  refresh: () => Promise<void>;
}

const SessionContext = createContext<SessionValue>({ me: null, refresh: async () => {} });

export const useSession = () => use(SessionContext);

/**
 * Asks the server who is signed in (again whenever the app comes back to the
 * front, so a removed person or a changed role shows up). That person logs every
 * new entry, and the shared log starts syncing. A 401 goes back to the sign-in page.
 */
export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);

  const retry = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async function ask(): Promise<void> {
    const r = await api<Me>("/api/auth/me");
    if (!r.ok) {
      // Our Baby's server can't be reached yet (signed out goes to sign-in instead): ask again
      // shortly, so syncing still starts and entries made meanwhile don't wait unseen.
      if (r.status !== 401 && !retry.current) {
        retry.current = setTimeout(() => {
          retry.current = null;
          void ask();
        }, 5000);
      }
      return;
    }
    setMe(r.data);
    // That person's copy of the shared log on this phone, kept in step from now on.
    bindUser({ id: r.data.id, name: r.data.displayName, tone: r.data.role === "parent" ? "forest" : "walnut", role: r.data.role });
    startSync();
  }, []);

  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === "visible") void refresh();
    };
    onShow();
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("online", onShow);
    return () => {
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("online", onShow);
    };
  }, [refresh]);

  const value = useMemo(() => ({ me, refresh }), [me, refresh]);
  return <SessionContext value={value}>{children}</SessionContext>;
}
