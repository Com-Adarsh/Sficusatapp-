"use client";

import { ConvexProvider, ConvexReactClient } from "convex/react";
import { createContext, ReactNode, useContext, useEffect, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";

async function fetchSupabaseToken() {
  const { data } = await createClient().auth.getSession();
  return data.session?.access_token ?? null;
}

const ConvexClientContext = createContext<ConvexReactClient | null>(null);

/** The Convex client, or null when NEXT_PUBLIC_CONVEX_URL is not configured. */
export function useOptionalConvex() {
  return useContext(ConvexClientContext);
}

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const convex = useMemo(() => {
    const url = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!url) return null;
    const client = new ConvexReactClient(url);
    // Set auth when the client is created, before any child effect runs a query.
    if (typeof window !== "undefined") void client.setAuth(fetchSupabaseToken);
    return client;
  }, []);

  useEffect(() => {
    if (!convex) return;
    const { data: listener } = createClient().auth.onAuthStateChange(() => {
      void convex.setAuth(fetchSupabaseToken);
    });
    return () => listener.subscription.unsubscribe();
  }, [convex]);

  return (
    <ConvexClientContext.Provider value={convex}>
      {convex ? <ConvexProvider client={convex}>{children}</ConvexProvider> : children}
    </ConvexClientContext.Provider>
  );
}
