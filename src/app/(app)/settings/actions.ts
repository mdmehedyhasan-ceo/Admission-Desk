"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

export async function toggleTwoFactor(formData: FormData) {
  const session = await requireUser();
  const enable = formData.get("enable") === "1";
  const supabase = await createServerSupabase();
  await supabase
    .from("profiles")
    .update({ two_factor_enabled: enable })
    .eq("id", session.authId);
  revalidatePath("/settings");
}
