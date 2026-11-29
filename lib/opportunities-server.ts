import { createClient } from "@/lib/supabase/server";
import type { Opportunity, OpportunityCategory } from "@/lib/opportunities";

const COLUMNS = "id,title,category,organisation,description,eligibility,deadline,location,amount,apply_url,tags,verified";

/**
 * Reads published, not-yet-expired opportunities. Row level security already
 * limits anonymous reads to published rows with a future (or no) deadline; the
 * filters here keep the intent explicit for signed-in users who may also see
 * their own drafts.
 */
export async function listPublishedOpportunities(options: { category?: OpportunityCategory | null; limit?: number } = {}): Promise<{ rows: Opportunity[]; error: string | null }> {
  try {
    const supabase = await createClient();
    let query = supabase
      .from("opportunities")
      .select(COLUMNS)
      .eq("status", "published")
      .or(`deadline.is.null,deadline.gte.${new Date().toISOString()}`)
      .order("deadline", { ascending: true, nullsFirst: false })
      .limit(options.limit ?? 200);
    if (options.category) query = query.eq("category", options.category);
    const { data, error } = await query;
    if (error) return { rows: [], error: error.message };
    return { rows: (data ?? []) as Opportunity[], error: null };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : "Could not load opportunities." };
  }
}
