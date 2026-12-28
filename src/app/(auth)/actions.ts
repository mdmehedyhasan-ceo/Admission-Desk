"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { isValidMobile, isValidPassword, normaliseMobile } from "@/lib/format";
import { getSessionUser } from "@/lib/auth";
import { logActivity, PANELS } from "@/lib/activity-log";

export interface ActionResult {
  ok: boolean;
  error?: string;
  recoveryCode?: string;
  message?: string;
  /** Machine-readable error kind (e.g. "no-session" for the reset fallback). */
  code?: string;
}

/** Login with email or mobile + password. No OTP. */
export async function login(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const identifierRaw = String(formData.get("identifier") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  if (!identifierRaw || !password) {
    return { ok: false, error: "Enter your email/mobile and password." };
  }

  const supabase = await createServerSupabase();
  const identifier = identifierRaw.toLowerCase();

  // 15-minute lock after repeated wrong passwords.
  const { data: lockedUntil } = await supabase.rpc("check_login_lock", {
    p_identifier: identifier,
  });
  if (lockedUntil) {
    return {
      ok: false,
      error: "Too many wrong password attempts — this account is locked for 15 minutes. Please try again later.",
    };
  }

  // Mobile login: resolve the email first.
  let email = identifier;
  if (/^01[3-9]/.test(normaliseMobile(identifierRaw)) || /^\+?8801/.test(identifierRaw)) {
    const mobile = normaliseMobile(identifierRaw);
    const { data: resolved } = await supabase.rpc("email_for_mobile", {
      p_mobile: mobile,
    });
    if (!resolved) {
      await supabase.rpc("record_failed_login", { p_identifier: identifier });
      return { ok: false, error: "No account exists for this mobile number." };
    }
    email = resolved as string;
  }

  const { data: signInData, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error) {
    await supabase.rpc("record_failed_login", { p_identifier: identifier });
    return { ok: false, error: "Email/mobile or password is incorrect." };
  }

  await supabase.rpc("reset_login_attempts", { p_identifier: identifier });

  // Profile check — do NOT rely on getUser() or cookie/session propagation
  // right after sign-in: the cookie-bound client may not yet carry the fresh
  // session, so its PostgREST reads run without a JWT and RLS hides the row
  // ("Profile not found" even though the row exists). Use the user id +
  // access token returned by signInWithPassword directly, and query through
  // a client that carries that token explicitly. The hand-created Super Admin
  // profile's email column cannot be relied on for the lookup, so fall back
  // to the email only if the id lookup finds nothing.
  const userId = signInData.user?.id;
  const accessToken = signInData.session?.access_token;
  let profile: { approved: boolean; full_name?: string | null } | null = null;
  // Token-carrying client for the login log below: the cookie-bound
  // client may not yet carry the fresh session right after sign-in
  // (see the profile-check comment above), so the log goes through the
  // client that holds the access token explicitly.
  // (Type-only fix 2026-12-28: bare `SupabaseClient` defaults to different
  // generics than this supabase-js version's createClient() returns, so the
  // assignment failed type-check. No runtime change.)
  let authedClient: SupabaseClient<any, "public", "public", any, any> | null = null;
  if (userId && accessToken) {
    const authed = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      }
    );
    authedClient = authed;

    const lookupProfile = async (): Promise<{ approved: boolean; full_name?: string | null } | null> => {
      const { data } = await authed
        .from("profiles")
        .select("approved, full_name")
        .eq("id", userId)
        .single();
      if (data) return data;
      const { data: byEmail } = await authed
        .from("profiles")
        .select("approved, full_name")
        .eq("email", email)
        .single();
      return byEmail;
    };

    profile = await lookupProfile();
    if (!profile) {
      // Backfill the profile from auth.users (SECURITY DEFINER, bypasses
      // RLS) — e.g. when registration created the auth user but not the row
      // — then look again.
      await authed.rpc("ensure_profile");
      profile = await lookupProfile();
    }
  }
  if (!profile) {
    await supabase.auth.signOut();
    return { ok: false, error: "Profile not found — please contact the Coordinator." };
  }
  if (!profile.approved) {
    await supabase.auth.signOut();
    return {
      ok: false,
      error: "Your registration has not been approved yet. You will be able to log in once a Super Admin or Coordinator approves it.",
    };
  }

  // Successful sign-in only — failed logins are NOT logged here (the
  // RLS policy cannot accept writes from an unauthenticated caller,
  // and the service-role path for that is deferred).
  await logActivity(authedClient ?? supabase, null, {
    panel: PANELS.auth,
    action: "login",
    detail: "Logged in.",
    userId: userId ?? null,
    username: profile.full_name ?? email,
  });

  return { ok: true };
}

