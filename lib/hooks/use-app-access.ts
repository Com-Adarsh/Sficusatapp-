"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { isSchemaMissing } from "@/lib/supabase/errors";
import type { Assignment, ModerationAccess } from "@/lib/moderation";

export type AppAccess = {
  state: "loading" | "signed-out" | "not-set-up" | "ready";
  userId: string | null;
  email: string | null;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  isSamskaraModerator: boolean;
  /** Department keys (lib/cusat-catalog ids) this user is the assigned coordinator for. */
  departments: string[];
  /** Department keys this user moderates for the Academic Helpdesk. */
  moderatedDepartments: string[];
  /** Area assignments from migration 0020 (empty before it runs). */
  assignments: Assignment[];
};

const INITIAL: AppAccess = {
  state: "loading", userId: null, email: null, isAdmin: false, isSuperAdmin: false, isSamskaraModerator: false,
  departments: [], moderatedDepartments: [], assignments: [],
};

const missing = (e: { code?: string } | null) => !!e && (isSchemaMissing(e) || e.code === "PGRST202");

/**
 * Reads the viewer's superadmin, admin and moderator access (migrations 0017
 * and 0020). Used only to decide which controls to show: the database applies
 * the same rules to every read and write.
 */
export function useAppAccess(): AppAccess & { reload: () => void; canModerate: (area: string, department?: string) => boolean } {
  const [access, setAccess] = useState<AppAccess>(INITIAL);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (cancelled) return;
      if (!data.user) return setAccess({ ...INITIAL, state: "signed-out" });
      const base = { userId: data.user.id, email: data.user.email ?? null };

      const [mine, moderator] = await Promise.all([supabase.rpc("my_moderation_access"), supabase.rpc("is_samskara_moderator")]);
      if (cancelled) return;
      if (!mine.error && mine.data) {
        const m = mine.data as ModerationAccess;
        const assignments = m.assignments ?? [];
        const depts = (area: string) => assignments.filter((a) => a.area_id === area && a.department_key).map((a) => a.department_key as string);
        return setAccess({
          ...base,
          state: "ready",
          isAdmin: m.is_admin === true,
          isSuperAdmin: m.is_super_admin === true,
          isSamskaraModerator: moderator.data === true,
          departments: depts("academic_coordinator"),
          moderatedDepartments: depts("academic_helpdesk"),
          assignments,
        });
      }

      // Before 0020: the 0017 tables.
      const [admin, depts] = await Promise.all([
        supabase.rpc("is_app_admin"),
        supabase.from("academic_department_coordinators").select("department_key").eq("user_id", data.user.id),
      ]);
      if (cancelled) return;
      setAccess({
        ...INITIAL,
        ...base,
        state: [admin.error, moderator.error, depts.error].some(missing) ? "not-set-up" : "ready",
        isAdmin: admin.data === true,
        isSamskaraModerator: moderator.data === true,
        departments: (depts.data ?? []).map((d) => String(d.department_key)),
      });
    })();
    return () => { cancelled = true; };
  }, [nonce]);

  const reload = useCallback(() => setNonce((n) => n + 1), []);
  const canModerate = useCallback((area: string, department?: string) =>
    access.isSuperAdmin || access.assignments.some((a) => a.area_id === area && (!department || !a.department_key || a.department_key === department)),
  [access.isSuperAdmin, access.assignments]);
  return { ...access, reload, canModerate };
}

export const NOT_SET_UP_MESSAGE = "This feature is not switched on in the database yet. Run migrations 0017_coordinators_samskara_attendance.sql and 0020_superadmin_moderator_areas.sql in Supabase to turn it on.";
