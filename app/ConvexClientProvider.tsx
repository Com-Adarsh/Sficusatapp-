"use client";

import { ConvexHttpClient } from "convex/browser";
import type { FunctionReference } from "convex/server";
import { createContext, ReactNode, useContext, useMemo } from "react";
import { createClient } from "@/lib/supabase/client";

/**
 * Minimal Convex client used by the profile, dashboard and AI pages.
 *
 * It calls Convex over HTTP only when a page asks for data. The previous
 * ConvexReactClient opened a WebSocket on every page of the site, which kept
 * reconnecting (and logging errors) even on pages that never use Convex.
 */
export type OptionalConvex = {
  query: (fn: FunctionReference<"query">, args: Record<string, unknown>) => Promise<unknown>;
  mutation: (fn: FunctionReference<"mutation">, args: Record<string, unknown>) => Promise<unknown>;
};

async function authedClient(url: string) {
  const client = new ConvexHttpClient(url);
  const { data } = await createClient().auth.getSession();
  if (data.session?.access_token) client.setAuth(data.session.access_token);
  return client;
}

const ConvexClientContext = createContext<OptionalConvex | null>(null);

/** The Convex client, or null when NEXT_PUBLIC_CONVEX_URL is not configured. */
export function useOptionalConvex() {
  return useContext(ConvexClientContext);
}

export function ConvexClientProvider({ children }: { children: ReactNode }) {
  const convex = useMemo<OptionalConvex | null>(() => {
    const url = process.env.NEXT_PUBLIC_CONVEX_URL;
    if (!url) return null;
    return {
      query: async (fn, args) => (await authedClient(url)).query(fn, args),
      mutation: async (fn, args) => (await authedClient(url)).mutation(fn, args),
    };
  }, []);

  return <ConvexClientContext.Provider value={convex}>{children}</ConvexClientContext.Provider>;
}
