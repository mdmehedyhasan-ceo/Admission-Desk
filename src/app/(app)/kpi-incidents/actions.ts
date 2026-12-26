"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";

const TYPES = [
  "Missed Follow-up",
  "False Data",
  "Late Arrival",
  "Unprofessional Behaviour",
  "Other",
];
const SEVERITIES = ["Low", "Medium", "High", "Critical"];
const AREAS = ["Communication", "Student Handling", "Compliance", "Knowledge"];
const STATUSES = ["Pending", "Approved", "Rejected", "Resolved"];

/** Log a new KPI incident against an officer. */
export async function logIncident(formData: FormData) {
  const session = await requireUser();
  if (!canSeeAllLeads(session)) return;

  const title = String(formData.get("title") ?? "").trim();
  const officerId = String(formData.get("officer_id") ?? "");
  const type = String(formData.get("type") ?? "Other");
  const severity = String(formData.get("severity") ?? "Low");
  const area = String(formData.get("kpi_area") ?? "");
  const description = String(formData.get("description") ?? "").trim();
  const occurredOn = String(formData.get("occurred_on") ?? "");
  const pointsRaw = String(formData.get("deduction_points") ?? "").trim();
  if (!title || !officerId) return;
  if (!TYPES.includes(type) || !SEVERITIES.includes(severity)) return;
  if (area !== "" && !AREAS.includes(area)) return;

  const deductionPoints = pointsRaw === "" ? 0 : Number(pointsRaw);
  if (!Number.isFinite(deductionPoints) || deductionPoints < 0) return;

  const supabase = await createServerSupabase();
  const { data: officer } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", officerId)
    .maybeSingle();

  await supabase.from("kpi_incidents").insert({
    officer_id: officerId,
    officer_name: officer?.full_name ?? "",
    title,
    description,
    type,
    severity,
    status: "Pending",
    kpi_area: area === "" ? null : area,
    deduction_points: Math.round(deductionPoints * 100) / 100,
    occurred_on: /^\d{4}-\d{2}-\d{2}$/.test(occurredOn)
      ? occurredOn
      : new Date().toISOString().slice(0, 10),
    logged_by: session.authId,
    logged_by_name: session.profile?.full_name ?? "",
  });
  revalidatePath("/kpi-incidents");
}

/** Move an incident through Pending → Approved / Rejected / Resolved. */
export async function setIncidentStatus(formData: FormData) {
  const session = await requireUser();
  if (!canSeeAllLeads(session)) return;
  const id = String(formData.get("incident_id") ?? "");
  const status = String(formData.get("status") ?? "");
  if (!id || !STATUSES.includes(status)) return;

  const supabase = await createServerSupabase();
  await supabase.from("kpi_incidents").update({ status }).eq("id", id);
  revalidatePath("/kpi-incidents");
}
