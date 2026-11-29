export const RESOURCE_TYPES = ["notes", "question_paper", "syllabus", "academic_update"] as const;
export type ResourceType = (typeof RESOURCE_TYPES)[number];

export const RESOURCE_TYPE_LABELS: Record<ResourceType, string> = {
  notes: "Notes",
  question_paper: "Question Paper",
  syllabus: "Syllabus",
  academic_update: "Academic Update",
};

/** Landing-page links use plural, hyphenated slugs (?type=question-papers). */
const SLUG_TO_TYPE: Record<string, ResourceType> = {
  notes: "notes",
  "question-papers": "question_paper",
  question_paper: "question_paper",
  syllabus: "syllabus",
  "academic-updates": "academic_update",
  academic_update: "academic_update",
};

export function parseResourceType(value: unknown): ResourceType | null {
  return typeof value === "string" ? SLUG_TO_TYPE[value] ?? null : null;
}

export type PublishedResource = {
  id: string;
  title: string;
  description: string | null;
  resourceType: ResourceType;
  semester: number | null;
  schemeYear: string | null;
  externalUrl: string | null;
  createdAt: string;
  department: string | null;
  programme: string | null;
  courseCode: string | null;
  courseTitle: string | null;
};

export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}
