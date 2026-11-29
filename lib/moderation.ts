/**
 * Areas that have moderators, matching public.moderation_areas (migration
 * 0020). Ids are stable: policies and the database functions refer to them.
 * The database is the source of truth; this copy only labels the UI.
 */
export const MODERATION_AREAS = [
  { id: "samskara", name: "Samskara", scope: "area", href: "/samskara/moderate", summary: "Review student photos and videos; create, edit, publish and remove Samskara events." },
  { id: "academic_coordinator", name: "Academic Helpdesk: department coordinators", scope: "department", href: "/support/helpdesk/academic", summary: "Edit the Academic Helpdesk page of their own department." },
  { id: "academic_helpdesk", name: "Academic Helpdesk: moderators", scope: "department", href: "/support/helpdesk/academic", summary: "Review, edit and remove the department pages of their assigned departments." },
  { id: "cbt", name: "CBT mock tests", scope: "area", href: "/support/helpdesk/academic/cbt/examiner", summary: "Examiners: papers, questions, answer keys and question reports." },
  { id: "resources", name: "Study resources", scope: "area", href: "/resources/moderate", summary: "Approve or reject uploaded notes, question papers and syllabi." },
  { id: "opportunities", name: "Opportunities", scope: "area", href: "/opportunities/moderate", summary: "Publish or remove scholarships, internships and jobs that students submit." },
  { id: "sahayi", name: "Sahayi", scope: "area", href: "/sahayi/coordinator", summary: "Coordinate scribe requests, review volunteers and confirm assignments." },
  { id: "aashraya", name: "Aashraya", scope: "area", href: "/aashraya/coordinator", summary: "Coordinate blood requests, donors and camp events." },
] as const;

export type ModerationAreaId = (typeof MODERATION_AREAS)[number]["id"];
export type ModerationArea = { id: string; name: string; scope: "area" | "department"; href: string; summary: string };

export const AREA_BY_ID: Record<string, ModerationArea> = Object.fromEntries(MODERATION_AREAS.map((a) => [a.id, a]));
export const areaName = (id: string) => AREA_BY_ID[id]?.name ?? id;

export type Assignment = { area_id: string; department_key: string | null };

/** Shape returned by public.my_moderation_access(). */
export type ModerationAccess = {
  user_id: string;
  is_super_admin: boolean;
  is_admin: boolean;
  roles: string[];
  assignments: Assignment[];
};

export const MODERATION_NOT_SET_UP = "Moderator areas are not switched on in the database yet. Run migration 0020_superadmin_moderator_areas.sql in Supabase to turn them on.";

/** Message for a refused write: row level security (42501) or an update that matched no row the user may change (PGRST116). */
export const isDenied = (error: { code?: string } | null | undefined) => !!error && (error.code === "42501" || error.code === "PGRST116");
