import { createClient } from "@/lib/supabase/server";
import { isSchemaMissing } from "@/lib/supabase/errors";
import type { CbtQuestion, PaperOverview, PaperWithQuestions } from "@/lib/cbt";

const PAPER_COLUMNS =
  "id,slug,exam,title,kind,year,session,description,source_note,duration_minutes,marks_correct,marks_wrong,question_count,physics_count,chemistry_count,maths_count";

const toPaper = (row: Record<string, unknown>): PaperOverview => ({
  ...(row as unknown as PaperOverview),
  marks_correct: Number(row.marks_correct),
  marks_wrong: Number(row.marks_wrong),
});

/** Published papers, newest previous-year papers first, then model papers. */
export async function listPapers(): Promise<{ papers: PaperOverview[]; error: string | null; notSetUp: boolean }> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("cbt_paper_overview")
      .select(PAPER_COLUMNS)
      .order("kind", { ascending: false })
      .order("year", { ascending: false, nullsFirst: false })
      .order("session", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) return { papers: [], error: error.message, notSetUp: isSchemaMissing(error) };
    return { papers: (data ?? []).map((r) => toPaper(r as Record<string, unknown>)), error: null, notSetUp: false };
  } catch (e) {
    return { papers: [], error: e instanceof Error ? e.message : "Could not load papers.", notSetUp: false };
  }
}

/** One published paper with its questions (never the answer key). */
export async function getPaper(slug: string): Promise<PaperWithQuestions | null> {
  try {
    const supabase = await createClient();
    const { data: paper } = await supabase.from("cbt_paper_overview").select(PAPER_COLUMNS).eq("slug", slug).maybeSingle();
    if (!paper) return null;
    const { data: questions, error } = await supabase
      .from("cbt_questions")
      .select("id,subject,position,question_text,options,image_url,topic")
      .eq("paper_id", (paper as { id: string }).id)
      .order("position", { ascending: true });
    if (error) return null;
    return { paper: toPaper(paper as Record<string, unknown>), questions: (questions ?? []) as CbtQuestion[] };
  } catch {
    return null;
  }
}
