export type OpportunitySubmission = {
  category: string;
  title: string;
  organisation: string;
  description?: string;
  eligibility?: string;
  location?: string;
  amount?: string;
  deadline?: string;
  applyUrl: string;
  departmentId?: string;
  programmeId?: string;
  turnstileToken?: string;
};

/** Client helper: posts to /api/opportunities and returns an error message or null. */
export async function submitOpportunity(payload: OpportunitySubmission): Promise<{ error: string | null; unauthenticated: boolean }> {
  try {
    const res = await fetch("/api/opportunities", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (res.ok) return { error: null, unauthenticated: false };
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    return { error: data.error ?? "Submission failed.", unauthenticated: res.status === 401 };
  } catch {
    return { error: "Network error. Please try again.", unauthenticated: false };
  }
}
