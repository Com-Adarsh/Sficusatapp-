export type AttendanceStatus = "present" | "absent" | "leave";

export const ATTENDANCE_STATUSES: { value: AttendanceStatus; label: string }[] = [
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "leave", label: "Leave" },
];

/** CUSAT's usual minimum attendance for writing end-semester exams. */
export const ATTENDANCE_MINIMUM = 75;

export type AttendanceCourse = { id: string; code: string | null; title: string; term: string | null; department_key: string; semester: number | null };

/** One mark for one student in one class session. */
export type AttendanceEntry = {
  status: AttendanceStatus;
  heldOn: string; // yyyy-mm-dd
  period: string;
  topic: string | null;
  note: string | null;
  course: AttendanceCourse;
};

export type CourseSummary = {
  course: AttendanceCourse;
  attended: number;
  absent: number;
  leave: number;
  total: number;
  /** attended / total × 100, or null when no classes were held. */
  percentage: number | null;
};

/** attended ÷ total × 100, rounded to one decimal. Null (not NaN) when total is 0. */
export function attendancePercentage(attended: number, total: number): number | null {
  if (!Number.isFinite(total) || total <= 0) return null;
  return Math.round((attended / total) * 1000) / 10;
}

export const formatPercentage = (p: number | null) => (p === null ? "No classes yet" : `${p.toFixed(p % 1 === 0 ? 0 : 1)}%`);

/**
 * Totals per course. Every marked class counts toward the total; only
 * "present" counts as attended, so absences and leave both lower the
 * percentage. Courses with no marks in the range still appear with 0 / 0.
 */
export function summarise(entries: AttendanceEntry[], courses: AttendanceCourse[] = []): { courses: CourseSummary[]; overall: CourseSummary["percentage"]; attended: number; total: number } {
  const byCourse = new Map<string, CourseSummary>();
  for (const course of courses) byCourse.set(course.id, { course, attended: 0, absent: 0, leave: 0, total: 0, percentage: null });
  for (const e of entries) {
    const row = byCourse.get(e.course.id) ?? { course: e.course, attended: 0, absent: 0, leave: 0, total: 0, percentage: null };
    row.total += 1;
    if (e.status === "present") row.attended += 1;
    else if (e.status === "absent") row.absent += 1;
    else row.leave += 1;
    byCourse.set(e.course.id, row);
  }
  const rows = [...byCourse.values()].map((r) => ({ ...r, percentage: attendancePercentage(r.attended, r.total) }));
  rows.sort((a, b) => (a.course.code ?? a.course.title).localeCompare(b.course.code ?? b.course.title));
  const attended = rows.reduce((n, r) => n + r.attended, 0);
  const total = rows.reduce((n, r) => n + r.total, 0);
  return { courses: rows, overall: attendancePercentage(attended, total), attended, total };
}

/** Keeps entries inside an inclusive yyyy-mm-dd range and, optionally, one term. */
export function filterEntries(entries: AttendanceEntry[], { from, to, term }: { from?: string; to?: string; term?: string }) {
  return entries.filter((e) => (!from || e.heldOn >= from) && (!to || e.heldOn <= to) && (!term || (e.course.term ?? "") === term));
}

export const courseLabel = (c: Pick<AttendanceCourse, "code" | "title">) => (c.code ? `${c.code} · ${c.title}` : c.title);

export const formatDay = (isoDate: string) =>
  new Date(`${isoDate}T00:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** Today's date in India as yyyy-mm-dd. */
export const todayInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
