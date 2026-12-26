"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

function isSuperAdmin(session: Awaited<ReturnType<typeof requireUser>>) {
  return session.profile?.role === "super_admin";
}

const FREQUENCIES = ["daily", "weekly", "monthly"] as const;

export async function createSchedule(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const reportName = String(formData.get("report_name") ?? "").trim();
  const frequency = String(formData.get("frequency") ?? "weekly");
  const recipients = String(formData.get("recipients") ?? "").trim();
  const nextRun = String(formData.get("next_run") ?? "") || null;
  if (!reportName) return;
  if (!(FREQUENCIES as readonly string[]).includes(frequency)) return;
  const supabase = await createServerSupabase();
  await supabase.from("report_schedules").insert({
    report_name: reportName,
    frequency,
    recipients,
    next_run: nextRun,
    last_run: null,
    active: true,
  });
  revalidatePath("/reports/scheduler");
}

export async function toggleSchedule(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  const active = String(formData.get("active") ?? "") === "true";
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("report_schedules").update({ active }).eq("id", id);
  revalidatePath("/reports/scheduler");
}

export async function deleteSchedule(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("report_schedules").delete().eq("id", id);
  revalidatePath("/reports/scheduler");
}
