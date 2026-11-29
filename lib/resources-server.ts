import { createClient } from "@/lib/supabase/server";
import type { PublishedResource, ResourceType } from "@/lib/resources";

const BASE_COLUMNS = "id,title,description,resource_type,semester,scheme_year,external_url,created_at";
const WITH_NAMES = `${BASE_COLUMNS},departments(name),programmes(name),courses(code,title)`;

type Named = { name: string | null } | { name: string | null }[] | null | undefined;
type Course = { code: string | null; title: string | null } | { code: string | null; title: string | null }[] | null | undefined;
type Row = {
  id: string; title: string; description: string | null; resource_type: ResourceType;
  semester: number | null; scheme_year: string | null; external_url: string | null; created_at: string;
  departments?: Named; programmes?: Named; courses?: Course;
};

const one = <T,>(value: T | T[] | null | undefined): T | null => (Array.isArray(value) ? value[0] ?? null : value ?? null);

function toResource(row: Row): PublishedResource {
  const course = one(row.courses);
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    resourceType: row.resource_type,
    semester: row.semester,
    schemeYear: row.scheme_year,
    externalUrl: row.external_url,
    createdAt: row.created_at,
    department: one(row.departments)?.name ?? null,
    programme: one(row.programmes)?.name ?? null,
    courseCode: course?.code ?? null,
    courseTitle: course?.title ?? null,
  };
}

/**
 * Reads published resources from Supabase. Row level security already limits
 * anonymous reads to published rows; the status filter keeps signed-in
 * uploaders from seeing their own pending submissions in the public catalogue.
 * If the catalogue tables (departments, programmes, courses) cannot be joined,
 * the list still loads without their names.
 */
export async function listPublishedResources(options: { limit?: number } = {}): Promise<{ rows: PublishedResource[]; error: string | null }> {
  try {
    const supabase = await createClient();
    const run = (columns: string) => supabase
      .from("resources")
      .select(columns)
      .eq("status", "published")
      .order("created_at", { ascending: false })
      .limit(options.limit ?? 500);

    let { data, error } = await run(WITH_NAMES);
    if (error) ({ data, error } = await run(BASE_COLUMNS));
    if (error) return { rows: [], error: error.message };
    return { rows: ((data ?? []) as unknown as Row[]).map(toResource), error: null };
  } catch (e) {
    return { rows: [], error: e instanceof Error ? e.message : "Could not load resources." };
  }
}
