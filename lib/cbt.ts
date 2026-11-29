// Shared types and helpers for the CUSAT CAT mock-test (CBT) module.

export type Subject = "physics" | "chemistry" | "maths";
export const SUBJECTS: Subject[] = ["physics", "chemistry", "maths"];
export const SUBJECT_LABEL: Record<Subject, string> = { physics: "Physics", chemistry: "Chemistry", maths: "Mathematics" };
export const SUBJECT_SHORT: Record<Subject, string> = { physics: "PHY", chemistry: "CHE", maths: "MAT" };
export const OPTION_KEYS = ["A", "B", "C", "D", "E"] as const;
export type OptionKey = (typeof OPTION_KEYS)[number];

export const CBT_BASE = "/support/helpdesk/academic/cbt";

export type PaperOverview = {
  id: string; slug: string; exam: string; title: string; kind: "pyq" | "model";
  year: number | null; session: number | null; description: string | null; source_note: string | null;
  duration_minutes: number; marks_correct: number; marks_wrong: number;
  question_count: number; physics_count: number; chemistry_count: number; maths_count: number;
};

export type CbtQuestion = {
  id: string; subject: Subject; position: number; question_text: string;
  options: string[]; image_url: string | null; topic: string | null;
};

export type PaperWithQuestions = { paper: PaperOverview; questions: CbtQuestion[] };

export type SubjectScore = { correct: number; wrong: number; skipped: number; total: number; score: number };
export type ReviewItem = { question_id: string; chosen: OptionKey | null; correct_option: OptionKey; result: "correct" | "wrong" | "skipped"; solution: string | null };
export type ScoreResult = {
  attempt_id: string | null; saved: boolean; score: number; max_score: number;
  correct: number; wrong: number; skipped: number; time_taken_seconds: number;
  subjects: Partial<Record<Subject, SubjectScore>>; review: ReviewItem[];
};

export const paperLabel = (p: Pick<PaperOverview, "kind" | "year" | "session">) =>
  p.kind === "pyq" ? `${p.year ?? ""}${p.session ? ` · Session ${p.session}` : ""}`.trim() || "Previous year" : "Model paper";

export function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const mm = String(m).padStart(2, "0"), ss = String(sec).padStart(2, "0");
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}

export function formatDuration(totalSeconds: number) {
  const m = Math.round(totalSeconds / 60);
  if (m < 60) return `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

export const accuracy = (correct: number, wrong: number) => (correct + wrong === 0 ? 0 : Math.round((correct / (correct + wrong)) * 100));

/** Fisher–Yates shuffle that does not mutate the input. */
export function shuffled<T>(items: T[]) {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// ---- Browser storage (best effort; every call tolerates a blocked store) ----

export type SavedExam = {
  paperId: string; answers: Record<string, OptionKey>; marked: string[]; visited: string[];
  current: number; remaining: number; savedAt: number;
};

export type LocalHistoryEntry = {
  id: string; paperId: string; slug: string; title: string; mode: "exam" | "practice";
  score: number; max_score: number; correct: number; wrong: number; skipped: number;
  time_taken_seconds: number; submitted_at: string;
};

const examKey = (paperId: string) => `sfi-cbt-exam:${paperId}`;
const HISTORY_KEY = "sfi-cbt-history";

function read<T>(key: string): T | null {
  try { const raw = window.localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : null; } catch { return null; }
}
function write(key: string, value: unknown) {
  try { window.localStorage.setItem(key, JSON.stringify(value)); } catch { /* storage unavailable */ }
}
function remove(key: string) {
  try { window.localStorage.removeItem(key); } catch { /* storage unavailable */ }
}

export const loadSavedExam = (paperId: string) => read<SavedExam>(examKey(paperId));
export const saveExam = (state: SavedExam) => write(examKey(state.paperId), state);
export const clearSavedExam = (paperId: string) => remove(examKey(paperId));

export function listSavedExams(): SavedExam[] {
  const out: SavedExam[] = [];
  try {
    for (let i = 0; i < window.localStorage.length; i++) {
      const key = window.localStorage.key(i);
      if (key?.startsWith("sfi-cbt-exam:")) { const v = read<SavedExam>(key); if (v) out.push(v); }
    }
  } catch { /* storage unavailable */ }
  return out;
}

export const loadLocalHistory = () => read<LocalHistoryEntry[]>(HISTORY_KEY) ?? [];
export function addLocalHistory(entry: LocalHistoryEntry) {
  write(HISTORY_KEY, [entry, ...loadLocalHistory()].slice(0, 50));
}
export const clearLocalHistory = () => remove(HISTORY_KEY);
