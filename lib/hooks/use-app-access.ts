"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSchemaMissing } from "@/lib/supabase/errors";

export type AppAccess = {
  state: "loading" | "signed-out" | "not-set-up" | "ready";
  userId: string | null;
  email: string | null;
  isAdmin: boolean;
  isSamskaraModerator: boolean;
  /** Department keys (lib/cusat-catalog ids) this user is the assigned coordinator for. */
  departments: string[];
};

const INITIAL: AppAccess = { state: "loading", userId: null, email: null, isAdmin: false, isSamskaraModerator: false, departments: [] };

/**
 * Reads the viewer's admin, Samskara moderator and department coordinator
 * access (migration 0017). Used only to decide which controls to show: the
 * database applies the same rules to every read and write.
 */
export function useAppAccess(): AppAccess & { reload: () => void } {
  const [access, setAccess] = useState<AppAccess>(INITIAL);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!data.user) return setAccess({ ...INITIAL, state: "signed-out" });
      const [admin, moderator, depts] = await Promise.all([
        supabase.rpc("is_app_admin"),
        supabase.rpc("is_samskara_moderator"),
        supabase.from("academic_department_coordinators").select("department_key").eq("user_id", data.user.id),
      ]);
      if (cancelled) return;
      const missing = [admin.error, moderator.error, depts.error].some((e) => e && (isSchemaMissing(e) || e.code === "PGRST202"));
      setAccess({
        state: missing ? "not-set-up" : "ready",
        userId: data.user.id,
        email: data.user.email ?? null,
        isAdmin: admin.data === true,
        isSamskaraModerator: moderator.data === true,
        departments: (depts.data ?? []).map((d) => String(d.department_key)),
      });
    })();
    return () => { cancelled = true; };
  }, [nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  return { ...access, reload };
}

export const NOT_SET_UP_MESSAGE = "This feature is not switched on in the database yet. Run migration 0017_coordinators_samskara_attendance.sql in Supabase to turn it on.";
