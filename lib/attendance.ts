export type AttendanceStatus = "present" | "absent" | "leave";

export const ATTENDANCE_STATUSES: { value: AttendanceStatus; label: string }[] = [
  { value: "present", label: "Present" },
  { value: "absent", label: "Absent" },
  { value: "leave", label: "Leave" },
];

/** CUSAT's usual minimum attendance for writing end-semester exams. */
export const ATTENDANCE_MINIMUM = 75;

/** A course the student added to their own tracker (public.student_courses). */
export type AttendanceCourse = {
  id: string; code: string | null; title: string; term: string | null; semester: number | null;
  /** Classes attended / held before the student started logging here. */
  prior_attended: number; prior_total: number;
};

/** One class the student logged (public.student_attendance). */
export type AttendanceEntry = { id: string; course_id: string; held_on: string; period_label: string; status: AttendanceStatus; note: string | null };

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
 * Totals per course. Every logged class counts toward the total; only
 * "present" counts as attended, so absences and leave both lower the
 * percentage. Earlier totals entered on the course are added unless a date
 * range is selected (they have no dates).
 */
export function summarise(entries: AttendanceEntry[], courses: AttendanceCourse[], { includePrior = true } = {}) {
  const rows: CourseSummary[] = courses.map((course) => {
    const mine = entries.filter((e) => e.course_id === course.id);
    const present = mine.filter((e) => e.status === "present").length;
    const absent = mine.filter((e) => e.status === "absent").length;
    const leave = mine.filter((e) => e.status === "leave").length;
    const attended = present + (includePrior ? course.prior_attended : 0);
    const total = mine.length + (includePrior ? course.prior_total : 0);
    return { course, attended, absent, leave, total, percentage: attendancePercentage(attended, total) };
  });
  const attended = rows.reduce((n, r) => n + r.attended, 0);
  const total = rows.reduce((n, r) => n + r.total, 0);
  return { courses: rows, overall: attendancePercentage(attended, total), attended, total };
}

/** Keeps entries inside an inclusive yyyy-mm-dd range. */
export const filterByDate = (entries: AttendanceEntry[], from?: string, to?: string) =>
  entries.filter((e) => (!from || e.held_on >= from) && (!to || e.held_on <= to));

/**
 * Classes a student can miss and stay at or above `minimum`%, or (when
 * negative) the number of classes in a row they must attend to get back to it.
 */
export function classesToSpare(attended: number, total: number, minimum = ATTENDANCE_MINIMUM) {
  if (total <= 0) return 0;
  const ratio = minimum / 100;
  if (attended / total >= ratio) return Math.floor(attended / ratio - total);
  return -Math.ceil((ratio * total - attended) / (1 - ratio));
}

export const courseLabel = (c: Pick<AttendanceCourse, "code" | "title">) => (c.code ? `${c.code} · ${c.title}` : c.title);

export const formatDay = (isoDate: string) =>
  new Date(`${isoDate}T00:00:00+05:30`).toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** Today's date in India as yyyy-mm-dd. */
export const todayInIndia = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
