export const OPPORTUNITY_CATEGORIES = ["scholarship", "internship", "job", "fellowship"] as const;
export type OpportunityCategory = (typeof OPPORTUNITY_CATEGORIES)[number];

export type Opportunity = {
  id: string;
  title: string;
  category: OpportunityCategory;
  organisation: string;
  description: string | null;
  eligibility: string | null;
  deadline: string | null;
  location: string | null;
  amount: string | null;
  apply_url: string | null;
  tags: string[];
  verified: boolean;
};

export const CATEGORY_LABELS: Record<OpportunityCategory, string> = {
  scholarship: "Scholarship",
  internship: "Internship",
  job: "Job",
  fellowship: "Fellowship",
};

/** Accepts "Job", "job", "jobs" etc. and returns a valid category, or null. */
export function parseCategory(value: string | string[] | undefined | null): OpportunityCategory | null {
  const raw = (Array.isArray(value) ? value[0] : value)?.trim().toLowerCase().replace(/s$/, "");
  return OPPORTUNITY_CATEGORIES.find((c) => c === raw) ?? null;
}

const DAY = 24 * 60 * 60 * 1000;

export function deadlineStatus(deadline: string | null): { label: string; soon: boolean } {
  if (!deadline) return { label: "Rolling", soon: false };
  const ms = new Date(deadline).getTime() - Date.now();
  if (ms < 0) return { label: "Closed", soon: false };
  if (ms <= 7 * DAY) return { label: "Closing soon", soon: true };
  return { label: "Open", soon: false };
}

export function formatDeadline(deadline: string | null): string {
  if (!deadline) return "No fixed deadline";
  return new Date(deadline).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
}

/** Only allow http(s) links so a bad row can never render a javascript: URL. */
export function safeHttpUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}
