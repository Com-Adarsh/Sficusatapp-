import type { SupabaseClient } from "@supabase/supabase-js";

export type RoleGrant = { name: string; initiative: string | null };

/**
 * Reads a user's role grants. RLS limits user_roles to the viewer's own rows.
 * Returns null when the roles could not be read (so callers can fail safe).
 */
export async function readRoleGrants(supabase: SupabaseClient, userId: string): Promise<RoleGrant[] | null> {
  // Two role models exist: the repo's (role_id -> public.roles, plus initiative)
  // and production's (a plain "role" text column, no roles table). Read every
  // column and support both.
  const { data: rows, error } = await supabase.from("user_roles").select("*").eq("user_id", userId);
  if (error) return null;
  const list = (rows ?? []) as Record<string, unknown>[];
  const roleIds = list.map((r) => r.role_id).filter((v) => v != null);
  let names: Record<string, string> = {};
  if (roleIds.length) {
    const { data } = await supabase.from("roles").select("id,name").in("id", roleIds as string[]);
    names = Object.fromEntries((data ?? []).map((r) => [String(r.id), String(r.name)]));
  }
  return list.flatMap((row) => {
    const name = typeof row.role === "string" ? row.role : row.role_id != null ? names[String(row.role_id)] : undefined;
    return name ? [{ name, initiative: typeof row.initiative === "string" ? row.initiative : null }] : [];
  });
}

export const STAFF_ROLES = ["moderator", "super_admin", "admin"];
export const COORDINATOR_ROLES = ["initiative_coordinator", "coordinator"];

/**
 * Roles that have their own workspace and keep their own landing page.
 * Everyone else (no role, or only student-side roles such as blood_donor or
 * scribe_volunteer) is treated as a student.
 */
const NON_STUDENT = [...STAFF_ROLES, ...COORDINATOR_ROLES, "samskara_moderator"];
export const isStudent = (grants: RoleGrant[]) => !grants.some((g) => NON_STUDENT.includes(g.name));

