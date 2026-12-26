"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireUser, canSeeAllLeads } from "@/lib/auth";

function parseScore(raw: FormDataEntryValue | null): number | null {
  if (raw === null) return null;
  const s = String(raw).trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 5) return null;
  return Math.round(n * 10) / 10;
}

function parseKpiScore(raw: FormDataEntryValue | null): number | null {
  if (raw === null) return null;
  const s = String(raw).trim();
  if (s === "") return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 100) return null;
  return Math.round(n * 10) / 10;
}

/**
 * Record or update a monthly KPI rating for one officer.
 * final_rating is the mean of the scores entered (0–5, 1 decimal).
 * A locked rating (CEO review done + locked) cannot be changed.
 */
export async function saveRating(formData: FormData) {
  const session = await requireUser();
  if (!canSeeAllLeads(session)) return;

  const officerId = String(formData.get("officer_id") ?? "");
  const monthParam = String(formData.get("month") ?? "");
  if (!officerId || !/^\d{4}-\d{2}$/.test(monthParam)) return;
  const month = `${monthParam}-01`;

  const supabase = await createServerSupabase();
  const { data: officer } = await supabase
    .from("profiles")
    .select("full_name")
    .eq("id", officerId)
    .maybeSingle();
  const officerName = officer?.full_name ?? "";

  const tlScore = parseScore(formData.get("tl_score"));
  const hrScore = parseScore(formData.get("hr_score"));
  const ceoScore = parseScore(formData.get("ceo_score"));
  const kpiScore = parseKpiScore(formData.get("kpi_score"));
  if (tlScore === null && hrScore === null && ceoScore === null && kpiScore === null) return;

  const entered = [tlScore, hrScore, ceoScore].filter((s): s is number => s !== null);
  const finalRating =
    entered.length > 0
      ? Math.round((entered.reduce((a, b) => a + b, 0) / entered.length) * 10) / 10
      : null;

  const tlDone = tlScore !== null;
  const hrDone = hrScore !== null;
  const ceoDone = ceoScore !== null;
  const status = ceoDone
    ? "ceo_reviewed"
    : tlDone && hrDone
      ? "ready_for_ceo"
      : tlDone || hrDone
        ? "one_side_done"
        : "not_started";

  const { data: existing } = await supabase
    .from("kpi_ratings")
    .select("id, locked")
    .eq("officer_id", officerId)
    .eq("month", month)
    .maybeSingle();
  if (existing?.locked) return;

  await supabase.from("kpi_ratings").upsert(
    {
      officer_id: officerId,
      officer_name: officerName,
      month,
      tl_score: tlScore,
      hr_score: hrScore,
      ceo_score: ceoScore,
      final_rating: finalRating,
      kpi_score: kpiScore,
      tl_done: tlDone,
      hr_done: hrDone,
      ceo_done: ceoDone,
      status,
      rated_by: session.authId,
    },
    { onConflict: "officer_id,month" }
  );
  revalidatePath("/kpi-ratings");
}

/**
 * Lock a rating after the CEO review. Locked ratings cannot be edited.
 * Only possible once the CEO score is recorded.
 */
export async function lockRating(formData: FormData) {
  const session = await requireUser();
  if (!canSeeAllLeads(session)) return;
  const id = String(formData.get("rating_id") ?? "");
  if (!id) return;

  const supabase = await createServerSupabase();
  const { data: row } = await supabase
    .from("kpi_ratings")
    .select("id, ceo_done, locked")
    .eq("id", id)
    .maybeSingle();
  if (!row || !row.ceo_done || row.locked) return;

  await supabase.from("kpi_ratings").update({ locked: true }).eq("id", id);
  revalidatePath("/kpi-ratings");
}
