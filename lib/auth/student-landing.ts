import type { SupabaseClient } from "@supabase/supabase-js";
import { isStudent, readRoleGrants } from "./roles";
import { isProfileComplete } from "@/lib/profile";

/**
 * Where a signed-in student should be sent when they open "/" or "/dashboard".
 *
 * - Non-student roles (admins, moderators, coordinators) are never redirected:
 *   they keep their usual landing pages.
 * - A student whose required profile fields are missing goes to profile setup,
 *   with ?next=/dashboard so setup ends on the dashboard.
 * - Otherwise "/" goes to the dashboard.
 *
 * Fails safe: if roles or the profile cannot be read, nothing is redirected to
 * /profile, so a database problem can never cause a redirect loop.
 * /profile itself never redirects back here while incomplete.
 */
export async function studentLanding(supabase: SupabaseClient, userId: string, pathname: string): Promise<string | null> {
  if (pathname !== "/" && pathname !== "/dashboard") return null;

  const grants = await readRoleGrants(supabase, userId);
  if (grants === null || !isStudent(grants)) return null;

  const { data: row, error } = await supabase
    .from("profiles")
    .select("department_id, programme_id, semester, scheme")
    .eq("id", userId)
    .maybeSingle();

  if (error) return pathname === "/" ? "/dashboard" : null;
  if (!isProfileComplete(row)) return "/profile?next=%2Fdashboard";
  return pathname === "/" ? "/dashboard" : null;
}
