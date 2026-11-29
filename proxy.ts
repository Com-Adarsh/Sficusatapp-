import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";
import { studentLanding } from "@/lib/auth/student-landing";

export async function proxy(request: NextRequest) {
  const { response, supabase, userId } = await updateSession(request);

  // Students land on their dashboard (after finishing profile setup) instead of
  // the home page. Only full page loads of "/" and "/dashboard" are checked.
  const { pathname } = request.nextUrl;
  if (userId && request.method === "GET" && (pathname === "/" || pathname === "/dashboard") && !request.headers.has("next-router-prefetch")) {
    const target = await studentLanding(supabase, userId, pathname);
    if (target) {
      const redirect = NextResponse.redirect(new URL(target, request.url));
      // Keep any refreshed session cookies.
      response().cookies.getAll().forEach((cookie) => redirect.cookies.set(cookie));
      redirect.headers.set("Cache-Control", "private, no-store");
      return redirect;
    }
  }
  return response();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"],
};
