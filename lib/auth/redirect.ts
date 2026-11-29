/** Only allow same-origin relative paths as post-auth redirect targets. */
export function safeNextPath(next: string | null | undefined, fallback = "/dashboard") {
  if (!next) return fallback;
  return next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : fallback;
}

/** Absolute URL of the auth callback, used as the email link target for Supabase Auth. */
export function authCallbackUrl(next: string) {
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  return `${origin}/auth/callback?next=${encodeURIComponent(safeNextPath(next))}`;
}
