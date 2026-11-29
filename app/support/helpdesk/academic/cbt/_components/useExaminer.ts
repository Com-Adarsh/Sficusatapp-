"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

export type ExaminerAccess = { state: "loading" | "signed-out" | "denied" | "not-set-up" | "ok"; isStaff: boolean; userId: string | null };

/** Client-side gate for the examiner workspace. The database enforces the same rule on every read and write. */
export function useExaminer(): ExaminerAccess {
  const [access, setAccess] = useState<ExaminerAccess>({ state: "loading", isStaff: false, userId: null });
  useEffect(() => {
    (async () => {
      const supabase = createClient();
      const { data } = await supabase.auth.getUser();
      if (!data.user) return setAccess({ state: "signed-out", isStaff: false, userId: null });
      const [ex, st] = await Promise.all([supabase.rpc("cbt_is_examiner"), supabase.rpc("cbt_is_staff")]);
      if (ex.error) return setAccess({ state: "not-set-up", isStaff: false, userId: data.user.id });
      setAccess({ state: ex.data ? "ok" : "denied", isStaff: !!st.data, userId: data.user.id });
    })();
  }, []);
  return access;
}
