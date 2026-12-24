"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";

function daysBetween(a: string, b: string) {
  const ms = new Date(b + "T00:00:00").getTime() - new Date(a + "T00:00:00").getTime();
  return Math.max(1, Math.round(ms / 86400000) + 1);
}

export async function applyLeave(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const leaveType = String(formData.get("leave_type") ?? "sick");
  const start = String(formData.get("start_date") ?? "");
  const end = String(formData.get("end_date") ?? start);
  const reason = String(formData.get("reason") ?? "").trim();
  if (!start || !reason) return;
  const supabase = await createServerSupabase();
  await supabase.from("leaves").insert({
    user_id: session.authId,
    user_name: session.profile?.full_name ?? "",
    leave_type: leaveType,
    start_date: start,
    end_date: end,
    days: daysBetween(start, end),
    reason,
    status: "pending",
  });
  revalidatePath("/hr/leaves");
}

export async function decideLeave(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !["approved", "rejected"].includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("leaves")
    .update({ status, decided_by: session.profile?.full_name ?? "" })
    .eq("id", id);
  revalidatePath("/hr/leaves");
}

export async function applyHrApplication(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const kind = String(formData.get("kind") ?? "late_waiver");
  const details = String(formData.get("details") ?? "").trim();
  const sentTo = String(formData.get("sent_to") ?? "").trim();
  if (!details) return;
  const supabase = await createServerSupabase();
  await supabase.from("hr_applications").insert({
    user_id: session.authId,
    user_name: session.profile?.full_name ?? "",
    kind,
    details,
    sent_to: sentTo,
    status: "pending",
  });
  revalidatePath("/hr/applications");
}

export async function decideHrApplication(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !["approved", "rejected"].includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("hr_applications").update({ status }).eq("id", id);
  revalidatePath("/hr/applications");
}

export async function createShift(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const userName = String(formData.get("user_name") ?? "").trim();
  const shiftDate = String(formData.get("shift_date") ?? "");
  const shiftType = String(formData.get("shift_type") ?? "Admission Regular");
  const startTime = String(formData.get("start_time") ?? "") || null;
  const endTime = String(formData.get("end_time") ?? "") || null;
  if (!userName || !shiftDate) return;
  const supabase = await createServerSupabase();
  await supabase.from("shifts").insert({
    user_name: userName,
    shift_date: shiftDate,
    shift_type: shiftType,
    start_time: startTime,
    end_time: endTime,
  });
  revalidatePath("/hr/shifts");
}

export async function createHoliday(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const name = String(formData.get("name") ?? "").trim();
  const date = String(formData.get("holiday_date") ?? "");
  if (!name || !date) return;
  const supabase = await createServerSupabase();
  await supabase.from("holidays").insert({ name, holiday_date: date });
  revalidatePath("/hr/holidays");
}

export async function createAppreciation(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const userName = String(formData.get("user_name") ?? "").trim();
  const kind = String(formData.get("kind") ?? "").trim();
  const message = String(formData.get("message") ?? "").trim();
  if (!userName || !message) return;
  const supabase = await createServerSupabase();
  await supabase.from("appreciations").insert({
    user_name: userName,
    kind,
    message,
  });
  revalidatePath("/hr/appreciations");
}

export async function addAttendance(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const userName = String(formData.get("user_name") ?? "").trim();
  const attDate = String(formData.get("att_date") ?? "");
  const status = String(formData.get("status") ?? "present");
  const hours = Number(formData.get("hours_clocked") ?? 0) || null;
  const late = Number(formData.get("late_minutes") ?? 0) || 0;
  if (!userName || !attDate) return;
  const supabase = await createServerSupabase();
  await supabase.from("attendance").insert({
    user_name: userName,
    att_date: attDate,
    status,
    hours_clocked: hours,
    late_minutes: late,
  });
  revalidatePath("/hr/attendance");
}
