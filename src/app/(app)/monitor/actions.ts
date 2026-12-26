"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";

function isSuperAdmin(session: Awaited<ReturnType<typeof requireUser>>) {
  return session.profile?.role === "super_admin";
}

/** Manual snapshot entry — the only way monitor data gets in, because no
 *  monitoring agent is installed. Super Admin only. */
export async function addSnapshot(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const employeeName = String(formData.get("employee_name") ?? "").trim();
  const employeeEmail = String(formData.get("employee_email") ?? "").trim();
  const department = String(formData.get("department") ?? "Admission").trim() || "Admission";
  const snapshotDate = String(formData.get("snapshot_date") ?? "").trim();
  const score = Number(formData.get("productivity_score") ?? 0);
  const active = Number(formData.get("active_minutes") ?? 0);
  const idle = Number(formData.get("idle_minutes") ?? 0);
  const focus = Number(formData.get("focus_minutes") ?? 0);
  const status = String(formData.get("status") ?? "offline");
  if (!employeeName || !snapshotDate) return;
  if (!["online", "offline"].includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("monitor_snapshots").upsert(
    {
      employee_name: employeeName,
      employee_email: employeeEmail,
      department,
      snapshot_date: snapshotDate,
      productivity_score: Math.max(0, Math.min(100, Number.isFinite(score) ? score : 0)),
      active_minutes: Math.max(0, Number.isFinite(active) ? active : 0),
      idle_minutes: Math.max(0, Number.isFinite(idle) ? idle : 0),
      focus_minutes: Math.max(0, Number.isFinite(focus) ? focus : 0),
      status,
    },
    { onConflict: "employee_email,snapshot_date" }
  );
  revalidatePath("/monitor");
  revalidatePath("/monitor/analytics");
  revalidatePath("/monitor/reports");
}

/** Screenshot METADATA record only — no image file is uploaded or stored. */
export async function addScreenshot(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const employeeName = String(formData.get("employee_name") ?? "").trim();
  const employeeEmail = String(formData.get("employee_email") ?? "").trim();
  const snapshotDate = String(formData.get("snapshot_date") ?? "").trim();
  const app = String(formData.get("app") ?? "").trim();
  const category = String(formData.get("category") ?? "neutral");
  if (!employeeName || !snapshotDate || !app) return;
  if (!["productive", "neutral", "unproductive"].includes(category)) return;
  const supabase = await createServerSupabase();
  await supabase.from("monitor_screenshots").insert({
    employee_name: employeeName,
    employee_email: employeeEmail,
    snapshot_date: snapshotDate,
    app,
    category,
    storage_path: "",
  });
  revalidatePath("/monitor/screenshots");
  revalidatePath("/monitor/reports");
}

export async function deleteScreenshot(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("monitor_screenshots").delete().eq("id", id);
  revalidatePath("/monitor/screenshots");
  revalidatePath("/monitor/reports");
}

/** Live support request — recorded by a Super Admin (no public intake form
 *  or live-chat widget exists yet). */
export async function addSupportRequest(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const requesterName = String(formData.get("requester_name") ?? "").trim();
  const requesterEmail = String(formData.get("requester_email") ?? "").trim();
  const channel = String(formData.get("channel") ?? "website");
  const subject = String(formData.get("subject") ?? "").trim();
  if (!requesterName || !subject) return;
  if (!["website", "whatsapp", "phone", "email", "walk-in"].includes(channel)) return;
  const supabase = await createServerSupabase();
  await supabase.from("support_requests").insert({
    requester_name: requesterName,
    requester_email: requesterEmail,
    channel,
    subject,
    status: "open",
  });
  revalidatePath("/monitor/live-requests");
  revalidatePath("/monitor/live-chat");
}

export async function updateSupportRequestStatus(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id) return;
  if (!["open", "in_progress", "resolved", "closed"].includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("support_requests").update({ status }).eq("id", id);
  revalidatePath("/monitor/live-requests");
  revalidatePath("/monitor/live-chat");
}
