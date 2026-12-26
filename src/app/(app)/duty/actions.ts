"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { SHIFT_TYPES } from "@/lib/constants";

/**
 * Duty roster is stored in the HR `shifts` table (user_name, shift_date,
 * shift_type, start_time, end_time). There is no separate duty table and
 * shifts has no campus or status column — see the Duty page notes.
 * Only Super Admin / Coordinator can write shifts (RLS).
 */
export async function createDuty(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const officer = String(formData.get("officer") ?? "").trim();
  const date = String(formData.get("duty_date") ?? "");
  const start = String(formData.get("start_time") ?? "");
  const end = String(formData.get("end_time") ?? "");
  const type = String(formData.get("shift_type") ?? "Admission Regular");
  if (!officer || !date) return;
  if (!SHIFT_TYPES.includes(type)) return;

  const supabase = await createServerSupabase();
  await supabase.from("shifts").insert({
    user_name: officer,
    shift_date: date,
    shift_type: type,
    start_time: start || null,
    end_time: end || null,
  });
  revalidatePath("/duty");
}
