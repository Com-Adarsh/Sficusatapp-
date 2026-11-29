/**
 * Roll numbers are compared in a normalized form so "20 22-cs 104" and
 * "2022CS104" count as the same student. Keep in sync with
 * public.normalize_roll_number() in supabase/migrations/0011_profile_roll_numbers.sql.
 */
export function normalizeRollNumber(value: string) {
  return value.toUpperCase().replace(/[^A-Z0-9]/g, "");
}

export const ROLL_NUMBER_TAKEN_MESSAGE = "This roll number is already registered. Please sign in.";
