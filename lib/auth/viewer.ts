import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

export type RoleGrant = { name: string; initiative: string | null };

/** Reads the signed-in user and their role grants. RLS limits user_roles to the viewer's own rows. */
export async function getViewer() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = (auth?.claims?.sub as string | undefined) ?? null;
  if (!userId) return { supabase, userId: null, grants: [] as RoleGrant[] };

  const { data: rows } = await supabase.from("user_roles").select("initiative, roles(name)").eq("user_id", userId);
  const grants = (rows ?? []).flatMap((row) => {
    const roles = row.roles as { name: string } | { name: string }[] | null;
    const names = Array.isArray(roles) ? roles.map((r) => r.name) : roles ? [roles.name] : [];
    return names.map((name) => ({ name, initiative: (row.initiative as string | null) ?? null }));
  });
  return { supabase, userId, grants };
}

export const isStaff = (grants: RoleGrant[]) => grants.some((g) => g.name === "moderator" || g.name === "super_admin");

export const coordinatesInitiative = (grants: RoleGrant[], initiative: string) =>
  isStaff(grants) || grants.some((g) => g.name === "initiative_coordinator" && g.initiative === initiative);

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
