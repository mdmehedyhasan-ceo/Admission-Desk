"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { CAMPAIGN_TYPES, CAMPAIGN_STATUSES, isSuperAdmin } from "../sms/messaging-helpers";

/**
 * Create an SMS campaign record. Records the plan only — no SMS provider
 * is configured, so nothing is sent.
 */
export async function createSmsCampaign(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "Promotional");
  const status = String(formData.get("status") ?? "Draft");
  const templateId = String(formData.get("template_id") ?? "").trim() || null;
  const recipients = Number(formData.get("recipients") ?? 0) || 0;
  const scheduledForRaw = String(formData.get("scheduled_for") ?? "").trim();
  if (!name) return;
  if (!CAMPAIGN_TYPES.includes(type as (typeof CAMPAIGN_TYPES)[number])) return;
  if (!CAMPAIGN_STATUSES.includes(status as (typeof CAMPAIGN_STATUSES)[number])) return;

  const supabase = await createServerSupabase();
  await supabase.from("sms_campaigns").insert({
    name,
    type,
    status,
    template_id: templateId,
    recipients,
    sent: 0,
    delivered: 0,
    cost: 0,
    scheduled_for: scheduledForRaw ? new Date(scheduledForRaw).toISOString() : null,
  });
  revalidatePath("/sms-campaigns");
}

/**
 * "Mark as sent" records that the campaign's messages went out through the
 * provider. It does NOT send anything itself. Sent count is set to the
 * recorded recipient count (the provider's real sent figure can be edited
 * later); delivered stays as recorded (0 until updated).
 */
export async function markSmsCampaignSent(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const supabase = await createServerSupabase();
  const { data: campaign } = await supabase
    .from("sms_campaigns")
    .select("id, recipients, sent")
    .eq("id", id)
    .single();
  if (!campaign) return;
  await supabase
    .from("sms_campaigns")
    .update({ status: "Sent", sent: Math.max(Number(campaign.sent || 0), Number(campaign.recipients || 0)) })
    .eq("id", id);
  revalidatePath("/sms-campaigns");
}

export async function cancelSmsCampaign(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("sms_campaigns").update({ status: "Cancelled" }).eq("id", id);
  revalidatePath("/sms-campaigns");
}
