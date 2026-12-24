import { NextResponse, type NextRequest } from "next/server";
import { createServerSupabase } from "@/lib/supabase/server";

/**
 * Supabase Auth callback: exchanges the ?code= from a recovery (or other
 * email) link for a session, then forwards to `next` (default /reset-password).
 */
export async function GET(request: NextRequest) {
  const { searchParams, origin } = request.nextUrl;
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/reset-password";
  // Only allow same-site relative redirects.
  const safeNext = next.startsWith("/") && !next.startsWith("//") ? next : "/reset-password";

  if (!code) {
    return NextResponse.redirect(new URL("/login?error=reset-link", origin));
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.exchangeCodeForSession(code);
  if (error) {
    return NextResponse.redirect(new URL("/login?error=reset-link", origin));
  }

  return NextResponse.redirect(new URL(safeNext, origin));
}
