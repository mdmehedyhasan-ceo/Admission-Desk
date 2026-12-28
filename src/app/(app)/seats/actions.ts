"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";
import { logActivity, PANELS } from "@/lib/activity-log";

export async function createSeatBooking(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const leadId = String(formData.get("lead_id") ?? "") || null;
  const leadName = String(formData.get("lead_name") ?? "").trim();
  const program = String(formData.get("program") ?? "");
  const target = Number(formData.get("target_amount") ?? 12500) || 12500;
  const paid = Number(formData.get("paid_amount") ?? 0) || 0;
  const policy = String(formData.get("policy") ?? "Main");
  if (!leadName) return;

  const supabase = await createServerSupabase();
  await supabase.from("seat_bookings").insert({
    lead_id: leadId,
    lead_name: leadName,
    program,
    target_amount: target,
    paid_amount: paid,
    status: paid >= target ? "ready" : "waiting",
    policy,
    booked_by: session.profile?.full_name ?? "",
  });
  await logActivity(supabase, session, {
    panel: PANELS.seats,
    action: "seat_booked",
    leadId,
    detail: `Seat booked for ${leadName} (${program || "—"}): paid ৳${paid} of ৳${target} (${policy} policy).`,
  });
  revalidatePath("/seats");
}

export async function updateSeatBooking(formData: FormData) {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin" && session.profile?.role !== "coordinator") return;
  const id = String(formData.get("id") ?? "");
  const paid = Number(formData.get("paid_amount") ?? 0) || 0;
  const status = String(formData.get("status") ?? "");
  if (!id) return;
  const supabase = await createServerSupabase();
  const { data: booking } = await supabase.from("seat_bookings").select("target_amount, lead_id, lead_name").eq("id", id).single();
  const patch: Record<string, number | string> = { paid_amount: paid };
  if (status) patch.status = status;
  else if (booking && paid >= booking.target_amount) patch.status = "ready";
  await supabase.from("seat_bookings").update(patch).eq("id", id);
  const resultingStatus = typeof patch.status === "string" ? patch.status : "unchanged";
  await logActivity(supabase, session, {
    panel: PANELS.seats,
    action: "seat_booking_updated",
    leadId: booking?.lead_id ?? null,
    detail: `Seat booking updated for ${booking?.lead_name || "lead"}: paid ৳${paid}, status ${resultingStatus}${status ? "" : " (auto)"}.`,
  });
  revalidatePath("/seats");
}
