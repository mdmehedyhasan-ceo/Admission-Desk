"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser } from "@/lib/auth";
import { DEAL_STAGE_NAMES } from "./deal-lib";

/** Only Super Admin may write deals / deal stages (see the P2 migration). */
async function requireSuperAdmin() {
  const session = await requireUser();
  if (session.profile?.role !== "super_admin") return null;
  return session;
}

function clean(value: FormDataEntryValue | null): string {
  return String(value ?? "").trim();
}

function toNumber(value: string): number {
  const n = Number(value);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function toNull(value: string): string | null {
  return value === "" ? null : value;
}

function stageFrom(input: string): string {
  return DEAL_STAGE_NAMES.includes(input) ? input : "Lead Generated";
}

/** Resolve a person's display name from profiles_public by auth id. */
async function profileName(
  supabase: Awaited<ReturnType<typeof createServerSupabase>>,
  id: string | null,
): Promise<string> {
  if (!id) return "";
  const { data } = await supabase
    .from("profiles_public")
    .select("full_name")
    .eq("id", id)
    .single();
  return ((data as { full_name: string } | null)?.full_name ?? "") || "";
}

export async function createDeal(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
  const name = clean(formData.get("name"));
  if (!name) return;
  const leadId = toNull(clean(formData.get("lead_id")));
  const pipeline = clean(formData.get("pipeline"));
  const category = clean(formData.get("category"));
  const supabase = await createServerSupabase();

  // Lead name / contact details are denormalised from the linked lead.
  let leadName = clean(formData.get("lead_name"));
  let email = clean(formData.get("email"));
  let mobile = clean(formData.get("mobile"));
  if (leadId) {
    const { data: lead } = await supabase
      .from("leads")
      .select("name, email, mobile")
      .eq("id", leadId)
      .single();
    if (lead) {
      leadName = (lead as { name: string }).name ?? leadName;
      email = (lead as { email: string }).email ?? email;
      mobile = (lead as { mobile: string }).mobile ?? mobile;
    }
  }

  const agentId = toNull(clean(formData.get("agent_id")));
  const watcherId = toNull(clean(formData.get("watcher_id")));
  const agentName = await profileName(supabase, agentId);
  const watcherName = await profileName(supabase, watcherId);

  await supabase.from("deals").insert({
    name,
    lead_id: leadId,
    lead_name: leadName,
    contact_name: clean(formData.get("contact_name")),
    email,
    mobile,
    value: toNumber(clean(formData.get("value"))),
    close_date: toNull(clean(formData.get("close_date"))),
    next_followup_at: toNull(clean(formData.get("next_followup_at"))),
    agent_id: agentId,
    agent_name: agentName,
    watcher_id: watcherId,
    watcher_name: watcherName,
    stage: stageFrom(clean(formData.get("stage"))),
    pipeline: pipeline === "call" ? "call" : "sales",
    category: category === "postgraduate" ? "postgraduate" : "undergrad",
    product: clean(formData.get("product")),
    created_by: session.authId,
  });
  revalidatePath("/deals");
  revalidatePath("/deals/kanban");
  revalidatePath("/reports/deal");
}

export async function updateDeal(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
  const id = clean(formData.get("id"));
  const name = clean(formData.get("name"));
  if (!id || !name) return;
  const leadId = toNull(clean(formData.get("lead_id")));
  const pipeline = clean(formData.get("pipeline"));
  const category = clean(formData.get("category"));
  const supabase = await createServerSupabase();

  let leadName = clean(formData.get("lead_name"));
  let email = clean(formData.get("email"));
  let mobile = clean(formData.get("mobile"));
  if (leadId) {
    const { data: lead } = await supabase
      .from("leads")
      .select("name, email, mobile")
      .eq("id", leadId)
      .single();
    if (lead) {
      leadName = (lead as { name: string }).name ?? leadName;
      email = (lead as { email: string }).email ?? email;
      mobile = (lead as { mobile: string }).mobile ?? mobile;
    }
  }

  const agentId = toNull(clean(formData.get("agent_id")));
  const watcherId = toNull(clean(formData.get("watcher_id")));
  const agentName = await profileName(supabase, agentId);
  const watcherName = await profileName(supabase, watcherId);

  await supabase
    .from("deals")
    .update({
      name,
      lead_id: leadId,
      lead_name: leadName,
      contact_name: clean(formData.get("contact_name")),
      email,
      mobile,
      value: toNumber(clean(formData.get("value"))),
      close_date: toNull(clean(formData.get("close_date"))),
      next_followup_at: toNull(clean(formData.get("next_followup_at"))),
      agent_id: agentId,
      agent_name: agentName,
      watcher_id: watcherId,
      watcher_name: watcherName,
      stage: stageFrom(clean(formData.get("stage"))),
      pipeline: pipeline === "call" ? "call" : "sales",
      category: category === "postgraduate" ? "postgraduate" : "undergrad",
      product: clean(formData.get("product")),
    })
    .eq("id", id);
  revalidatePath("/deals");
  revalidatePath("/deals/kanban");
  revalidatePath("/reports/deal");
}

export async function deleteDeal(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
  const id = clean(formData.get("id"));
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("deals").delete().eq("id", id);
  revalidatePath("/deals");
  revalidatePath("/deals/kanban");
  revalidatePath("/reports/deal");
}

/** Move a deal to another stage from the kanban board. */
export async function moveDealStage(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
  const id = clean(formData.get("id"));
  const stage = stageFrom(clean(formData.get("stage")));
  if (!id) return;
  const supabase = await createServerSupabase();
  await supabase.from("deals").update({ stage }).eq("id", id);
  revalidatePath("/deals/kanban");
  revalidatePath("/deals");
  revalidatePath("/reports/deal");
}

/** Add a kanban stage (DataBrandix "Add Stage" button). */
export async function createDealStage(formData: FormData) {
  const session = await requireSuperAdmin();
  if (!session) return;
  const name = clean(formData.get("name"));
  if (!name) return;
  const pipeline = clean(formData.get("pipeline"));
  const supabase = await createServerSupabase();
  const { data: existing } = await supabase
    .from("deal_stages")
    .select("stage_order")
    .eq("pipeline", pipeline === "call" ? "call" : "sales")
    .order("stage_order", { ascending: false })
    .limit(1);
  const maxOrder =
    existing && existing.length > 0
      ? Number((existing[0] as { stage_order: number }).stage_order) || 0
      : 0;
  await supabase.from("deal_stages").insert({
    name,
    pipeline: pipeline === "call" ? "call" : "sales",
    stage_order: maxOrder + 1,
    colour: "#64748B",
  });
  revalidatePath("/deals/kanban");
}
