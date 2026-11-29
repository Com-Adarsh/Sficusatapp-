"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { PROFILE_COLUMNS, rowToProfile, type AcademicProfile, type ProfileRow } from "@/lib/profile";

export type { AcademicProfile } from "@/lib/profile";

export type ProfileState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "unavailable"; message: string }
  | { status: "ready"; profile: AcademicProfile; email: string | null; exists: boolean };

/**
 * Loads the signed-in student's academic profile from Supabase public.profiles.
 * Row level security only returns the viewer's own row. A missing row (an
 * account created before the signup trigger existed) is treated as an empty
 * profile; saving creates it.
 */
export function useAcademicProfile(): ProfileState & { reload: () => void } {
  const [state, setState] = useState<ProfileState>({ status: "loading" });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data, error: authError } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!data.user) {
        // A network failure is not the same as being signed out.
        if (authError && !/session|jwt|auth/i.test(authError.message)) {
          return setState({ status: "unavailable", message: "Could not reach the sign-in service." });
        }
        return setState({ status: "signed-out" });
      }
      const user = data.user;
      const metaName = typeof user.user_metadata?.full_name === "string" ? user.user_metadata.full_name : "";
      const { data: row, error } = await supabase
        .from("profiles")
        .select(PROFILE_COLUMNS)
        .eq("id", user.id)
        .maybeSingle<ProfileRow>();
      if (cancelled) return;
      if (error) {
        return setState({ status: "unavailable", message: "Your profile could not be loaded." });
      }
      const profile = rowToProfile(
        row ?? {
          id: user.id, full_name: null, student_id: null,
          roll_number: typeof user.user_metadata?.roll_number === "string" ? user.user_metadata.roll_number : null,
          department_id: null, programme_id: null, semester: null, year_of_study: null, scheme: null, campus: null,
        },
        metaName,
      );
      setState({ status: "ready", profile, email: user.email ?? null, exists: Boolean(row) });
    })().catch(() => {
      if (!cancelled) setState({ status: "unavailable", message: "Could not reach the server." });
    });
    return () => { cancelled = true; };
  }, [nonce]);

  return { ...state, reload: () => setNonce((n) => n + 1) };
}
