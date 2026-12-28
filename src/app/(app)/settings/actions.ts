"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { logActivity, PANELS } from "@/lib/activity-log";

export async function toggleTwoFactor(formData: FormData) {
  const session = await requireUser();
  const enable = formData.get("enable") === "1";
  const supabase = await createServerSupabase();
  await supabase
    .from("profiles")
    .update({ two_factor_enabled: enable })
    .eq("id", session.authId);
  await logActivity(supabase, session, {
    panel: PANELS.settings,
    action: "settings_changed",
    detail: `Two-factor authentication ${enable ? "enabled" : "disabled"}.`,
  });
  revalidatePath("/settings");
}
