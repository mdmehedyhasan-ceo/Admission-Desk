"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { CAMPAIGN_TYPES, CAMPAIGN_STATUSES, isSuperAdmin } from "../sms/messaging-helpers";

/**
 * Create an email campaign record. Records the plan only — no email
 * provider is configured, so nothing is sent.
 */
export async function createEmailCampaign(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "Promotional");
  const status = String(formData.get("status") ?? "Draft");
  const template = String(formData.get("template") ?? "").trim();
  const audience = String(formData.get("audience") ?? "").trim();
  const recipients = Number(formData.get("recipients") ?? 0) || 0;
  const scheduledAtRaw = String(formData.get("scheduled_at") ?? "").trim();
  if (!name) return;
  if (!CAMPAIGN_TYPES.includes(type as (typeof CAMPAIGN_TYPES)[number])) return;
  if (!CAMPAIGN_STATUSES.includes(status as (typeof CAMPAIGN_STATUSES)[number])) return;

  const supabase = await createServerSupabase();
  await supabase.from("email_campaigns").insert({
    name,
    type,
    status,
    template,
    audience,
    recipients,
    sent: 0,
    delivered: 0,
    opened: 0,
    failed: 0,
    skipped: 0,
    scheduled_at: scheduledAtRaw ? new Date(scheduledAtRaw).toISOString() : null,
    started_at: null,
    created_by: session.authId,
  });
  revalidatePath("/email-campaigns");
}

/**
 * "Mark as sent" records that the campaign's emails went out through the
 * provider. It does NOT send anything itself. Sent count is set to the
 * recorded recipient count; delivered/opened stay as recorded (0 until
 * updated from the provider report).
 */
export async function markEmailCampaignSent(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const supabase = await createServerSupabase();
  const { data: campaign } = await supabase
    .from("email_campaigns")
    .select("id, recipients, sent")
    .eq("id", id)
    .single();
  if (!campaign) return;
  await supabase
    .from("email_campaigns")
    .update({
      status: "Sent",
      sent: Math.max(Number(campaign.sent || 0), Number(campaign.recipients || 0)),
      started_at: new Date().toISOString(),
    })
    .eq("id", id);
  revalidatePath("/email-campaigns");
}

export async function cancelEmailCampaign(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "").trim();
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("email_campaigns").update({ status: "Cancelled" }).eq("id", id);
  revalidatePath("/email-campaigns");
}
