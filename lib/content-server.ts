import { createClient } from "@/lib/supabase/server";
import { isSchemaMissing } from "@/lib/supabase/errors";
import { signedUrls } from "@/lib/samskara-media";

/** Event categories that belong to Aashraya donation camps rather than Samskara. */
export const CAMP_CATEGORIES = ["blood_donation", "aashraya"];

export type EventRow = { id: string; title: string; description: string | null; starts_at: string; ends_at: string | null; venue: string | null; category: string | null; status: string; registration_url: string | null; image_path?: string | null; image_alt?: string | null; image_url?: string | null };

const EVENT_COLUMNS = "id,title,description,starts_at,ends_at,venue,category,status,registration_url";

export async function listPublishedEvents(kind: "samskara" | "camps") {
  const supabase = await createClient();
  const run = (columns: string) => {
    let query = supabase
      .from("events")
      .select(columns)
      .eq("status", "published")
      .order("starts_at", { ascending: true })
      .limit(100);
    query = kind === "camps"
      ? query.in("category", CAMP_CATEGORIES)
      : query.or(`category.is.null,category.not.in.(${CAMP_CATEGORIES.join(",")})`);
    return query;
  };
  // image_path/image_alt come from migration 0017; fall back if it has not run yet.
  let { data, error } = await run(`${EVENT_COLUMNS},image_path,image_alt`);
  if (error && isSchemaMissing(error)) ({ data, error } = await run(EVENT_COLUMNS));
  const rows = (data ?? []) as unknown as EventRow[];
  const urls = await signedUrls(supabase, rows.map((r) => r.image_path ?? "").filter(Boolean));
  return { rows: rows.map((r) => ({ ...r, image_url: r.image_path ? urls[r.image_path] ?? null : null })), error };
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
