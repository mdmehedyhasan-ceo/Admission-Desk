"use server";

import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase/server";
import { isValidMobile, isValidPassword, normaliseMobile } from "@/lib/format";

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
    return { ok: false, error: "ইমেইল/মোবাইল ও পাসওয়ার্ড দিন।" };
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
      error: "বারবার ভুল পাসওয়ার্ড দেওয়ায় অ্যাকাউন্ট ১৫ মিনিটের জন্য লক আছে। একটু পরে চেষ্টা করুন।",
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
      return { ok: false, error: "এই মোবাইল নম্বরে কোনো অ্যাকাউন্ট নেই।" };
    }
    email = resolved as string;
  }

  const { data: signInData, error } = await supabase.auth.signInWithPassword({
    email,
    password,
  });
  if (error) {
    await supabase.rpc("record_failed_login", { p_identifier: identifier });
    return { ok: false, error: "ইমেইল/মোবাইল বা পাসওয়ার্ড ভুল।" };
  }

  await supabase.rpc("reset_login_attempts", { p_identifier: identifier });

  // Profile check — do NOT rely on getUser() or cookie/session propagation
  // right after sign-in: the cookie-bound client may not yet carry the fresh
  // session, so its PostgREST reads run without a JWT and RLS hides the row
  // ("প্রোফাইল পাওয়া যায়নি" even though the row exists). Use the user id +
  // access token returned by signInWithPassword directly, and query through
  // a client that carries that token explicitly. The hand-created Super Admin
  // profile's email column cannot be relied on for the lookup, so fall back
  // to the email only if the id lookup finds nothing.
  const userId = signInData.user?.id;
  const accessToken = signInData.session?.access_token;
  let profile: { approved: boolean } | null = null;
  if (userId && accessToken) {
    const authed = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        global: { headers: { Authorization: `Bearer ${accessToken}` } },
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      }
    );

    const lookupProfile = async (): Promise<{ approved: boolean } | null> => {
      const { data } = await authed
        .from("profiles")
        .select("approved")
        .eq("id", userId)
        .single();
      if (data) return data;
      const { data: byEmail } = await authed
        .from("profiles")
        .select("approved")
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
    return { ok: false, error: "প্রোফাইল পাওয়া যায়নি — Coordinator-এর সাথে যোগাযোগ করুন।" };
  }
  if (!profile.approved) {
    await supabase.auth.signOut();
    return {
      ok: false,
      error: "আপনার রেজিস্ট্রেশন এখনো অনুমোদন হয়নি। Super Admin বা Coordinator অনুমোদন দিলে লগইন হবে।",
    };
  }

  return { ok: true };
}

/** Registration. Honeypot-filled submissions are silently cancelled. */
export async function register(
  _prevState: ActionResult,
  formData: FormData
): Promise<ActionResult> {
  // Hidden honeypot field — a bot fills it, a human never sees it.
  if (String(formData.get("website") ?? "").trim() !== "") {
    return { ok: false, error: "রেজিস্ট্রেশন সম্পন্ন হয়নি। আবার চেষ্টা করুন।" };
  }

  const fullName = String(formData.get("full_name") ?? "").trim();
  const mobile = normaliseMobile(String(formData.get("mobile") ?? ""));
  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const password = String(formData.get("password") ?? "");

  if (!fullName) return { ok: false, error: "পুরো নাম দিন।" };
  if (!isValidMobile(mobile)) return { ok: false, error: "সঠিক মোবাইল নম্বর দিন (01XXXXXXXXX)।" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { ok: false, error: "সঠিক ইমেইল দিন।" };
  if (!isValidPassword(password)) {
    return { ok: false, error: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে এবং অক্ষর ও সংখ্যা দুটোই থাকতে হবে।" };
  }

  const supabase = await createServerSupabase();
  const { data: signUp, error: signUpError } = await supabase.auth.signUp({
    email,
    password,
    options: { data: { full_name: fullName, mobile } },
  });
  if (signUpError) {
    if (signUpError.message.includes("already registered")) {
      return { ok: false, error: "এই ইমেইলে already একটি অ্যাকাউন্ট আছে — লগইন করুন।" };
    }
    return { ok: false, error: "রেজিস্ট্রেশন হয়নি: " + signUpError.message };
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
        "Supabase-এ email confirmation চালু আছে বলে প্রোফাইল তৈরি হয়নি। README-এর ধাপ ১ অনুযায়ী Supabase Auth সেটিংসে 'Confirm email' বন্ধ করুন, তারপর আবার রেজিস্টার করুন।",
    };
  }

  const { data, error } = await supabase.rpc("register_profile", {
    p_full_name: fullName,
    p_mobile: mobile,
    p_email: email,
  });
  if (error) {
    return { ok: false, error: "প্রোফাইল তৈরি হয়নি: " + error.message };
  }

  const result = data as { role: string; approved: boolean; recovery_code: string | null };
  if (result.role === "super_admin" && result.recovery_code) {
    return {
      ok: true,
      recoveryCode: result.recovery_code,
      message:
        "আপনিই প্রথম রেজিস্ট্রেশনকারী — আপনি Super Admin হয়েছেন। নিচের recovery code-টি নিরাপদে সংরক্ষণ করুন; এটি আর দেখানো হবে না।",
    };
  }
  return {
    ok: true,
    message:
      "রেজিস্ট্রেশন জমা হয়েছে। Super Admin বা Coordinator অনুমোদন দিলে তবেই লগইন করতে পারবেন।",
  };
}

export async function logout() {
  const supabase = await createServerSupabase();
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
    return { ok: false, error: "সঠিক ইমেইল দিন।" };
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
    return { ok: false, error: "ইমেইল পাঠানো যায়নি: " + error.message };
  }

  // Same message whether or not the email has an account — never reveal it.
  return {
    ok: true,
    message: "ইমেইল পাঠানো হয়েছে — ইনবক্স দেখুন। লিংকটি ১ ঘণ্টা কার্যকর থাকবে। স্প্যাম ফোল্ডারটিও দেখুন।",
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
      error: "পাসওয়ার্ড কমপক্ষে ৮ অক্ষরের হতে হবে এবং অক্ষর ও সংখ্যা দুটোই থাকতে হবে।",
    };
  }
  if (password !== confirm) {
    return { ok: false, error: "দুটি পাসওয়ার্ড মিলছে না — আবার লিখুন।" };
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    // The recovery link may use the #access_token style, whose session the
    // server cannot see — the form then retries via the browser client.
    if (error.message.includes("session") || error.message.includes("Auth session")) {
      return { ok: false, code: "no-session", error: "সেশন পাওয়া যায়নি — লিংকটি আবার খুলুন।" };
    }
    return { ok: false, error: "পাসওয়ার্ড পরিবর্তন হয়নি: " + error.message };
  }

  await supabase.auth.signOut();
  return {
    ok: true,
    message: "পাসওয়ার্ড পরিবর্তন হয়েছে — নতুন পাসওয়ার্ড দিয়ে লগইন করুন।",
  };
}
