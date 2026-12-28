"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { isValidPassword } from "@/lib/format";
import { logActivity, PANELS } from "@/lib/activity-log";

export interface SecurityActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}

/**
 * Change password for the signed-in user, using the existing Supabase Auth
 * flow (the same updateUser call the forgot-password reset uses).
 * The current password is verified first by signing in with it; on success
 * the password is changed and the user is signed out, so they log in again
 * with the new password.
 */
export async function changePassword(
  _prevState: SecurityActionResult,
  formData: FormData
): Promise<SecurityActionResult> {
  const session = await requireUser();
  const currentPassword = String(formData.get("current_password") ?? "");
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm_password") ?? "");
  if (!currentPassword || !password || !confirm) {
    return { ok: false, error: "Fill in all three password fields." };
  }
  if (!isValidPassword(password)) {
    return {
      ok: false,
      error: "New password must be at least 8 characters and contain both letters and numbers.",
    };
  }
  if (password !== confirm) {
    return { ok: false, error: "The two new passwords do not match — please re-enter them." };
  }

  const supabase = await createServerSupabase();
  const { error: signInError } = await supabase.auth.signInWithPassword({
    email: session.email,
    password: currentPassword,
  });
  if (signInError) {
    return { ok: false, error: "Current password is incorrect." };
  }

  const { error } = await supabase.auth.updateUser({ password });
  if (error) {
    return { ok: false, error: "Password was not changed: " + error.message };
  }

  await logActivity(supabase, session, {
    panel: PANELS.auth,
    action: "password_changed",
    detail: "Password changed.",
  });

  await supabase.auth.signOut();
  return {
    ok: true,
    message: "Password changed — please log in with your new password.",
  };
}

/**
 * Two-factor toggle. This only records the preference on
 * profiles.two_factor_enabled (the same column the profile page already
 * shows). Two-factor is NOT enforced by the login flow yet — there is no
 * 2FA verification step in the app, so turning this on does not add a
 * second login step. No 2FA backend is invented here.
 */
export async function setTwoFactor(formData: FormData) {
  const session = await requireUser();
  const enabled = String(formData.get("enabled") ?? "") === "on";
  const supabase = await createServerSupabase();
  await supabase
    .from("profiles")
    .update({ two_factor_enabled: enabled })
    .eq("id", session.authId);
  await logActivity(supabase, session, {
    panel: PANELS.settings,
    action: "settings_changed",
    detail: `Two-factor authentication ${enabled ? "enabled" : "disabled"} (Security Settings).`,
  });
  revalidatePath("/profile/security");
}
