import { createClient } from "@/lib/supabase/server";
import { RESOURCE_TYPES, type PublishedResource, type ResourceType } from "@/lib/resources";

// The production table has drifted from migration 0004 (for example it has
// "category" and "course_code" instead of "resource_type" and a courses join),
// so read every column and map whichever names exist.
type Row = Record<string, unknown> & { id: string; title: string; created_at: string };

const str = (row: Row, ...keys: string[]) => {
  for (const k of keys) { const v = row[k]; if (typeof v === "string" && v.trim()) return v; }
  return null;
};
const num = (row: Row, ...keys: string[]) => {
  for (const k of keys) { const v = Number(row[k]); if (row[k] != null && Number.isFinite(v)) return v; }
  return null;
};

function toType(value: string | null): ResourceType {
  const v = (value ?? "").toLowerCase().replace(/[\s-]+/g, "_");
  if ((RESOURCE_TYPES as readonly string[]).includes(v)) return v as ResourceType;
  if (v.startsWith("question") || v === "pyq" || v === "pyqs") return "question_paper";
  if (v.startsWith("syllab")) return "syllabus";
  if (v.includes("update")) return "academic_update";
  return "notes";
}

function toResource(row: Row): PublishedResource {
  return {
    id: row.id,
    title: row.title,
    description: str(row, "description"),
    resourceType: toType(str(row, "resource_type", "category", "type")),
    semester: num(row, "semester"),
    schemeYear: str(row, "scheme_year", "academic_year", "scheme"),
    externalUrl: str(row, "external_url", "file_url", "url", "link"),
    createdAt: str(row, "published_at", "created_at") ?? row.created_at,
    department: str(row, "department_name", "department"),
    programme: str(row, "programme_name", "programme"),
    courseCode: str(row, "course_code"),
    courseTitle: str(row, "subject", "course_title"),
  };
}

/**
 * Reads published resources from Supabase. Row level security already limits
 * anonymous reads to published rows; the status filter keeps signed-in
 * uploaders from seeing their own pending submissions in the public catalogue.
 */
export async function listPublishedResources(options: { limit?: number } = {}): Promise<{ rows: PublishedResource[]; error: string | null }> {
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("resources")
      .select("*")
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(options.limit ?? 500);
    if (error) return { rows: [], error: error.message };
    const raw = (data ?? []) as unknown as Row[];
    const rows = raw.map(toResource);
    // Uploaded files live in the private "resources" bucket; give each
    // published file a short-lived download link.
    const paths = raw.map((r, i) => (!rows[i].externalUrl && typeof r.file_path === "string" && r.file_path ? r.file_path : null));
    const wanted = paths.filter((p): p is string => !!p);
    if (wanted.length) {
      const { data: signed } = await supabase.storage.from("resources").createSignedUrls(wanted, 60 * 60);
      const byPath = new Map((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));
      paths.forEach((p, i) => { if (p && byPath.has(p)) rows[i].externalUrl = byPath.get(p)!; });
    }
    return { rows, error: null };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : "Could not load resources." };
  }
}
