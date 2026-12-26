import { NextResponse, type NextRequest } from "next/server";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  const response = await updateSession(request);
  const { pathname } = request.nextUrl;

  // We cannot read the session cheaply here (updateSession already
  // refreshed it); the pages themselves redirect when not logged in.
  // This middleware only keeps the session fresh.
  if (pathname === "/") {
    return NextResponse.redirect(new URL("/home", request.url));
  }

  // Narrow guard: /admin/* is Super Admin only (Roles & Access, Employees).
  // Logged-out users are left alone — the page itself (via AppShell)
  // redirects them to /login. A logged-in user whose profile role is not
  // 'super_admin' is sent to the access-denied page. If the profile cannot
  // be read, the page-level requirePermission check still enforces access.
  if (pathname.startsWith("/admin")) {
    const supabase = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
            cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
            cookiesToSet.forEach(({ name, value, options }) =>
              response.cookies.set(name, value, options)
            );
          },
        },
      }
    );
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      const { data: profile } = await supabase
        .from("profiles")
        .select("role")
        .eq("id", user.id)
        .single();
      if (profile && (profile as { role?: string }).role !== "super_admin") {
        return NextResponse.redirect(new URL("/access-denied", request.url));
      }
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
