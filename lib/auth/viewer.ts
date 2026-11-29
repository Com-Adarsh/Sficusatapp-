import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type RoleGrant = { name: string; initiative: string | null };

/** Reads the signed-in user and their role grants. RLS limits user_roles to the viewer's own rows. */
export async function getViewer() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = (auth?.claims?.sub as string | undefined) ?? null;
  if (!userId) return { supabase, userId: null, grants: [] as RoleGrant[] };

  // Two role models exist: the repo's (role_id -> public.roles, plus initiative)
  // and production's (a plain "role" text column, no roles table). Read every
  // column and support both.
  const { data: rows } = await supabase.from("user_roles").select("*").eq("user_id", userId);
  const list = (rows ?? []) as Record<string, unknown>[];
  const roleIds = list.map((r) => r.role_id).filter((v) => v != null);
  let names: Record<string, string> = {};
  if (roleIds.length) {
    const { data } = await supabase.from("roles").select("id,name").in("id", roleIds as string[]);
    names = Object.fromEntries((data ?? []).map((r) => [String(r.id), String(r.name)]));
  }
  const grants: RoleGrant[] = list.flatMap((row) => {
    const name = typeof row.role === "string" ? row.role : row.role_id != null ? names[String(row.role_id)] : undefined;
    return name ? [{ name, initiative: typeof row.initiative === "string" ? row.initiative : null }] : [];
  });
  return { supabase, userId, grants };
}

const STAFF = ["moderator", "super_admin", "admin"];
const COORDINATOR = ["initiative_coordinator", "coordinator"];

export const isStaff = (grants: RoleGrant[]) => grants.some((g) => STAFF.includes(g.name));
export const isCoordinator = (grants: RoleGrant[]) => grants.some((g) => STAFF.includes(g.name) || COORDINATOR.includes(g.name));

export const coordinatesInitiative = (grants: RoleGrant[], initiative: string) =>
  isStaff(grants) ||
  // A coordinator role with no initiative (production's role model) covers every initiative.
  grants.some((g) => COORDINATOR.includes(g.name) && (g.initiative === null || g.initiative === initiative));

/**
 * Server-side gate for coordinator workspaces. Signed-out visitors go to sign-in,
 * signed-in users without the right role go to /403. Hiding links is not enough.
 */
export async function requireCoordinator(path: string, initiative?: string) {
  const viewer = await getViewer();
  if (!viewer.userId) redirect(`/sign-in?next=${encodeURIComponent(path)}`);
  const allowed = initiative ? coordinatesInitiative(viewer.grants, initiative) : isStaff(viewer.grants);
  if (!allowed) redirect("/403");
  return viewer as typeof viewer & { userId: string };
}