/** Registration. Honeypot-filled submissions are silently cancelled. */
export async function register(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  // Hidden honeypot field — a bot fills it, a human never sees it.
  if (String(formData.get("website") ?? "").trim() !== "") {
    return { ok: false, error: "Registration did not complete. Please try again." };
  }

  const fullName = String(formData.get("full_name") ?? "").trim();
  const mobile = normaliseMobile(String(formData.get("mobile") ?? ""));
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!fullName) return { ok: false, error: "Enter your full name." };
  if (!isValidMobile(mobile)) return { ok: false, error: "Enter a valid mobile number (01XXXXXXXXX)." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "Enter a valid email address." };
  if (!isValidPassword(password)) {
    return { ok: false, error: "Password must be at least 8 characters and contain both letters and numbers." };
  }

  const supabase = await createServerSupabase();
  const { data: signUp, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, mobile } },
  });
  if (signUpError) {
    if (signUpError.message.includes("already registered")) {
      return { ok: false, error: "An account already exists with this email — please log in." };
    }
    return { ok: false, error: "Registration failed: " + signUpError.message };
  }

  // If email confirmation is ON in Supabase, there is no session yet.
  let authed = !!signUp.session;
  if (!authed) {
    const { data: signIn } = await supabase.auth.signInWithPassword({ email, password });
    authed = !!signIn.session;
  }
  if (!authed) {
    return {
      ok: false,
      error:
        "The profile was not created because email confirmation is enabled in Supabase. Turn off 'Confirm email' in Supabase Auth settings (step 1 of the README), then register again.",
    };
  }

  const { data, error } = await supabase.rpc("register_profile", {
    p_full_name: fullName,
    p_mobile: mobile,
    p_email: email,
  });
  if (error) {
    return { ok: false, error: "Profile could not be created: " + error.message };
  }

  const result = data as { role: string; approved: boolean; recovery_code: string | null };
  if (result.role === "super_admin" && result.recovery_code) {
    return {
      ok: true,
      recoveryCode: result.recovery_code,
      message:
        "You are the first person to register — you have become the Super Admin. Save the recovery code below somewhere safe; it will not be shown again.",
    };
  }
  return {
    ok: true,
    message:
      "Registration submitted. You will be able to log in once a Super Admin or Coordinator approves it.",
  };
}

export async function logout() {
  const supabase = await createServerSupabase();
  // Log BEFORE sign-out: afterwards the caller is unauthenticated and
  // the insert would be rejected by RLS.
  const session = await getSessionUser();
  if (session) {
    await logActivity(supabase, session, {
      panel: PANELS.auth,
      action: "logout",
      detail: "Logged out.",
    });
  }
  await supabase.auth.signOut();
  redirect("/login");
}

/** Forgot password: email a reset link (Supabase Auth, no OTP). */
export async function requestPasswordReset(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }

  // The recovery email must land on /auth/callback so the ?code= can be
  // exchanged for a session, which then forwards to /reset-password.
  // Derive the origin from the request; fall back to the production URL.
  const origin =
    (await headers()).get("origin") ?? "https://admission-desk-mehedy3.vercel.app";
  const redirectTo = `${origin}/auth/callback?next=/reset-password`;

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo });
  if (error) {
    return { ok: false, error: "Email could not be sent: " + error.message };
  }

  // Same message whether or not the email has an account — never reveal it.
  return {
    ok: true,
    message: "Email sent — please check your inbox. The link is valid for 1 hour. Also check your spam folder.",
  };
}

/** Set a new password from a recovery session (after /auth/callback). */
export async function resetPassword(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm_password") ?? "");
  if (!isValidPassword(password)) {
    return {
      ok: false,
      error: "Password must be at least 8 characters and contain both letters and numbers.",
    };
  }
  if (password !== confirm) {
    return { ok: false, error: "The two passwords do not match — please re-enter them." };
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    // The recovery link may use the #access_token style, whose session the
    // server cannot see — the form then retries via the browser client.
    if (error.message.includes("session") || error.message.includes("Auth session")) {
      return { ok: false, code: "no-session", error: "Session not found — please open the link again." };
    }
    return { ok: false, error: "Password was not changed: " + error.message };
  }

  await supabase.auth.signOut();
  return {
    ok: true,
    message: "Password changed — please log in with your new password.",
  };
}
