import { createClient } from "@/lib/supabase/server";

/** Event categories that belong to Aashraya donation camps rather than Samskara. */
export const CAMP_CATEGORIES = ["blood_donation", "aashraya"];

export type EventRow = { id: string; title: string; description: string | null; starts_at: string; ends_at: string | null; venue: string | null; category: string | null; status: string; registration_url: string | null };

export async function listPublishedEvents(kind: "samskara" | "camps") {
  const supabase = await createClient();
  let query = supabase
    .from("events")
    .select("id,title,description,starts_at,ends_at,venue,category,status,registration_url")
    .eq("status", "published")
    .order("starts_at", { ascending: true })
    .limit(100);
  query = kind === "camps"
    ? query.in("category", CAMP_CATEGORIES)
    : query.or(`category.is.null,category.not.in.(${CAMP_CATEGORIES.join(",")})`);
  const { data, error } = await query;
  return { rows: (data ?? []) as EventRow[], error };
}

export type CompetitionRow = { id: string; title: string; rules: string | null; registration_deadline: string | null; mode: string | null; status: string };

export async function listPublishedCompetitions() {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("competitions")
    .select("id,title,rules,registration_deadline,mode,status")
    .eq("status", "published")
    .order("registration_deadline", { ascending: true, nullsFirst: false })
    .limit(100);
  return { rows: (data ?? []) as CompetitionRow[], error };
}

export const isOpen = (c: CompetitionRow) => !c.registration_deadline || new Date(c.registration_deadline) >= new Date();
