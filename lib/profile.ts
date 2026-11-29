import { CUSAT_DEPARTMENTS, CUSAT_PROGRAMMES } from "@/lib/cusat-catalog";

/**
 * The student's academic profile, stored in Supabase public.profiles (one row
 * per account, readable and writable only by its owner; see migration 0019).
 */
export type AcademicProfile = {
  userId: string;
  fullName: string;
  studentId: string | null;
  rollNumber: string | null;
  /** lib/cusat-catalog department id, e.g. "computer-science". */
  departmentId: string | null;
  /** lib/cusat-catalog programme id. */
  programmeId: string | null;
  /** Programme display name, derived from programmeId. */
  programme: string | null;
  semester: number | null;
  year: number | null;
  scheme: string | null;
  campus: string | null;
};

export const PROFILE_COLUMNS =
  "id, full_name, student_id, roll_number, department_id, programme_id, semester, year_of_study, scheme, campus";

export type ProfileRow = {
  id: string;
  full_name: string | null;
  student_id: string | null;
  roll_number: string | null;
  department_id: string | null;
  programme_id: string | null;
  semester: number | null;
  year_of_study: number | null;
  scheme: string | null;
  campus: string | null;
};

export const SCHEMES = [
  { value: "2019", label: "2019" },
  { value: "2024", label: "2024" },
  { value: "other", label: "Other" },
] as const;

export function rowToProfile(row: ProfileRow, fallbackName = ""): AcademicProfile {
  const programme = CUSAT_PROGRAMMES.find((p) => p.id === row.programme_id);
  return {
    userId: row.id,
    fullName: row.full_name?.trim() || fallbackName,
    studentId: row.student_id,
    rollNumber: row.roll_number,
    departmentId: row.department_id,
    programmeId: row.programme_id,
    programme: programme?.name ?? null,
    semester: row.semester,
    year: row.year_of_study,
    scheme: row.scheme,
    campus: row.campus,
  };
}

/** The fields a student must fill before reaching the dashboard. Mirrors ProfileGoal. */
export function isProfileComplete(row: Pick<ProfileRow, "department_id" | "programme_id" | "semester" | "scheme"> | null | undefined) {
  return Boolean(row?.department_id && row.programme_id && row.semester && row.scheme);
}

export type ProfileForm = {
  fullName: string;
  studentId: string;
  rollNumber: string;
  departmentId: string;
  programmeId: string;
  semester: string;
  year: string;
  scheme: string;
  campus: string;
};

export type ProfileField = keyof ProfileForm;
export type ProfileErrors = Partial<Record<ProfileField, string>>;

/** Order the fields appear in on the page, so the first error gets focus. */
export const FIELD_ORDER: ProfileField[] = [
  "fullName", "studentId", "rollNumber", "departmentId", "programmeId", "scheme", "semester", "year", "campus",
];

/**
 * Client-side checks. The database enforces the same limits (migration 0019),
 * so these only exist to give clear messages next to each field.
 */
export function validateProfile(form: ProfileForm): ProfileErrors {
  const errors: ProfileErrors = {};
  const name = form.fullName.trim();
  if (!name) errors.fullName = "Enter your full name.";
  else if (name.length > 120) errors.fullName = "Keep your name under 120 characters.";
  if (form.studentId.trim().length > 40) errors.studentId = "Student ID must be 40 characters or fewer.";
  if (form.rollNumber.trim().length > 40) errors.rollNumber = "Roll number must be 40 characters or fewer.";
  if (form.campus.trim().length > 80) errors.campus = "Campus must be 80 characters or fewer.";

  if (!form.departmentId) errors.departmentId = "Choose your department.";
  else if (!CUSAT_DEPARTMENTS.some((d) => d.id === form.departmentId)) errors.departmentId = "Choose a department from the list.";

  const programme = CUSAT_PROGRAMMES.find((p) => p.id === form.programmeId);
  if (!form.programmeId) errors.programmeId = form.departmentId ? "Choose your programme." : "Choose your department first, then your programme.";
  else if (!programme || programme.departmentId !== form.departmentId) errors.programmeId = "Choose a programme from your department.";

  if (!form.scheme) errors.scheme = "Choose your scheme.";
  else if (!SCHEMES.some((s) => s.value === form.scheme)) errors.scheme = "Choose a scheme from the list.";

  const maxSemester = Math.min(10, (programme?.durationYears ?? 5) * 2);
  const semester = Number(form.semester);
  if (!form.semester) errors.semester = "Choose your current semester.";
  else if (!Number.isInteger(semester) || semester < 1 || semester > maxSemester) errors.semester = `Choose a semester from 1 to ${maxSemester}.`;

  if (form.year) {
    const maxYear = Math.min(6, programme?.durationYears ?? 6);
    const year = Number(form.year);
    if (!Number.isInteger(year) || year < 1 || year > maxYear) errors.year = `Choose a year from 1 to ${maxYear}.`;
  }
  return errors;
}

/** Turns a Supabase/Postgres error into a message a student can act on. */
export function profileSaveErrorMessage(error: { code?: string; message?: string } | null | undefined) {
  const code = error?.code ?? "";
  const message = error?.message ?? "";
  if (code === "23505" || /roll_number/i.test(message)) return "That roll number is already registered to another account.";
  if (/roll number is already on file/i.test(message)) return "Your roll number is already on file. Ask an admin if it needs correcting.";
  if (code === "42501" || /row-level security|permission denied/i.test(message)) return "Your session could not be verified. Sign in again, then save.";
  if (code === "23514") return "One of the values is not allowed. Check the highlighted fields and try again.";
  if (code === "PGRST204" || code === "42703") return "The profile database is missing a column. An admin needs to apply the latest database update.";
  if (/fetch|network/i.test(message)) return "Could not reach the server. Check your connection and try again.";
  return "Your profile could not be saved. Please try again.";
}
