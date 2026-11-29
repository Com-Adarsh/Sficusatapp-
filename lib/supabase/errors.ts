type PgError = { code?: string; message?: string } | null | undefined;

/** Turns a PostgREST/Postgres error into a message a student can act on. */
export function friendlyError(error: PgError, fallback = "Something went wrong. Please try again.") {
  if (!error) return fallback;
  switch (error.code) {
    case "PGRST205": // table not in schema cache
    case "42P01": // undefined table
    case "42703": // undefined column
      return "This service is not set up on the server yet. Your details were not saved. Please try again later or contact the SFI CUSAT unit.";
    case "42501": // RLS / privilege
      return "You don't have permission to do that. Make sure you are signed in with the right account.";
    case "23505":
      return "You have already submitted this.";
    case "23514":
    case "22P02":
    case "22007":
      return "Some details are in the wrong format. Please check the form and try again.";
    default:
      return error.message || fallback;
  }
}

/** True when the error means the table or column is missing in this database. */
export const isSchemaMissing = (error: PgError) => !!error && ["PGRST205", "42P01", "42703"].includes(error.code ?? "");
