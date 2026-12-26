"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { isFinanceAdmin, parseAmount } from "../finance/shared";

function str(fd: FormData, key: string): string {
  return String(fd.get(key) ?? "").trim();
}

const STATUSES = ["accepted", "waiting", "declined"];

export async function createProposal(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const total = parseAmount(formData.get("total"));
  const leadName = str(formData, "lead_name");
  if (total === null || total < 0 || !leadName) return;
  const supabase = await createServerSupabase();
  await supabase.from("proposals").insert({
    lead_id: str(formData, "lead_id") || null,
    lead_name: leadName,
    contact_name: str(formData, "contact_name"),
    deals: str(formData, "deals"),
    total,
    proposal_date: str(formData, "proposal_date") || null,
    valid_till: str(formData, "valid_till") || null,
    status: STATUSES.includes(str(formData, "status")) ? str(formData, "status") : "waiting",
    notes: str(formData, "notes"),
    created_by: session.profile?.id ?? null,
  });
  revalidatePath("/proposals");
}

export async function updateProposal(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const total = parseAmount(formData.get("total"));
  const leadName = str(formData, "lead_name");
  if (!id || total === null || total < 0 || !leadName) return;
  const supabase = await createServerSupabase();
  await supabase
    .from("proposals")
    .update({
      lead_id: str(formData, "lead_id") || null,
      lead_name: leadName,
      contact_name: str(formData, "contact_name"),
      deals: str(formData, "deals"),
      total,
      proposal_date: str(formData, "proposal_date") || null,
      valid_till: str(formData, "valid_till") || null,
      status: STATUSES.includes(str(formData, "status")) ? str(formData, "status") : "waiting",
      notes: str(formData, "notes"),
    })
    .eq("id", id);
  revalidatePath("/proposals");
}

export async function setProposalStatus(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  const status = str(formData, "status");
  if (!id || !STATUSES.includes(status)) return;
  const supabase = await createServerSupabase();
  await supabase.from("proposals").update({ status }).eq("id", id);
  revalidatePath("/proposals");
}

export async function deleteProposal(formData: FormData) {
  const session = await requireUser();
  if (!isFinanceAdmin(session)) return;
  const id = str(formData, "id");
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("proposals").delete().eq("id", id);
  revalidatePath("/proposals");
}
