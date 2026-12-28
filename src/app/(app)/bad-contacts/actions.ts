"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads, canWrite, type SessionUser } from "@/lib/auth";
import { logActivity, PANELS } from "@/lib/activity-log";

export interface BadContactsActionResult {
  ok: boolean;
  error?: string;
}

/**
 * Only the lead's owner or a Super Admin / Coordinator may fix the number
 * or hand a bad contact back. Viewers are read-only. (Stricter than the
 * lead-detail canActOnLead helper, which also lets anyone act on an
 * unassigned lead — unassigned leads have no owner to hand back to.)
 */
function canActOnBadContact(
  session: SessionUser,
  lead: { owner_id: string | null }
): boolean {
  if (!canWrite(session)) return false;
  if (canSeeAllLeads(session)) return true;
  return lead.owner_id !== null && lead.owner_id === session.authId;
}

function digitsOnly(value: string): string {
  return value.replace(/\D/g, "");
}

/**
 * Fix Number: replace the lead's mobile with a corrected one, update
 * mobile_digits (digits only), and record the fix as a plain note.
 *
 * The note is kind = 'note' with a body that does NOT start with
 * "[Channel]", so it is not a contact-log row (see isContactLogRow) and
 * does not change the lead's latest call outcome. The lead therefore
 * STAYS in the Bad Contacts worklist until someone logs a new call with
 * a different outcome via Log Contact.
 */
export async function fixNumber(
  _prevState: BadContactsActionResult,
  formData: FormData
): Promise<BadContactsActionResult> {
  const session = await requireUser();
  const leadId = String(formData.get("lead_id") ?? "");
  const newMobileRaw = String(formData.get("new_mobile") ?? "").trim();
  if (!leadId) return { ok: false, error: "Lead is missing." };

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, mobile, mobile_digits, owner_id, owner_name")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!canActOnBadContact(session, lead)) {
    return { ok: false, error: "Only the lead's owner or a coordinator can fix the number." };
  }

  const digits = digitsOnly(newMobileRaw);
  if (!/^01\d{9}$/.test(digits)) {
    return { ok: false, error: "Enter a valid 11-digit mobile number starting with 01." };
  }
  if (digits === lead.mobile_digits) {
    return { ok: false, error: "The new number is the same as the current number." };
  }

  const oldMobile = lead.mobile || lead.mobile_digits || "—";
  const { error: updateError } = await supabase
    .from("leads")
    .update({ mobile: digits, mobile_digits: digits })
    .eq("id", leadId);
  if (updateError) {
    return { ok: false, error: "Number could not be saved: " + updateError.message };
  }

  const ownerName = lead.owner_name || "the owner";
  await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "note",
    body: `Number fixed: ${oldMobile} → ${digits}. Handed back to ${ownerName} for follow-up.`,
  });

  await logActivity(supabase, session, {
    panel: PANELS.bad_contacts,
    action: "number_fixed",
    leadId,
    leadMobile: digits,
    detail: `Number fixed: ${oldMobile} → ${digits}. Handed back to ${ownerName} for follow-up.`,
  });

  revalidatePath("/bad-contacts");
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  return { ok: true };
}

/**
 * Can't Fix: record that the number could not be fixed and hand the lead
 * back to the owner. Sets leads.lost_reason = 'Bad contact' ONLY when no
 * lost reason is set yet — an existing reason is never overwritten. Does
 * NOT change the stage and does NOT delete anything.
 *
 * Like Fix Number, this writes a plain note (kind = 'note', body not a
 * contact log), so it does not change the latest call outcome and the
 * lead STAYS in the Bad Contacts worklist until a newer call with a
 * different outcome is logged.
 */
export async function cantFix(
  _prevState: BadContactsActionResult,
  formData: FormData
): Promise<BadContactsActionResult> {
  const session = await requireUser();
  const leadId = String(formData.get("lead_id") ?? "");
  if (!leadId) return { ok: false, error: "Lead is missing." };

  const supabase = await createServerSupabase();
  const { data: lead } = await supabase
    .from("leads")
    .select("id, owner_id, owner_name, lost_reason")
    .eq("id", leadId)
    .single();
  if (!lead) return { ok: false, error: "Lead not found." };
  if (!canActOnBadContact(session, lead)) {
    return { ok: false, error: "Only the lead's owner or a coordinator can hand this lead back." };
  }

  const ownerName = lead.owner_name || "the owner";
  const { error: noteError } = await supabase.from("lead_notes").insert({
    lead_id: leadId,
    author_id: session.authId,
    author_name: session.profile?.full_name ?? "",
    kind: "note",
    body: `Can't fix: could not reach the student on any number. Handed back to ${ownerName}.`,
  });
  if (noteError) {
    return { ok: false, error: "Could not record the handover: " + noteError.message };
  }

  // Set the lost reason only when none is set — never overwrite one.
  if (!lead.lost_reason) {
    await supabase
      .from("leads")
      .update({ lost_reason: "Bad contact" })
      .eq("id", leadId);
  }

  await logActivity(supabase, session, {
    panel: PANELS.bad_contacts,
    action: "number_cant_fix",
    leadId,
    detail: `Number could not be fixed. Handed back to ${ownerName}.`,
  });

  revalidatePath("/bad-contacts");
  revalidatePath(`/leads/${leadId}`);
  revalidatePath("/leads");
  revalidatePath("/lost");
  revalidatePath("/distribution");
  return { ok: true };
}
