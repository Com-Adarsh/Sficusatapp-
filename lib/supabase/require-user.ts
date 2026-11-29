"use client";

import { createClient } from "@/lib/supabase/client";

/** Returns the signed-in user, or sends the visitor to sign-in and returns null. */
export async function requireBrowserUser() {
  const supabase = createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) {
    const next = window.location.pathname + window.location.search;
    window.location.href = `/sign-in?next=${encodeURIComponent(next)}`;
    return null;
  }
  return { supabase, user: data.user };
}
