"use server";

import { revalidatePath } from "next/cache";
import { createServerSupabase } from "@/lib/supabase/server";
import { requireRole, canWrite } from "@/lib/auth";
import { phoneDedupeKey, normaliseMobile, isValidMobile } from "@/lib/format";
import { logActivity, PANELS } from "@/lib/activity-log";

export interface ImportResult {
  ok: boolean;
  error?: string;
  inserted?: number;
  skipped?: number;
}

export async function importLeads(
  _prevState: ImportResult,
  formData: FormData
): Promise<ImportResult> {
  // CSV import is for Super Admin / Coordinator only.
  const session = await requireRole(["super_admin", "coordinator"]);
  if (!canWrite(session)) return { ok: false, error: "Viewers cannot import." };

  let rows: { name: string; mobile: string; program: string; stage: string; source: string }[];
  try {
    rows = JSON.parse(String(formData.get("rows") ?? "[]"));
  } catch {
    return { ok: false, error: "Could not read the CSV data." };
  }
  if (!Array.isArray(rows) || rows.length === 0) {
    return { ok: false, error: "There are no rows to import." };
  }
  if (rows.length > 2000) {
    return { ok: false, error: "You can import up to 2,000 rows at a time." };
  }

  const supabase = await createServerSupabase();

  // Existing phone digits (one query) for dedupe.
  const { data: existing } = await supabase
    .from("leads")
    .select("mobile_digits")
    .limit(20000);
  const seen = new Set((existing ?? []).map((r) => r.mobile_digits));

  const validStages = new Set([
    "new_lead", "in_contact", "hot_call", "visit_scheduled", "visited", "admitted", "rejected_lost",
  ]);
  const validSources = new Set(["web", "facebook", "referral", "walk_in", "phone"]);

  const toInsert: Record<string, string | boolean | null>[] = [];
  let skipped = 0;
  for (const r of rows) {
    const name = String(r.name ?? "").trim();
    const mobile = normaliseMobile(String(r.mobile ?? ""));
    if (!name || !isValidMobile(mobile)) { skipped++; continue; }
    const digits = phoneDedupeKey(mobile);
    if (seen.has(digits)) { skipped++; continue; }
    seen.add(digits);
    const stage = validStages.has(r.stage) ? r.stage : "new_lead";
    const source = validSources.has(r.source) ? r.source : "web";
    toInsert.push({
      name,
      mobile,
      mobile_digits: digits,
      email: "",
      program: String(r.program ?? "").trim(),
      program_level: "Undergrad",
      stage,
      source,
      campus: null,
      temperature: "warm",
      owner_id: null,
      owner_name: "",
      is_demo: false,
    });
  }

  if (toInsert.length > 0) {
    const { error } = await supabase.from("leads").insert(toInsert);
    if (error) return { ok: false, error: "Import failed: " + error.message };
  }

  await logActivity(supabase, session, {
    panel: PANELS.import,
    action: "import_completed",
    detail: `CSV import completed: ${toInsert.length} inserted, ${skipped} skipped.`,
  });

  revalidatePath("/leads");
  return { ok: true, inserted: toInsert.length, skipped };
}
