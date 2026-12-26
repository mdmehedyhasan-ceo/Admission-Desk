"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { SMS_TYPES, isSuperAdmin } from "./messaging-helpers";

/** Create or update an SMS template. Super Admin only (see P4 migration RLS). */
export async function saveTemplate(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const id = String(formData.get("id") ?? "").trim();
  const name = String(formData.get("name") ?? "").trim();
  const type = String(formData.get("type") ?? "Other");
  const body = String(formData.get("body") ?? "").trim();
  if (!name || !body) return;
  if (!SMS_TYPES.includes(type as (typeof SMS_TYPES)[number])) return;

  const supabase = await createServerSupabase();
  if (id) {
    await supabase.from("sms_templates").update({ name, type, body }).eq("id", id);
  } else {
    await supabase.from("sms_templates").insert({ name, type, body });
  }
  revalidatePath("/sms");
}

/**
 * Record an SMS that was already sent outside this CRM. This only saves a
 * log entry — it does not send anything (no SMS provider is configured).
 */
export async function logSms(formData: FormData) {
  const session = await requireUser();
  if (!isSuperAdmin(session)) return;
  const leadId = String(formData.get("lead_id") ?? "").trim() || null;
  const recipient = String(formData.get("recipient") ?? "").trim();
  const templateId = String(formData.get("template_id") ?? "").trim() || null;
  const type = String(formData.get("type") ?? "Other");
  const status = String(formData.get("status") ?? "sent");
  const cost = Number(formData.get("cost") ?? 0.5) || 0;
  const sentAtRaw = String(formData.get("sent_at") ?? "").trim();
  if (!recipient) return;
  if (!SMS_TYPES.includes(type as (typeof SMS_TYPES)[number])) return;
  if (!["sent", "delivered", "failed"].includes(status)) return;

  const supabase = await createServerSupabase();
  await supabase.from("sms_logs").insert({
    lead_id: leadId,
    template_id: templateId,
    recipient,
    type,
    status,
    cost,
    sent_at: sentAtRaw ? new Date(sentAtRaw).toISOString() : new Date().toISOString(),
  });
  revalidatePath("/sms");
}
