"use client";

import { useEffect, useState } from "react";
import { useOptionalConvex } from "@/app/ConvexClientProvider";
import { api } from "@/lib/convex-api";
import { createClient } from "@/lib/supabase/client";

export type AcademicProfile = {
  fullName: string;
  studentId?: string | null;
  rollNumber?: string | null;
  departmentId?: string | null;
  programme?: string | null;
  semester?: number | null;
  year?: number | null;
  scheme?: string | null;
  campus?: string | null;
};

export type ProfileState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "unavailable"; message: string }
  | { status: "ready"; profile: AcademicProfile | null; email: string | null };

/**
 * Loads the signed-in student's academic profile from Convex without throwing.
 * `useQuery` from convex/react throws into the React tree when a function is
 * missing on the deployment, which blanks the whole page. Calling the client
 * directly lets pages show an "unavailable" state instead.
 */
export function useAcademicProfile(): ProfileState & { reload: () => void } {
  const convex = useOptionalConvex();
  const [state, setState] = useState<ProfileState>({ status: "loading" });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const { data } = await createClient().auth.getUser();
      if (cancelled) return;
      if (!data.user) return setState({ status: "signed-out" });
      if (!convex) return setState({ status: "unavailable", message: "The profile service is not configured." });
      try {
        const profile = (await convex.query(api.platform.myAcademicProfile, {})) as AcademicProfile | null;
        if (!cancelled) setState({ status: "ready", profile, email: data.user.email ?? null });
      } catch {
        if (!cancelled) setState({ status: "unavailable", message: "The profile service is temporarily unavailable." });
      }
    })();
    return () => { cancelled = true; };
  }, [convex, nonce]);

  return { ...state, reload: () => setNonce((n) => n + 1) };
}
