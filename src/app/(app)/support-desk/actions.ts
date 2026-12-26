"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canWrite } from "@/lib/auth";

const CATEGORIES = [
  "Application Issue",
  "Payment Issue",
  "Document Issue",
  "Admission Issue",
  "Technical Issue",
  "Other",
];
const PRIORITIES = ["low", "medium", "high", "urgent"];

/**
 * Ticket mapping (tickets table has no lead_id / creator columns):
 * - Category  -> type column (stored verbatim, e.g. "Payment Issue")
 * - Lead      -> name + mobile are prefixed to the description as
 *                "[Lead: <name> | <mobile>] ..." and parsed back on read
 * - Priority  -> priority column, stored lowercase
 * - Assignee  -> assigned_to is set to the creator's name, so officers
 *                only ever see tickets they created (role scoping below)
 * - Channel   -> "support_desk"
 */
export async function createTicket(formData: FormData) {
  const session = await requireUser();
  if (!canWrite(session)) return;
  const subject = String(formData.get("subject") ?? "").trim();
  const category = String(formData.get("category") ?? "Other");
  const priority = String(formData.get("priority") ?? "medium").toLowerCase();
  const description = String(formData.get("description") ?? "").trim();
  const leadId = String(formData.get("lead_id") ?? "");
  if (!subject || !description) return;
  if (!CATEGORIES.includes(category)) return;
  if (!PRIORITIES.includes(priority)) return;

  const supabase = await createServerSupabase();
  let leadPrefix = "";
  if (leadId) {
    const { data: lead } = await supabase
      .from("leads")
      .select("name, mobile")
      .eq("id", leadId)
      .single();
    if (lead) leadPrefix = `[Lead: ${lead.name} | ${lead.mobile}] `;
  }

  await supabase.from("tickets").insert({
    title: subject,
    description: leadPrefix + description,
    status: "open",
    priority,
    channel: "support_desk",
    type: category,
    assigned_to: session.profile?.full_name ?? "",
  });
  revalidatePath("/support-desk");
}
