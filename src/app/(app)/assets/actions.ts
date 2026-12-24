"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";

export async function createAsset(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const name = String(formData.get("name") ?? "").trim();
  const assetType = String(formData.get("asset_type") ?? "Other");
  const serial = String(formData.get("serial") ?? "").trim();
  const givenTo = String(formData.get("given_to") ?? "").trim();
  if (!name) return;
  const supabase = await createServerSupabase();
  await supabase.from("assets").insert({
    name,
    asset_type: assetType,
    serial,
    status: givenTo ? "lent" : "available",
    given_to: givenTo,
    given_at: givenTo ? new Date().toISOString() : null,
  });
  revalidatePath("/assets");
}

export async function updateAssetStatus(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !["lent", "returned", "available"].includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("assets")
    .update({
      status,
      return_date: status === "returned" ? new Date().toISOString() : null,
    })
    .eq("id", id);
  revalidatePath("/assets");
}

export async function sendMessage(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const conversationId = String(formData.get("conversation_id") ?? "");
  const body = String(formData.get("body") ?? "").trim();
  if (!conversationId || !body) return;
  const supabase = await createServerSupabase();
  await supabase.from("messages").insert({
    conversation_id: conversationId,
    sender_id: session.authId,
    sender_name: session.profile?.full_name ?? "",
    body,
  });
  await supabase
    .from("conversations")
    .update({ last_message: body, last_at: new Date().toISOString() })
    .eq("id", conversationId);
  revalidatePath(`/messages/${conversationId}`);
  revalidatePath("/messages");
}

export async function createConversation(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const name = String(formData.get("name") ?? "").trim();
  const kind = String(formData.get("kind") ?? "private");
  if (!name) return;
  const supabase = await createServerSupabase();
  await supabase.from("conversations").insert({
    kind,
    name,
    last_message: "",
  });
  revalidatePath("/messages");
}

export async function createPolicy(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const title = String(formData.get("title") ?? "").trim();
  const body = String(formData.get("body") ?? "").trim();
  const departments = String(formData.get("departments") ?? "All").trim();
  if (!title) return;
  const supabase = await createServerSupabase();
  await supabase.from("policies").insert({ title, body, departments });
  revalidatePath("/policies");
}

export async function createJob(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const title = String(formData.get("title") ?? "").trim();
  const department = String(formData.get("department") ?? "").trim();
  const jobType = String(formData.get("job_type") ?? "Full time");
  const location = String(formData.get("location") ?? "Dhaka").trim();
  const experience = String(formData.get("experience") ?? "").trim();
  const salaryNote = String(formData.get("salary_note") ?? "").trim();
  if (!title) return;
  const supabase = await createServerSupabase();
  await supabase.from("jobs").insert({
    title,
    department,
    job_type: jobType,
    location,
    experience,
    salary_note: salaryNote,
    status: "open",
  });
  revalidatePath("/recruit/jobs");
}

export async function closeJob(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const id = String(formData.get("id") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("jobs").update({ status: "closed" }).eq("id", id);
  revalidatePath("/recruit/jobs");
}

export async function createZoomMeeting(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const title = String(formData.get("title") ?? "").trim();
  const meetingId = String(formData.get("meeting_id") ?? "").trim();
  const host = String(formData.get("host") ?? "").trim();
  const startAt = String(formData.get("start_at") ?? "");
  const endAt = String(formData.get("end_at") ?? "") || null;
  const attendees = Number(formData.get("attendees") ?? 0) || 0;
  if (!title || !startAt) return;
  const supabase = await createServerSupabase();
  await supabase.from("zoom_meetings").insert({
    meeting_id: meetingId,
    title,
    host,
    start_at: startAt,
    end_at: endAt,
    status: "upcoming",
    attendees,
  });
  revalidatePath("/recruit/meetings");
}

export async function updateZoomMeetingStatus(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const id = String(formData.get("id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !status) return;
  const supabase = await createServerSupabase();
  await supabase.from("zoom_meetings").update({ status }).eq("id", id);
  revalidatePath("/recruit/meetings");
}
