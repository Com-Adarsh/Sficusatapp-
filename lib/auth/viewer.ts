import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

import { COORDINATOR_ROLES, STAFF_ROLES, readRoleGrants, type RoleGrant } from "./roles";

export { readRoleGrants, isStudent, type RoleGrant } from "./roles";

/** Reads the signed-in user and their role grants. RLS limits user_roles to the viewer's own rows. */
export async function getViewer() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  const userId = (auth?.claims?.sub as string | undefined) ?? null;
  if (!userId) return { supabase, userId: null, grants: [] as RoleGrant[] };

  const grants = (await readRoleGrants(supabase, userId)) ?? [];
  return { supabase, userId, grants };
}

const STAFF = STAFF_ROLES;
const COORDINATOR = COORDINATOR_ROLES;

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
